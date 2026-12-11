import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { WorkspaceHub } from "@/components/WorkspaceHub";

type WorkspaceSearch = { setup?: true };

export const Route = createFileRoute("/workspace/$workspaceId/")({
  // `?setup=true` marks a workspace that was just started, so its setup shows on this page.
  validateSearch: (search: Record<string, unknown>): WorkspaceSearch =>
    search["setup"] === true || search["setup"] === "true" ? { setup: true } : {},
  head: () => ({
    meta: [
      { title: "Workspace — efficIEncy" },
      { name: "description", content: "Your line-balance spreadsheets, grouped by month. Create a new one or import an Excel file." },
      { property: "og:title", content: "Workspace — efficIEncy" },
      { property: "og:description", content: "Line-balance spreadsheets grouped by month, ready to open, create or import." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WorkspacePage,
});

function WorkspacePage() {
  const { workspaceId } = Route.useParams();
  const { setup } = Route.useSearch();
  const navigate = useNavigate();
  return (
    <WorkspaceHub
      key={workspaceId}
      workspaceId={workspaceId}
      firstRun={!!setup}
      onSetupDone={() => navigate({ to: "/workspace/$workspaceId", params: { workspaceId }, replace: true })}
    />
  );
}
