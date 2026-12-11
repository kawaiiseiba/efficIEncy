/** App-wide confirmation requests, answered by ConfirmHost (mounted once in __root) instead of the browser's confirm(). */
export type ConfirmRequest = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};
type Pending = ConfirmRequest & { resolve: (ok: boolean) => void };

let listener: ((p: Pending | null) => void) | null = null;
let current: Pending | null = null;

export function subscribeConfirm(fn: (p: Pending | null) => void) {
  listener = fn;
  fn(current);
  return () => { if (listener === fn) listener = null; };
}

export function askConfirm(req: ConfirmRequest): Promise<boolean> {
  current?.resolve(false);
  return new Promise((resolve) => {
    if (!listener) { resolve(typeof window !== "undefined" && window.confirm(req.description ? `${req.title}\n\n${req.description}` : req.title)); return; }
    current = { ...req, resolve: (ok) => { current = null; listener?.(null); resolve(ok); } };
    listener(current);
  });
}
