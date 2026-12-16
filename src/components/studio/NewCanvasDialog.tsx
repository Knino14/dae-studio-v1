import { useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import type { NewProjectOptions } from "@/studio/persistence";
import { PAPER_LABELS, type PaperTexture } from "@/studio/types";
import { cn } from "@/lib/utils";
import { Button, IconButton, Modal, SelectInput, TextInput } from "./ui";

interface Preset {
  id: string;
  name: string;
  detail: string;
  w: number;
  h: number;
  dpi: number;
}

export const PRESETS: Preset[] = [
  { id: "a4", name: "A4", detail: "300 ppp · impresión", w: 2480, h: 3508, dpi: 300 },
  { id: "45", name: "Ilustración 4:5", detail: "Redes y portafolio", w: 2400, h: 3000, dpi: 300 },
  { id: "169", name: "Fondo 16:9", detail: "Fondo de pantalla 4K", w: 3840, h: 2160, dpi: 144 },
  { id: "sq", name: "Cuadrado", detail: "2048 × 2048", w: 2048, h: 2048, dpi: 300 },
  { id: "custom", name: "Personalizado", detail: "Tus medidas en px y ppp", w: 1920, h: 1080, dpi: 300 },
];

export const MAX_CANVAS_SIDE = 8192;

export function NewCanvasDialog({
  onCreate,
  onClose,
}: {
  onCreate: (o: NewProjectOptions) => void;
  onClose: () => void;
}) {
  const [presetId, setPresetId] = useState("a4");
  const [name, setName] = useState("");
  const [w, setW] = useState(2480);
  const [h, setH] = useState(3508);
  const [dpi, setDpi] = useState(300);
  const [background, setBackground] = useState("#ffffff");
  const [paper, setPaper] = useState<PaperTexture>("none");
  const custom = presetId === "custom";
  const valid = w >= 16 && h >= 16 && w <= MAX_CANVAS_SIDE && h <= MAX_CANVAS_SIDE && dpi >= 30 && dpi <= 1200;

  const pick = (p: Preset) => {
    setPresetId(p.id);
    setW(p.w);
    setH(p.h);
    setDpi(p.dpi);
  };

  return (
    <Modal title="Nueva obra" onClose={onClose} wide>
      <div role="radiogroup" aria-label="Tamaño del lienzo" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={presetId === p.id}
            onClick={() => pick(p)}
            className={cn(
              "flex flex-col items-center gap-2 rounded-2xl p-3 text-center transition-colors focus-visible:outline-2 focus-visible:outline-ring",
              presetId === p.id ? "bg-accent ring-1 ring-primary/70" : "bg-track hover:bg-accent/70",
            )}
          >
            <span className="flex size-14 items-center justify-center" aria-hidden>
              <span
                className="rounded-[3px] border border-foreground/50 bg-foreground/10"
                style={{
                  width: `${Math.round(48 * Math.min(1, p.w / p.h))}px`,
                  height: `${Math.round(48 * Math.min(1, p.h / p.w))}px`,
                  borderStyle: p.id === "custom" ? "dashed" : "solid",
                }}
              />
            </span>
            <span className="text-sm font-medium">{p.name}</span>
            <span className="text-[11px] leading-tight text-muted-foreground">{p.detail}</span>
          </button>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_minmax(0,0.8fr)] items-end gap-2">
        <label className="block space-y-1.5 text-xs text-muted-foreground">
          Ancho (px)
          <TextInput
            type="number"
            inputMode="numeric"
            min={16}
            max={MAX_CANVAS_SIDE}
            value={w}
            disabled={!custom}
            onChange={(e) => setW(Math.round(Number(e.target.value)))}
          />
        </label>
        <IconButton
          label="Girar lienzo (intercambiar ancho y alto)"
          onClick={() => {
            setW(h);
            setH(w);
          }}
          className="mb-0.5"
        >
          <ArrowLeftRight className="size-4" />
        </IconButton>
        <label className="block space-y-1.5 text-xs text-muted-foreground">
          Alto (px)
          <TextInput
            type="number"
            inputMode="numeric"
            min={16}
            max={MAX_CANVAS_SIDE}
            value={h}
            disabled={!custom}
            onChange={(e) => setH(Math.round(Number(e.target.value)))}
          />
        </label>
        <label className="block space-y-1.5 text-xs text-muted-foreground">
          ppp
          <TextInput
            type="number"
            inputMode="numeric"
            min={30}
            max={1200}
            value={dpi}
            disabled={!custom}
            onChange={(e) => setDpi(Math.round(Number(e.target.value)))}
          />
        </label>
      </div>
      {!valid && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          El lienzo debe medir entre 16 y {MAX_CANVAS_SIDE} px por lado, entre 30 y 1200 ppp.
        </p>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto]">
        <label className="block space-y-1.5 text-xs text-muted-foreground">
          Nombre
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Sin título" maxLength={60} />
        </label>
        <label className="block space-y-1.5 text-xs text-muted-foreground">
          Textura de papel
          <SelectInput value={paper} onChange={(e) => setPaper(e.target.value as PaperTexture)} className="h-11">
            {(Object.keys(PAPER_LABELS) as PaperTexture[]).map((k) => (
              <option key={k} value={k}>
                {PAPER_LABELS[k]}
              </option>
            ))}
          </SelectInput>
        </label>
        <label className="block space-y-1.5 text-xs text-muted-foreground">
          Fondo
          <input
            type="color"
            aria-label="Color de fondo"
            value={background}
            onChange={(e) => setBackground(e.target.value)}
            className="block h-11 w-16 cursor-pointer rounded-xl border border-input bg-transparent p-1"
          />
        </label>
      </div>

      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          disabled={!valid}
          onClick={() => onCreate({ name: name.trim() || "Sin título", width: w, height: h, dpi, background, paper })}
        >
          Crear lienzo
        </Button>
      </div>
    </Modal>
  );
}
