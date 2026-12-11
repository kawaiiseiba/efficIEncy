export type GitHubRelease = {
  id: number;
  tag_name: string;
  name: string | null;
  body: string | null;
  published_at: string | null;
  html_url: string;
  prerelease: boolean;
};

const RELEASES_URL = "https://api.github.com/repos/kawaiiseiba/efficIEncy/releases?per_page=100";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function fetchGitHubReleases(signal: AbortSignal): Promise<GitHubRelease[]> {
  const response = await fetch(RELEASES_URL, {
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    signal,
  });

  if (!response.ok) throw new Error(`GitHub returned ${response.status} while loading releases.`);

  const payload: unknown = await response.json();
  if (!Array.isArray(payload)) throw new Error("GitHub returned an unexpected release list.");

  return payload
    .flatMap((item): GitHubRelease[] => {
      if (
        !isRecord(item) ||
        typeof item.id !== "number" ||
        typeof item.tag_name !== "string" ||
        typeof item.html_url !== "string"
      ) {
        return [];
      }

      return [
        {
          id: item.id,
          tag_name: item.tag_name,
          name: typeof item.name === "string" ? item.name : null,
          body: typeof item.body === "string" ? item.body : null,
          published_at: typeof item.published_at === "string" ? item.published_at : null,
          html_url: item.html_url,
          prerelease: item.prerelease === true,
        },
      ];
    })
    .sort((a, b) => Date.parse(b.published_at ?? "") - Date.parse(a.published_at ?? ""));
}
