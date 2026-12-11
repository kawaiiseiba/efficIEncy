import { createFileRoute } from "@tanstack/react-router";
import { AppsPage } from "@/components/AppsPage";

export const Route = createFileRoute("/apps")({
  head: () => ({
    meta: [
      { title: "Apps — efficIEncy | IE Workspace" },
      { name: "description", content: "Browse efficIEncy apps in IE Workspace: Line Balancer and Downtime Record." },
      { property: "og:title", content: "Apps — efficIEncy | IE Workspace" },
      { property: "og:description", content: "Browse IE Workspace apps." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AppsPage,
});
