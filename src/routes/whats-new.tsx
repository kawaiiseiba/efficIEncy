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

type ReleaseNoteBlock =
  | { type: "heading"; depth: number; text: string }
  | { type: "list"; items: string[] }
  | { type: "paragraph"; text: string };

function parseReleaseNotes(markdown: string): ReleaseNoteBlock[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReleaseNoteBlock[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index]?.trim() ?? "";
    if (!line) {
      index += 1;
      continue;
    }

    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      blocks.push({ type: "heading", depth: heading[1]?.length ?? 2, text: heading[2] ?? "" });
      index += 1;
      continue;
    }

    const firstListItem = /^[-*+]\s+(.+)$/.exec(line);
    if (firstListItem) {
      const items = [firstListItem[1] ?? ""];
      index += 1;
      while (index < lines.length) {
        const nextItem = /^\s*[-*+]\s+(.+)$/.exec(lines[index] ?? "");
        if (!nextItem) break;
        items.push(nextItem[1] ?? "");
        index += 1;
      }
      blocks.push({ type: "list", items });
      continue;
    }

    const paragraph = [line];
    index += 1;
    while (index < lines.length) {
      const nextLine = lines[index]?.trim() ?? "";
      if (!nextLine || /^(#{1,6})\s+/.test(nextLine) || /^[-*+]\s+/.test(nextLine)) break;
      paragraph.push(nextLine);
      index += 1;
    }
    blocks.push({ type: "paragraph", text: paragraph.join(" ") });
  }

  return blocks;
}

function renderInlineMarkdown(text: string, keyPrefix: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={`${keyPrefix}-${index}`} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

function ReleaseMarkdown({ markdown }: { markdown: string }) {
  return (
    <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
      {parseReleaseNotes(markdown).map((block, index) => {
        if (block.type === "heading") {
          return (
            <h3 key={`heading-${index}`} className="text-sm font-semibold text-foreground">
              {renderInlineMarkdown(block.text, `heading-${index}`)}
            </h3>
          );
        }

        if (block.type === "list") {
          return (
            <ul key={`list-${index}`} className="list-disc space-y-1 pl-5 marker:text-primary">
              {block.items.map((item, itemIndex) => (
                <li key={`list-${index}-${itemIndex}`}>
                  {renderInlineMarkdown(item, `list-${index}-${itemIndex}`)}
                </li>
              ))}
            </ul>
          );
        }

        return (
          <p key={`paragraph-${index}`}>{renderInlineMarkdown(block.text, `paragraph-${index}`)}</p>
        );
      })}
    </div>
  );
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
                      <ReleaseMarkdown
                        markdown={
                          release.body?.trim() || "No release notes were provided for this version."
                        }
                      />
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
