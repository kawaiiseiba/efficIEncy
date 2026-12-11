import { createFileRoute } from "@tanstack/react-router";
import { DowntimePage } from "@/components/DowntimePage";

export const Route = createFileRoute("/downtime")({
  head: () => ({
    meta: [
      { title: "Downtime Record — efficIEncy" },
      { name: "description", content: "Encode and analyze production line downtime with fast keyboard-first auditing." },
      { property: "og:title", content: "Downtime Record — efficIEncy" },
      { property: "og:description", content: "Encode and analyze production line downtime with fast keyboard-first auditing." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DowntimePage,
});
