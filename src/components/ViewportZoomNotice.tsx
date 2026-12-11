import { useEffect, useState } from "react";
import { X, ZoomIn } from "lucide-react";

const NARROW_VIEWPORT_QUERY = "(max-width: 1200px)";

export function ViewportZoomNotice() {
  const [isNarrow, setIsNarrow] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia(NARROW_VIEWPORT_QUERY);
    const updateVisibility = () => {
      setIsNarrow(mediaQuery.matches);
      if (!mediaQuery.matches) setDismissed(false);
    };

    updateVisibility();
    mediaQuery.addEventListener("change", updateVisibility);
    return () => mediaQuery.removeEventListener("change", updateVisibility);
  }, []);

  if (!isNarrow || dismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="bento fixed bottom-4 right-4 z-40 flex max-w-[calc(100vw-2rem)] items-center gap-3 bg-card/95 p-4 pr-12 shadow-lg backdrop-blur-md sm:max-w-md"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary" aria-hidden="true">
        <ZoomIn className="size-5" />
      </span>
      <p className="text-sm leading-6 text-card-foreground">
        Use <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs">Ctrl</kbd> + <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs">-</kbd> or <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs">Ctrl</kbd> + <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs">+</kbd> to zoom in or out the app for better visibility
      </p>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss zoom notice"
        title="Close"
        className="absolute right-3 top-3 flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
