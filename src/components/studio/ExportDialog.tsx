import { useState } from "react";
import { Download, LoaderCircle } from "lucide-react";
import type { StudioEngine } from "@/studio/engine";
import { deliverFile, exportArtwork, FORMAT_INFO, type ExportFormat } from "@/studio/exporters";
import { cn } from "@/lib/utils";
import { Button, LabeledSlider, Modal, Toggle } from "./ui";

const FORMATS: ExportFormat[] = ["png", "jpg", "webp", "psd", "daestudio"];

export function ExportDialog({ engine, onClose }: { engine: StudioEngine; onClose: () => void }) {
  const [format, setFormat] = useState<ExportFormat>("png");
  const [transparent, setTransparent] = useState(false);
  const [paper, setPaper] = useState(true);
  const [quality, setQuality] = useState(0.92);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState<{ blob: Blob; filename: string } | null>(null);

  const reset = () => {
    setReady(null);
    setError(null);
  };
  const flat = format === "png" || format === "jpg" || format === "webp";

  const prepare = async () => {
    setBusy(true);
    setError(null);
    try {
      // Let the spinner paint before the heavy work starts.
      await new Promise((r) => setTimeout(r, 30));
      setReady(await exportArtwork(engine, format, { transparent, paper, quality }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo exportar la obra");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Exportar obra" onClose={onClose}>
      <div role="radiogroup" aria-label="Formato" className="space-y-1.5">
        {FORMATS.map((f) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={format === f}
            onClick={() => {
              setFormat(f);
              reset();
            }}
            className={cn(
              "grid w-full grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring",
              format === f ? "bg-accent ring-1 ring-primary/60" : "bg-track hover:bg-accent/70",
            )}
          >
            <span className="text-sm font-semibold">{FORMAT_INFO[f].label}</span>
            <span className="min-w-0 text-xs text-muted-foreground">{FORMAT_INFO[f].hint}</span>
          </button>
        ))}
      </div>

      {flat && (
        <div className="mt-3">
          {format !== "jpg" && (
            <Toggle
              label="Fondo transparente"
              hint="Exporta solo las capas, sin el color de fondo"
              checked={transparent}
              onChange={(v) => {
                setTransparent(v);
                reset();
              }}
            />
          )}
          {engine.paper !== "none" && !(transparent && format !== "jpg") && (
            <Toggle
              label="Incluir textura de papel"
              checked={paper}
              onChange={(v) => {
                setPaper(v);
                reset();
              }}
            />
          )}
          {format !== "png" && (
            <div className="mt-2">
              <LabeledSlider
                label="Calidad"
                display={`${Math.round(quality * 100)}%`}
                value={quality}
                min={0.4}
                max={1}
                step={0.01}
                onChange={(v) => {
                  setQuality(v);
                  reset();
                }}
              />
            </div>
          )}
        </div>
      )}

      <p className="mt-4 text-xs text-muted-foreground">
        {engine.width} × {engine.height} px · {engine.dpi} ppp · {engine.layers.length}{" "}
        {engine.layers.length === 1 ? "capa" : "capas"}
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        {ready ? (
          <Button variant="primary" onClick={() => void deliverFile(ready.blob, ready.filename)}>
            <Download className="size-4" /> Guardar {ready.filename.length > 26 ? "archivo" : ready.filename}
          </Button>
        ) : (
          <Button variant="primary" onClick={prepare} disabled={busy}>
            {busy && <LoaderCircle className="size-4 animate-spin" />}
            {busy ? "Preparando…" : "Preparar archivo"}
          </Button>
        )}
      </div>
    </Modal>
  );
}
