import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { LineBalancer } from "@/components/LineBalancer";
import { SpreadsheetLoader } from "@/components/SpreadsheetLoader";
import { UnlockDialog } from "@/components/WorkspaceLockDialogs";
import { ViewportZoomNotice } from "@/components/ViewportZoomNotice";
import { accessOf, loadLibrary, loadWorkspaceFooter, renameSpreadsheet } from "@/lib/storage";
import type { FooterSignoff } from "@/lib/footer-signoff";
import { findSpreadsheet, type WorkspaceMeta } from "@/lib/workspaces";

export const Route = createFileRoute("/workspace/$workspaceId/spreadsheet/$spreadsheetId")({
  head: () => ({
    meta: [
      { title: "Spreadsheet — efficIEncy" },
      { name: "description", content: "Balance a shoe assembly line: manpower, UPPH, SMV, line balance % and Excel export." },
      { property: "og:title", content: "Spreadsheet — efficIEncy" },
      { property: "og:description", content: "Edit a line-balance spreadsheet and export it to Excel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SpreadsheetPage,
});

function SpreadsheetPage() {
  const { workspaceId, spreadsheetId } = Route.useParams();
  const navigate = useNavigate();
  const [names, setNames] = useState<{ workspace: WorkspaceMeta; sheet: string; viewOnly: boolean; footer: FooterSignoff } | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const [ready, setReady] = useState(false);

  // Spreadsheets open only through the workspace that owns them.
  useEffect(() => {
    let alive = true;
    setNames(null);
    setReady(false);
    Promise.all([loadLibrary(), loadWorkspaceFooter(workspaceId)]).then(([lib, footer]) => {
      if (!alive) return;
      const ws = lib.workspaces.find((w) => w.id === workspaceId);
      const sheet = findSpreadsheet(lib, workspaceId, spreadsheetId);
      // A locked workspace must be unlocked or opened view-only (on its own page) before its spreadsheets open.
      const access = ws ? accessOf(ws) : "none";
      if (ws && access === "none") { navigate({ to: "/workspace/$workspaceId", params: { workspaceId }, replace: true }); return; }
      if (ws && sheet) { setNames({ workspace: ws, sheet: sheet.name, viewOnly: access === "view", footer }); return; }
      toast.error("That spreadsheet isn't in this workspace.");
      if (ws) navigate({ to: "/workspace/$workspaceId", params: { workspaceId }, replace: true });
      else navigate({ to: "/workspace", replace: true });
    }, () => {
      if (alive) { toast.error("App storage is unavailable."); navigate({ to: "/", replace: true }); }
    });
    return () => { alive = false; };
  }, [workspaceId, spreadsheetId, navigate]);

  return (
    <>
      <SpreadsheetLoader key={spreadsheetId} ready={ready} title={names?.sheet} workspaceName={names?.workspace.name} />
      {names && <>
      <LineBalancer
        key={spreadsheetId}
        spreadsheetId={spreadsheetId}
        title={names.sheet}
        workspaceName={names.workspace.name}
        department={names.workspace.department}
        workspaceFooter={names.footer}
        readOnly={names.viewOnly}
        onUnlock={() => setUnlocking(true)}
        onRename={(name) => {
          renameSpreadsheet(spreadsheetId, name).then(
            () => setNames((n) => n && { ...n, sheet: name }),
            () => toast.error("Could not rename the spreadsheet."),
          );
        }}
        onClose={() => navigate({ to: "/workspace/$workspaceId", params: { workspaceId } })}
        onReady={() => setReady(true)}
      />
      <UnlockDialog
        workspace={unlocking ? names.workspace : null}
        description="Enter the password to edit this spreadsheet."
        onOpenChange={(o) => !o && setUnlocking(false)}
        onUnlocked={() => { setUnlocking(false); setNames((n) => n && { ...n, viewOnly: false }); toast.success("Unlocked — you can edit now"); }}
      />
      {ready && <ViewportZoomNotice />}
      </>}
    </>
  );
}
