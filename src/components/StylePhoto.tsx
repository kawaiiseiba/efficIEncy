import { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

/** Shrinks a photo so it fits comfortably in browser storage. */
export function compressImage(file: Blob, png = false): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = reject;
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, 640 / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = img.width * s;
        c.height = img.height * s;
        c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
        resolve(png ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = reject;
      img.src = r.result as string;
    };
    r.readAsDataURL(file);
  });
}

function firstImage(files: FileList | DataTransferItemList | null | undefined): Blob | null {
  if (!files) return null;
  for (const f of Array.from(files as ArrayLike<File | DataTransferItem>)) {
    if ("getAsFile" in f) {
      if (f.kind === "file" && f.type.startsWith("image/")) return f.getAsFile();
    } else if (f.type.startsWith("image/")) return f;
  }
  return null;
}

/** readOnly: the image can be previewed but not uploaded, replaced or deleted. */
type Props = { image: string; alt: string; onChange: (dataUrl: string) => void; readOnly?: boolean };

type BoxProps = Props & {
  /** Noun shown in labels, e.g. "style photo" or "logo". */
  noun: string;
  className: string;
  /** cover fills the box (cropping); contain shows the whole image. */
  fit: "cover" | "contain";
  /** Keep transparency (PNG) instead of compressing to JPEG. */
  png?: boolean;
};

/** Style photo in the sheet header: fills its box, centred. */
export function StylePhoto(props: Props) {
  return <ImageBox {...props} noun="style photo" fit="cover" className="h-44 w-full border-l border-border md:w-80" />;
}

/** Empty: click to browse. With an image: click to preview. Drop or Ctrl+V on hover sets/replaces; Delete on hover. */
export function ImageBox({ image, alt, onChange, noun, className, fit, png, readOnly = false }: BoxProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const hovered = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const pngRef = useRef(!!png);
  pngRef.current = !!png;
  const Noun = noun.charAt(0).toUpperCase() + noun.slice(1);

  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  const setFrom = async (blob: Blob | null) => {
    if (readOnlyRef.current) return;
    if (!blob) { toast.error("That isn't an image."); return; }
    try { onChangeRef.current(await compressImage(blob, pngRef.current)); }
    catch { toast.error("Couldn't read that image."); }
  };
  const setFromRef = useRef(setFrom);
  const activate = () => (image ? setPreview(true) : readOnly ? undefined : inputRef.current?.click());
  setFromRef.current = setFrom;

  // Ctrl+V while the mouse is over (or focus is on) the photo box sets the photo.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const focusedInBox = boxRef.current?.contains(document.activeElement);
      if (readOnlyRef.current || (!hovered.current && !focusedInBox)) return;
      const blob = firstImage(e.clipboardData?.items);
      if (!blob) return;
      e.preventDefault();
      e.stopPropagation();
      void setFromRef.current(blob);
    };
    window.addEventListener("paste", onPaste, true);
    return () => window.removeEventListener("paste", onPaste, true);
  }, []);

  return (
    <>
      <div
        ref={boxRef}
        role="button"
        tabIndex={0}
        aria-label={image ? `Preview ${noun}` : readOnly ? `No ${noun}` : `Upload ${noun}`}
        title={readOnly ? (image ? "Click to preview" : `No ${noun}`) : image ? "Click to preview · drag a new image here or hover and press Ctrl+V to replace" : "Click to browse, drag a photo here, or hover and press Ctrl+V"}
        onClick={activate}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activate(); } }}
        onMouseEnter={() => (hovered.current = true)}
        onMouseLeave={() => (hovered.current = false)}
        onDragOver={(e) => { if (readOnly) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setDragging(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
        onDrop={(e) => { if (readOnly) return; e.preventDefault(); setDragging(false); void setFrom(firstImage(e.dataTransfer.files)); }}
        className={`group relative flex ${image ? "cursor-zoom-in" : readOnly ? "cursor-default" : "cursor-pointer"} items-center justify-center overflow-hidden bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring ${className} ${dragging ? "ring-2 ring-inset ring-primary bg-accent" : ""}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void setFrom(f); e.target.value = ""; }}
        />
        {image ? (
          <div
            role="img"
            aria-label={alt}
            className={`absolute inset-0 bg-center bg-no-repeat ${fit === "cover" ? "bg-cover" : "bg-contain m-2"}`}
            style={{ backgroundImage: `url("${image}")` }}
          />
        ) : (
          <span className="flex flex-col items-center gap-1 px-4 text-center text-xs text-muted-foreground">
            <ImagePlus className="size-6" />
            {readOnly ? <span className="font-medium">No {noun}</span> : <>
              <span className="font-medium">Upload {noun}</span>
              <span>Click, drag a photo here, or hover &amp; press Ctrl+V</span>
            </>}
          </span>
        )}
        {dragging && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-accent/80 text-xs font-semibold text-accent-foreground">
            Drop to {image ? "replace" : "set"} {noun}
          </span>
        )}
        {image && !dragging && !readOnly && (
          <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
            <button
              type="button"
              aria-label={`Delete ${noun}`}
              title="Delete"
              onClick={(e) => { e.stopPropagation(); onChange(""); }}
              className="rounded border border-border bg-card p-1 text-destructive shadow hover:bg-accent"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        )}
      </div>
      <Dialog open={preview && !!image} onOpenChange={setPreview}>
        <DialogContent className="max-w-4xl p-2 sm:p-4">
          <DialogTitle className="sr-only">{Noun} preview</DialogTitle>
          <img src={image} alt={alt} className="max-h-[80vh] w-full object-contain" />
        </DialogContent>
      </Dialog>
    </>
  );
}
