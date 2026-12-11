import { createFileRoute } from "@tanstack/react-router";
import { HomePage } from "@/components/HomePage";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "efficIEncy — IE Workspace" },
      { name: "description", content: "efficIEncy is an IE Workspace for line balancing and downtime recording." },
      { property: "og:title", content: "efficIEncy — IE Workspace" },
      { property: "og:description", content: "Balance shoe assembly lines automatically, organise spreadsheets in workspaces, and export to Excel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: HomePage,
});
