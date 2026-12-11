import { useState } from "react";
import { format, parseISO, isValid } from "date-fns";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export function DateCell({ value, onChange, onKeyDown, onFocus, row, className, readOnly = false }: {
  value: string; onChange: (v: string) => void; row?: string; className?: string;
  /** View-only: shows the date but never opens the calendar. */
  readOnly?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLElement>) => void; onFocus: () => void;
}) {
  const [open, setOpen] = useState(false);
  const d = value ? parseISO(value) : undefined;
  const ok = d && isValid(d);
  return (
    <Popover open={open && !readOnly} onOpenChange={(o) => setOpen(o && !readOnly)}>
      <PopoverTrigger asChild>
        <button type="button" data-row={row} data-col="date" onFocus={onFocus}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key.startsWith("Arrow")) { onKeyDown?.(e); if (e.defaultPrevented) setOpen(false); } }}
          className={className ?? "cell-input text-center text-[13px] font-bold"}>
          {ok ? format(d, "dd-MMM-yy") : <span className="text-muted-foreground">-</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar mode="single" {...(ok ? { selected: d, defaultMonth: d } : {})}
          onSelect={(x) => { if (x) { onChange(format(x, "yyyy-MM-dd")); setOpen(false); } }}
          autoFocus captionLayout="dropdown" startMonth={new Date(2000, 0)} endMonth={new Date(2040, 11)} className={cn("p-3 pointer-events-auto")} />
      </PopoverContent>
    </Popover>
  );
}
