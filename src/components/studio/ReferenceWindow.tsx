// Floating picture-in-picture card for a reference photo: drag by the header, resize from the corner.
import { useEffect, useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { IconButton } from "./ui";

export function ReferenceWindow({ onClose }: { onClose: () => void }) {
  const [box, setBox] = useState({ x: 90, y: 90, w: 260, h: 230 });
  const [url, setUrl] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const drag = useRef<{ mode: "move" | "size"; px: number; py: number; box: typeof box } | null>(null);

  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  const start = (mode: "move" | "size") => (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { mode, px: e.clientX, py: e.clientY, box };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const dx = e.clientX - d.px;
    const dy = e.clientY - d.py;
    if (d.mode === "move") {
      setBox({
        ...d.box,
        x: Math.min(window.innerWidth - 60, Math.max(-d.box.w + 60, d.box.x + dx)),
        y: Math.min(window.innerHeight - 50, Math.max(0, d.box.y + dy)),
      });
    } else {
      setBox({
        ...d.box,
        w: Math.min(window.innerWidth - 20, Math.max(160, d.box.w + dx)),
        h: Math.min(window.innerHeight - 20, Math.max(140, d.box.h + dy)),
      });
    }
  };
  const end = () => (drag.current = null);

  return (
    <section
      aria-label="Ventana de referencia"
      className="glass absolute z-20 flex flex-col overflow-hidden rounded-2xl"
      style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
    >
      <header
        className="grid h-9 shrink-0 cursor-move touch-none grid-cols-[minmax(0,1fr)_auto] items-center pl-3"
        onPointerDown={start("move")}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <span className="truncate text-xs font-medium text-muted-foreground">Referencia</span>
        <span className="flex" onPointerDown={(e) => e.stopPropagation()}>
          <IconButton label="Elegir imagen de referencia" className="size-9" onClick={() => fileRef.current?.click()}>
            <ImagePlus className="size-4" />
          </IconButton>
          <IconButton label="Cerrar referencia" className="size-9" onClick={onClose}>
            <X className="size-4" />
          </IconButton>
        </span>
      </header>
      <div className="relative min-h-0 flex-1 bg-black/20">
        {url ? (
          <img src={url} alt="Imagen de referencia" draggable={false} className="size-full object-contain" />
        ) : (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex size-full flex-col items-center justify-center gap-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <ImagePlus className="size-6" />
            Elegir una foto de referencia
          </button>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Archivo de referencia"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) setUrl(URL.createObjectURL(f));
          e.target.value = "";
        }}
      />
      <span
        role="separator"
        aria-label="Cambiar tamaño de la referencia"
        className="absolute right-0 bottom-0 size-7 cursor-nwse-resize touch-none"
        onPointerDown={start("size")}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <span className="absolute right-1.5 bottom-1.5 size-3 rounded-br-md border-r-2 border-b-2 border-foreground/60" />
      </span>
    </section>
  );
}
