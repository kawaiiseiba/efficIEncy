import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { supportColors, type Process, type SupportMovement } from "@/lib/line";

const compactNumbers = (items: Process[], numberOf: (id: string) => number) => {
  if (!items.length) return "\u2014";
  const first = "#" + numberOf(items[0]!.id);
  return items.length > 1 ? first + " +" + (items.length - 1) : first;
};

const fullList = (items: Process[], numberOf: (id: string) => number) =>
  items.length ? items.map((p) => "#" + numberOf(p.id) + " " + (p.name || "Unnamed process")).join(", ") : "None";

export function SupportRelationBadge({
  movement,
  numberOf,
  onOpenChange,
  onRemove,
}: {
  movement: SupportMovement;
  numberOf: (id: string) => number;
  onOpenChange?: (supportId: string | null) => void;
  onRemove?: () => void;
}) {
  const { support, donors, receivers, balancedWith } = movement;
  const members = [...donors, ...receivers, ...balancedWith].sort((a, b) => numberOf(a.id) - numberOf(b.id));
  const directed = donors.length > 0 && receivers.length > 0;
  const label = directed
    ? compactNumbers(donors, numberOf) + " \u2192 " + compactNumbers(receivers, numberOf)
    : compactNumbers(members, numberOf);
  const description = directed
    ? fullList(donors, numberOf) + " support " + fullList(receivers, numberOf)
    : "Balanced together with " + fullList(balancedWith, numberOf);
  const colors = supportColors(support);

  return (
    <span className="inline-flex shrink-0 items-center overflow-hidden rounded-full shadow-sm" style={{ backgroundColor: colors.background, color: colors.color }}>
      <Popover onOpenChange={(open) => onOpenChange?.(open ? support.id : null)}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={"Support relationship: " + description}
            title={description}
            className="rounded-l-full px-2 py-0.5 text-[11px] font-semibold hover:bg-black/5"
          >
            {label}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] space-y-2 text-xs">
          <p className="font-semibold">Support relationship</p>
          {directed ? (
            <>
              <p><span className="font-semibold text-good">Supported by:</span> {fullList(donors, numberOf)}</p>
              <p><span className="font-semibold text-good">Supported to:</span> {fullList(receivers, numberOf)}</p>
            </>
          ) : (
            <p>These processes were balanced together, but their manpower did not move within this group.</p>
          )}
        </PopoverContent>
      </Popover>
      {onRemove && <button type="button" aria-label="Remove process from support group" title="Remove from support group" onClick={onRemove} className="inline-flex size-5 shrink-0 items-center justify-center px-1 text-xs font-semibold hover:bg-black/10">{"\u00d7"}</button>}
    </span>
  );
}

