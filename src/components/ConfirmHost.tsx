import { useEffect, useState } from "react";
import { AlertTriangle, HelpCircle } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { subscribeConfirm, type ConfirmRequest } from "@/lib/confirm";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Pending = ConfirmRequest & { resolve: (ok: boolean) => void };

/** Bento-styled confirmation window used by askConfirm everywhere in the app. */
export function ConfirmHost() {
  const [req, setReq] = useState<Pending | null>(null);
  useEffect(() => subscribeConfirm(setReq), []);
  const Icon = req?.destructive ? AlertTriangle : HelpCircle;
  return (
    <AlertDialog open={!!req} onOpenChange={(open) => { if (!open) req?.resolve(false); }}>
      <AlertDialogContent className="bento max-w-md gap-0 overflow-hidden p-0">
        <div className="flex gap-4 p-5">
          <div className={cn("grid size-10 shrink-0 place-items-center rounded-xl",
            req?.destructive ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary")}>
            <Icon className="size-5" />
          </div>
          <AlertDialogHeader className="space-y-1.5 text-left">
            <span className="bento-label">{req?.destructive ? "Please confirm" : "Confirm"}</span>
            <AlertDialogTitle className="text-base leading-snug">{req?.title}</AlertDialogTitle>
            {req?.description && <AlertDialogDescription>{req.description}</AlertDialogDescription>}
          </AlertDialogHeader>
        </div>
        <AlertDialogFooter className="gap-2 border-t bg-muted/40 px-5 py-3">
          <AlertDialogCancel className="mt-0" onClick={() => req?.resolve(false)}>{req?.cancelLabel ?? "Cancel"}</AlertDialogCancel>
          <AlertDialogAction autoFocus className={cn(req?.destructive && buttonVariants({ variant: "destructive" }))}
            onClick={() => req?.resolve(true)}>{req?.confirmLabel ?? "Continue"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
