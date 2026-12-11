import { createFileRoute } from "@tanstack/react-router";
import { WorkspacesPage } from "@/components/WorkspacesPage";

export const Route = createFileRoute("/workspace/")({
  head: () => ({
    meta: [
      { title: "Workspaces — efficIEncy" },
      { name: "description", content: "Every efficIEncy workspace in one place. Open one to see its spreadsheets, or create a new workspace." },
      { property: "og:title", content: "Workspaces — efficIEncy" },
      { property: "og:description", content: "Open a workspace to see its line-balance spreadsheets, or create a new one." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WorkspacesPage,
});
