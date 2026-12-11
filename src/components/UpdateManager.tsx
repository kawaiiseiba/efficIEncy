import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { isTauri } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import {
  ArrowDownToLine,
  CheckCircle2,
  CircleAlert,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Link } from "@tanstack/react-router";
import { AppUpdateContext, type AppUpdateContextValue } from "@/lib/app-update-context";
import tauriConfig from "../../src-tauri/tauri.conf.json";

type UpdatePhase = "checking" | "available" | "downloading" | "restarting" | "error";

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong while preparing the update.";

/** Checks for signed desktop releases at startup and asks before downloading one. */
export function UpdateManager({ children }: { children: ReactNode }) {
  const [update, setUpdate] = useState<Update | null>(null);
  const [appVersion, setAppVersion] = useState(tauriConfig.version);
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<UpdatePhase>("available");
  const [downloadedBytes, setDownloadedBytes] = useState(0);
  const [contentLength, setContentLength] = useState<number | null>(null);
  const [error, setError] = useState("");
  const updateRef = useRef<Update | null>(null);

  const closeUpdate = useCallback(async () => {
    const pending = updateRef.current;
    updateRef.current = null;
    setUpdate(null);
    if (pending) await pending.close().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!isTauri()) return;

    let disposed = false;
    void getVersion()
      .then((version) => {
        if (!disposed) setAppVersion(version);
      })
      .catch((versionError: unknown) => {
        console.warn("Could not read app version:", versionError);
      });

    if (import.meta.env.DEV)
      return () => {
        disposed = true;
      };

    void check()
      .then(async (found) => {
        if (!found) return;
        if (disposed) {
          await found.close();
          return;
        }
        updateRef.current = found;
        setUpdate(found);
        setPhase("available");
        setOpen(true);
      })
      .catch((checkError: unknown) => {
        console.warn("Could not check for app updates:", checkError);
      });

    return () => {
      disposed = true;
      const pending = updateRef.current;
      updateRef.current = null;
      if (pending) void pending.close().catch(() => undefined);
    };
  }, []);

  const deferUpdate = useCallback(() => {
    if (phase === "downloading" || phase === "restarting") return;
    setOpen(false);
  }, [phase]);

  const checkAgain = useCallback(async () => {
    setPhase("checking");
    setError("");
    setDownloadedBytes(0);
    setContentLength(null);
    try {
      await closeUpdate();
      const found = await check();
      if (!found) {
        setOpen(false);
        return;
      }
      updateRef.current = found;
      setUpdate(found);
      setPhase("available");
    } catch (checkError) {
      setError(errorMessage(checkError));
      setPhase("error");
    }
  }, [closeUpdate]);

  const installUpdate = useCallback(async () => {
    const pending = updateRef.current;
    setOpen(true);
    if (!pending) {
      await checkAgain();
      return;
    }

    setPhase("downloading");
    setDownloadedBytes(0);
    setContentLength(null);
    setError("");
    try {
      await pending.downloadAndInstall((event) => {
        if (event.event === "Started") {
          setContentLength(event.data.contentLength ?? null);
        } else if (event.event === "Progress") {
          setDownloadedBytes((bytes) => bytes + event.data.chunkLength);
        } else {
          setPhase("restarting");
        }
      });
      setPhase("restarting");
      await relaunch();
    } catch (installError) {
      setError(errorMessage(installError));
      setPhase("error");
    }
  }, [checkAgain]);

  const isBusy = phase === "checking" || phase === "downloading" || phase === "restarting";
  const openUpdate = useCallback(() => {
    if (!updateRef.current) return;
    setOpen(true);
  }, []);
  const progress = contentLength
    ? Math.min(100, Math.round((downloadedBytes / contentLength) * 100))
    : 0;

  const contextValue: AppUpdateContextValue = {
    appVersion,
    updateAvailable: update !== null,
    updateVersion: update?.version ?? null,
    openUpdate,
    startUpdate: installUpdate,
  };

  return (
    <AppUpdateContext.Provider value={contextValue}>
      {children}
      {update && !open && phase === "available" && (
        <Button
          variant="outline"
          className="fixed bottom-4 right-4 z-40 rounded-full border-primary/30 bg-card/95 px-4 shadow-lg backdrop-blur"
          onClick={openUpdate}
        >
          <span className="size-2 rounded-full bg-primary" />
          Update available · v{update.version}
        </Button>
      )}
      <Link
        to="/whats-new"
        aria-label={`What's new — app version ${appVersion}`}
        title="What's new"
        className="fixed bottom-4 left-4 z-30 font-mono text-[10px] text-muted-foreground/65 transition-colors hover:text-muted-foreground focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        v{appVersion}
      </Link>
      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) deferUpdate();
        }}
      >
        <DialogContent
          className="bento max-w-md gap-0 overflow-hidden p-0"
          onEscapeKeyDown={(event) => {
            if (isBusy) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (isBusy) event.preventDefault();
          }}
        >
          <div className="p-5">
            <div className="flex gap-4">
              <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                {phase === "checking" && <LoaderCircle className="size-5 animate-spin" />}
                {phase === "available" && <Sparkles className="size-5" />}
                {phase === "downloading" && <ArrowDownToLine className="size-5" />}
                {phase === "restarting" && <LoaderCircle className="size-5 animate-spin" />}
                {phase === "error" && <CircleAlert className="size-5 text-destructive" />}
              </div>
              <DialogHeader className="space-y-1.5 text-left">
                <span className="bento-label">
                  {phase === "error" ? "UPDATE INTERRUPTED" : "APP UPDATE"}
                </span>
                <DialogTitle className="text-base leading-snug">
                  {phase === "checking" && "Checking for updates"}
                  {phase === "available" && "A new version is ready"}
                  {phase === "downloading" && "Downloading your update"}
                  {phase === "restarting" && "Installing and restarting"}
                  {phase === "error" && "We couldn't install the update"}
                </DialogTitle>
                <DialogDescription>
                  {phase === "checking" && "Looking for the latest signed release…"}
                  {phase === "available" &&
                    "Update now, or keep working and install it the next time you open the app."}
                  {phase === "downloading" &&
                    "Your work is saved locally. Keep the app open while the update downloads."}
                  {phase === "restarting" &&
                    "The update is being applied. efficIEncy will reopen in a moment."}
                  {phase === "error" &&
                    "Your current version is still installed. You can try again or do this later."}
                </DialogDescription>
              </DialogHeader>
            </div>

            {phase === "available" && update && (
              <div className="ml-[3.75rem] mt-4 space-y-3">
                <div className="rounded-xl border bg-muted/40 px-3.5 py-3">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-muted-foreground">Installed</span>
                    <span className="font-mono text-xs">{update.currentVersion}</span>
                  </div>
                  <div className="my-2 border-t border-dashed" />
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-medium">New version</span>
                    <span className="font-mono text-xs font-semibold text-primary">
                      {update.version}
                    </span>
                  </div>
                </div>
                {update.body && (
                  <p className="max-h-24 overflow-y-auto whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
                    {update.body}
                  </p>
                )}
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <ShieldCheck className="size-3.5 text-good" />
                  Verified, signed release
                </div>
              </div>
            )}

            {phase === "downloading" && (
              <div className="ml-[3.75rem] mt-5 space-y-2">
                <Progress
                  value={progress}
                  className={contentLength ? undefined : "animate-pulse"}
                />
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>{contentLength ? `${progress}% downloaded` : "Preparing download…"}</span>
                  {contentLength ? (
                    <span>
                      {(downloadedBytes / 1_048_576).toFixed(1)} /{" "}
                      {(contentLength / 1_048_576).toFixed(1)} MB
                    </span>
                  ) : null}
                </div>
              </div>
            )}

            {phase === "restarting" && (
              <div className="ml-[3.75rem] mt-5 flex items-center gap-2 text-xs text-muted-foreground">
                <LoaderCircle className="size-3.5 animate-spin" /> Applying signed update…
              </div>
            )}

            {phase === "error" && error && (
              <div className="ml-[3.75rem] mt-4 rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                {error}
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 border-t bg-muted/40 px-5 py-3">
            {phase === "available" && (
              <>
                <Button variant="outline" onClick={deferUpdate}>
                  Later
                </Button>
                <Button onClick={() => void installUpdate()}>
                  <ArrowDownToLine /> Update now
                </Button>
              </>
            )}
            {phase === "error" && (
              <>
                <Button variant="outline" onClick={deferUpdate}>
                  Later
                </Button>
                <Button onClick={() => void checkAgain()}>
                  <CheckCircle2 /> Try again
                </Button>
              </>
            )}
            {isBusy && (
              <Button disabled>
                <LoaderCircle className="animate-spin" />
                {phase === "checking"
                  ? "Checking…"
                  : phase === "downloading"
                    ? "Downloading…"
                    : "Restarting…"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppUpdateContext.Provider>
  );
}
