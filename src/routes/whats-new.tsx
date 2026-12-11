import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpRight,
  Clock3,
  LoaderCircle,
  Sparkles,
} from "lucide-react";

import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { useAppUpdate } from "@/lib/app-update-context";
import { fetchGitHubReleases, type GitHubRelease } from "@/lib/github-releases";

export const Route = createFileRoute("/whats-new")({
  head: () => ({
    meta: [
      { title: "What’s new — efficIEncy" },
      { name: "description", content: "Release notes and updates for efficIEncy." },
    ],
  }),
  component: WhatsNewPage,
});

function normalizeVersion(version: string) {
  return version.trim().replace(/^v/i, "");
}

function releaseDate(value: string | null) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "Date unavailable"
    : date.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

function WhatsNewPage() {
  const { appVersion, updateAvailable, updateVersion, startUpdate } = useAppUpdate();
  const [releases, setReleases] = useState<GitHubRelease[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void fetchGitHubReleases(controller.signal)
      .then(setReleases)
      .catch((loadError: unknown) => {
        if (controller.signal.aborted) return;
        setError(loadError instanceof Error ? loadError.message : "Could not load release notes.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const latestStable = releases.find((release) => !release.prerelease);
  const canUpdateLatest = Boolean(
    updateAvailable &&
    latestStable &&
    updateVersion &&
    normalizeVersion(latestStable.tag_name) === normalizeVersion(updateVersion),
  );

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="border-b border-border bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-3">
          <Link to="/" aria-label="efficIEncy home">
            <BrandLogo />
          </Link>
          <span className="text-muted-foreground">/</span>
          <span className="text-sm font-medium">What’s new</span>
          <Link
            to="/"
            className="ml-auto flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" /> Home
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-6 py-8 pb-20">
        <section className="bento bg-hero flex flex-col gap-4 p-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <p className="bento-label flex items-center gap-2">
              <Sparkles className="size-3.5 text-primary" /> Release notes
            </p>
            <h1 className="text-3xl font-bold tracking-tight">What’s new</h1>
            <p className="max-w-xl text-sm text-muted-foreground">
              Improvements and fixes in each efficIEncy release.
            </p>
          </div>
          <span className="font-mono text-xs text-muted-foreground">Installed v{appVersion}</span>
        </section>

        {loading ? (
          <div className="bento flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" /> Loading release history…
          </div>
        ) : error ? (
          <section className="bento space-y-3 p-6 text-sm">
            <p className="font-medium">Release notes couldn’t be loaded.</p>
            <p className="text-muted-foreground">{error}</p>
            <Button variant="outline" asChild>
              <a
                href="https://github.com/kawaiiseiba/efficIEncy/releases"
                target="_blank"
                rel="noreferrer"
              >
                Open releases on GitHub <ArrowUpRight />
              </a>
            </Button>
          </section>
        ) : releases.length === 0 ? (
          <div className="bento py-12 text-center text-sm text-muted-foreground">
            No releases have been published yet.
          </div>
        ) : (
          <ol className="space-y-4">
            {releases.map((release) => {
              const isLatest = release.id === latestStable?.id;
              const showUpdate = isLatest && canUpdateLatest;
              return (
                <li key={release.id}>
                  <article className="bento space-y-4 p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-lg font-semibold tracking-tight">
                            {release.name || `efficIEncy v${normalizeVersion(release.tag_name)}`}
                          </h2>
                          {isLatest && (
                            <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-primary">
                              Latest
                            </span>
                          )}
                          {release.prerelease && (
                            <span className="rounded-full border border-border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                              Pre-release
                            </span>
                          )}
                        </div>
                        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Clock3 className="size-3.5" /> {releaseDate(release.published_at)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {showUpdate && (
                          <Button onClick={() => void startUpdate()}>
                            <ArrowDownToLine /> Update to v{updateVersion}
                          </Button>
                        )}
                        <Button variant="outline" size="sm" asChild>
                          <a
                            href={release.html_url}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`View ${release.name || release.tag_name} on GitHub`}
                          >
                            GitHub <ArrowUpRight />
                          </a>
                        </Button>
                      </div>
                    </div>

                    <div className="border-t border-border/70 pt-4">
                      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">
                        {release.body?.trim() || "No release notes were provided for this version."}
                      </p>
                    </div>
                  </article>
                </li>
              );
            })}
          </ol>
        )}
      </main>
    </div>
  );
}
