import { cn } from "@/lib/utils";

/** efficIEncy logo: three stations balanced on a beam + wordmark with the "IE" highlighted. */
export function BrandMark({ className }: { className?: string | undefined }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7 shrink-0", className)} aria-hidden="true">
      <rect x="0.5" y="0.5" width="31" height="31" rx="8" className="fill-card stroke-border" />
      <rect x="6" y="8" width="5" height="9" rx="0.75" className="fill-primary" />
      <rect x="13.5" y="8" width="5" height="9" rx="0.75" className="fill-primary" />
      <rect x="21" y="8" width="5" height="9" rx="0.75" className="fill-primary" />
      <rect x="3.5" y="18.25" width="25" height="2" rx="1" className="fill-foreground" />
      <path d="M16 21.75 L19.75 26.5 H12.25 Z" strokeLinejoin="round" strokeWidth="1" className="fill-bad stroke-bad" />
    </svg>
  );
}

export function BrandLogo({ className, markClassName }: { className?: string | undefined; markClassName?: string | undefined }) {
  return (
    <span className={cn("flex items-center gap-2", className)} aria-label="efficIEncy">
      <BrandMark className={markClassName} />
      <span className="font-sans text-lg font-bold leading-none tracking-tight text-foreground" aria-hidden="true">
        effic<span className="text-primary">IE</span>ncy
      </span>
    </span>
  );
}
