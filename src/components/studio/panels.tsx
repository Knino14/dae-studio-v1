// Floating studio panels: brush studio, layers and guides.
import { useEffect, useRef, useState } from "react";
import {
  ChevronsDown,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  GripVertical,
  Lock,
  Plus,
  RotateCcw,
  Scissors,
  Trash2,
  X,
} from "lucide-react";
import { BRUSH_FAMILIES, BRUSHES_FOR_TOOL, tintedTip, type BrushDef, type BrushFamily } from "@/studio/brushes";
import type { StudioEngine } from "@/studio/engine";
import { taperFactor } from "@/studio/pressure";
import { updateSettings, useSettings } from "@/studio/settings";
import {
  BLEND_LABELS,
  PAPER_LABELS,
  SYMMETRY_LABELS,
  type BlendMode,
  type PaperTexture,
  type Symmetry,
} from "@/studio/types";
import { cn } from "@/lib/utils";
import { Button, IconButton, LabeledSlider, SectionTitle, Segmented, SelectInput, Toggle } from "./ui";

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function PanelShell({
  title,
  side,
  onClose,
  actions,
  children,
}: {
  title: string;
  side: "left" | "right";
  onClose: () => void;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={cn(
        "glass animate-pop absolute z-30 flex w-[min(20rem,calc(100vw-5.5rem))] flex-col overflow-hidden rounded-2xl",
        side === "right" ? "right-3" : "left-3",
      )}
      style={{
        top: "calc(env(safe-area-inset-top) + 3.75rem)",
        maxHeight: "calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 4.75rem)",
      }}
    >
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 px-4 pt-2.5 pb-1">
        <h2 className="truncate text-sm font-semibold">{title}</h2>
        <div className="flex items-center">
          {actions}
          <IconButton label="Cerrar panel" onClick={onClose} className="size-9">
            <X className="size-4" />
          </IconButton>
        </div>
      </header>
      <div className="scroll-y min-h-0 flex-1 px-4 pb-4">{children}</div>
    </section>
  );
}

function BrushPreview({ brush, ink }: { brush: BrushDef; ink: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const W = c.width;
    const H = c.height;
    ctx.clearRect(0, 0, W, H);
    const tip = tintedTip(brush, ink);
    const base = Math.min(H * 0.62, Math.max(H * 0.2, brush.defaults.size * 0.9));
    const flow = Math.max(0.12, brush.defaults.flow);
    let x = 16;
    while (x < W - 16) {
      const t = (x - 16) / (W - 32);
      const pr = Math.pow(Math.sin(Math.PI * t), 0.7);
      const size = Math.max(1.5, base * (1 - brush.pressureSize + brush.pressureSize * pr));
      const y = H / 2 + Math.sin(t * Math.PI * 2) * H * 0.16;
      ctx.globalAlpha = Math.min(1, flow * (1 - brush.pressureFlow + brush.pressureFlow * pr));
      ctx.drawImage(tip, x - size / 2, y - size / 2, size, size);
      x += Math.max(0.6, size * brush.spacing);
    }
    ctx.globalAlpha = 1;
  }, [brush, ink]);
  return <canvas ref={ref} width={232} height={64} className="h-8 w-[116px] shrink-0" aria-hidden />;
}

function TaperPreview({ start, end, ink }: { start: number; end: number; ink: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const W = c.width;
    const H = c.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = ink;
    const total = W - 40;
    const max = H * 0.3;
    ctx.beginPath();
    for (let i = 0; i <= total; i += 2) {
      const f = taperFactor(i, total, start * total * 0.45, end * total * 0.45, true);
      const y = H / 2 + Math.sin((i / total) * Math.PI * 2) * H * 0.12;
      ctx.lineTo(20 + i, y - max * f);
    }
    for (let i = total; i >= 0; i -= 2) {
      const f = taperFactor(i, total, start * total * 0.45, end * total * 0.45, true);
      const y = H / 2 + Math.sin((i / total) * Math.PI * 2) * H * 0.12;
      ctx.lineTo(20 + i, y + max * f);
    }
    ctx.closePath();
    ctx.fill();
  }, [start, end, ink]);
  return <canvas ref={ref} width={560} height={96} className="h-12 w-full rounded-xl bg-track" aria-hidden />;
}

export function TaperControls({ ink }: { ink: string }) {
  const s = useSettings();
  return (
    <div className="space-y-3">
      <TaperPreview start={s.taperStart} end={s.taperEnd} ink={ink} />
      <LabeledSlider
        label="Afinado de entrada"
        display={pct(s.taperStart)}
        value={s.taperStart}
        min={0}
        max={1}
        step={0.01}
        onChange={(v) => updateSettings({ taperStart: v })}
      />
      <LabeledSlider
        label="Afinado de salida"
        display={pct(s.taperEnd)}
        value={s.taperEnd}
        min={0}
        max={1}
        step={0.01}
        onChange={(v) => updateSettings({ taperEnd: v })}
      />
    </div>
  );
}

export function BrushPanel({
  engine,
  side,
  ink,
  onClose,
}: {
  engine: StudioEngine;
  side: "left" | "right";
  ink: string;
  onClose: () => void;
}) {
  const group = engine.tool === "eraser" ? "eraser" : engine.tool === "smudge" ? "smudge" : "brush";
  const brush = engine.currentBrush;
  const p = engine.currentParams;
  const [family, setFamily] = useState<BrushFamily>(brush.family);
  const items = group === "brush" ? BRUSHES_FOR_TOOL.brush.filter((b) => b.family === family) : BRUSHES_FOR_TOOL[group];
  return (
    <PanelShell
      title="Estudio de pinceles"
      side={side}
      onClose={onClose}
      actions={
        <IconButton label="Restablecer pincel" onClick={() => engine.resetParams()} className="size-9">
          <RotateCcw className="size-4" />
        </IconButton>
      }
    >
      <Segmented
        label="Tipo de herramienta"
        value={group}
        options={[
          { value: "brush", label: "Pinceles" },
          { value: "eraser", label: "Borradores" },
          { value: "smudge", label: "Difuminar" },
        ]}
        onChange={(g) => engine.setTool(g)}
      />
      {group === "brush" && (
        <label className="mt-3 block space-y-1.5 text-xs text-muted-foreground">
          Categoría
          <SelectInput aria-label="Categoría de pinceles" value={family} onChange={(e) => setFamily(e.target.value as BrushFamily)}>
            {BRUSH_FAMILIES.map((f) => (
              <option key={f} value={f}>
                {f} · {BRUSHES_FOR_TOOL.brush.filter((b) => b.family === f).length}
              </option>
            ))}
          </SelectInput>
        </label>
      )}
      <ul className="mt-3 space-y-1" aria-label={group === "brush" ? family : "Herramientas disponibles"}>
        {items.map((b) => (
          <li key={b.id}>
            <button
              type="button"
              aria-pressed={b.id === brush.id}
              onClick={() => engine.selectBrush(b.id)}
              className={cn(
                "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                b.id === brush.id ? "bg-accent ring-1 ring-primary/60" : "hover:bg-accent/60",
              )}
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{b.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{b.hint}</span>
              </span>
              <BrushPreview brush={b} ink={ink} />
            </button>
          </li>
        ))}
      </ul>
      <SectionTitle>Ajustes del trazo</SectionTitle>
      <div className="space-y-3">
        <LabeledSlider
          label="Tamaño"
          display={`${Number.isInteger(p.size) ? p.size : p.size.toFixed(1)} px`}
          value={p.size}
          min={0.5}
          max={600}
          step={0.5}
          log
          onChange={(v) => engine.setParams({ size: Math.max(0.5, v) })}
        />
        <LabeledSlider
          label="Opacidad"
          display={pct(p.opacity)}
          value={p.opacity}
          min={0.02}
          max={1}
          step={0.01}
          onChange={(v) => engine.setParams({ opacity: v })}
        />
        <LabeledSlider
          label={brush.kind === "smudge" ? "Intensidad" : "Flujo"}
          display={pct(p.flow)}
          value={p.flow}
          min={0.02}
          max={1}
          step={0.01}
          onChange={(v) => engine.setParams({ flow: v })}
        />
        <LabeledSlider
          label="Estabilización"
          display={pct(p.stabilization)}
          value={p.stabilization}
          min={0}
          max={1}
          step={0.01}
          onChange={(v) => engine.setParams({ stabilization: v })}
        />
      </div>
      <SectionTitle>Curva de presión y afinado</SectionTitle>
      <TaperControls ink={ink} />
    </PanelShell>
  );
}

const ROW_H = 56;

function LayerThumb({ engine, layerId, version }: { engine: StudioEngine; layerId: string; version: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    const layer = engine.layers.find((l) => l.id === layerId);
    if (!c || !ctx || !layer || layer.canvas.width === 0) return;
    ctx.clearRect(0, 0, c.width, c.height);
    const k = Math.min(c.width / engine.width, c.height / engine.height);
    const w = engine.width * k;
    const h = engine.height * k;
    ctx.fillStyle = engine.background;
    ctx.fillRect((c.width - w) / 2, (c.height - h) / 2, w, h);
    ctx.drawImage(layer.canvas, (c.width - w) / 2, (c.height - h) / 2, w, h);
  }, [engine, layerId, version]);
  return <canvas ref={ref} width={80} height={80} className="size-10 shrink-0 rounded-md bg-track" aria-hidden />;
}

export function LayersPanel({
  engine,
  side,
  onClose,
}: {
  engine: StudioEngine;
  side: "left" | "right";
  onClose: () => void;
}) {
  const [drag, setDrag] = useState<{ id: string; startY: number; dy: number } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const rows = [...engine.layers].reverse();
  const active = engine.active;
  const activeIdx = engine.layers.findIndex((l) => l.id === active.id);

  const endDrag = () => {
    if (!drag) return;
    const from = rows.findIndex((l) => l.id === drag.id);
    const to = Math.max(0, Math.min(rows.length - 1, from + Math.round(drag.dy / ROW_H)));
    setDrag(null);
    if (from !== to) engine.moveLayer(engine.layers.length - 1 - from, engine.layers.length - 1 - to);
  };

  return (
    <PanelShell
      title={`Capas · ${engine.layers.length}/${engine.maxLayers}`}
      side={side}
      onClose={onClose}
      actions={
        <IconButton label="Nueva capa" onClick={() => engine.addLayer()} className="size-9">
          <Plus className="size-4" />
        </IconButton>
      }
    >
      <ul>
        {rows.map((l) => {
          const dragging = drag?.id === l.id;
          return (
            <li
              key={l.id}
              style={{
                height: ROW_H,
                ...(dragging ? { transform: `translateY(${drag.dy}px)`, zIndex: 5, position: "relative" as const } : {}),
              }}
              className={cn(
                "grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-2 rounded-xl px-1.5",
                l.id === active.id ? "bg-accent ring-1 ring-primary/60" : "hover:bg-accent/50",
                dragging && "glass",
              )}
            >
              <span
                role="button"
                tabIndex={-1}
                aria-label={`Arrastrar para reordenar ${l.name}`}
                className="flex h-10 w-6 touch-none cursor-grab items-center justify-center text-muted-foreground"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDrag({ id: l.id, startY: e.clientY, dy: 0 });
                }}
                onPointerMove={(e) => {
                  if (drag?.id === l.id) setDrag({ ...drag, dy: e.clientY - drag.startY });
                }}
                onPointerUp={endDrag}
                onPointerCancel={() => setDrag(null)}
              >
                <GripVertical className="size-4" />
              </span>
              <button
                type="button"
                aria-label={`Seleccionar ${l.name}`}
                onClick={() => engine.selectLayer(l.id)}
                className="rounded-md focus-visible:outline-2 focus-visible:outline-ring"
              >
                <LayerThumb engine={engine} layerId={l.id} version={engine.version} />
              </button>
              {renaming === l.id ? (
                <input
                  autoFocus
                  defaultValue={l.name}
                  aria-label="Nombre de la capa"
                  maxLength={40}
                  className="h-9 min-w-0 rounded-lg border border-input bg-background/60 px-2 text-sm"
                  onBlur={(e) => {
                    engine.setLayer(l.id, { name: e.target.value.trim() || l.name });
                    setRenaming(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => (l.id === active.id ? setRenaming(l.id) : engine.selectLayer(l.id))}
                  className="min-w-0 text-left focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="block truncate text-sm">{l.name}</span>
                  <span className="flex items-center gap-1.5 truncate text-[11px] text-muted-foreground">
                    {l.clip && <Scissors className="size-3 shrink-0" aria-label="Máscara de recorte" />}
                    {l.alphaLock && <Lock className="size-3 shrink-0" aria-label="Bloqueo alfa" />}
                    <span className="truncate">
                      {BLEND_LABELS[l.blend]} · {pct(l.opacity)}
                    </span>
                  </span>
                </button>
              )}
              <IconButton
                label={l.visible ? `Ocultar ${l.name}` : `Mostrar ${l.name}`}
                onClick={() => engine.setLayer(l.id, { visible: !l.visible })}
                className="size-9"
              >
                {l.visible ? <Eye className="size-4" /> : <EyeOff className="size-4 text-muted-foreground" />}
              </IconButton>
            </li>
          );
        })}
      </ul>

      <SectionTitle>Capa activa</SectionTitle>
      <div className="space-y-3">
        <LabeledSlider
          label="Opacidad de la capa"
          display={pct(active.opacity)}
          value={active.opacity}
          min={0}
          max={1}
          step={0.01}
          onChange={(v) => engine.setLayer(active.id, { opacity: v })}
        />
        <label className="block space-y-1.5 text-xs text-muted-foreground">
          Modo de fusión
          <SelectInput
            value={active.blend}
            onChange={(e) => engine.setLayer(active.id, { blend: e.target.value as BlendMode })}
          >
            {(Object.keys(BLEND_LABELS) as BlendMode[]).map((b) => (
              <option key={b} value={b}>
                {BLEND_LABELS[b]}
              </option>
            ))}
          </SelectInput>
        </label>
        <div>
          <Toggle
            label="Bloqueo alfa"
            hint="Pinta solo sobre lo ya dibujado"
            checked={active.alphaLock}
            onChange={(v) => engine.setLayer(active.id, { alphaLock: v })}
          />
          <Toggle
            label="Máscara de recorte"
            hint="Se recorta con la capa de abajo"
            checked={active.clip}
            onChange={(v) => engine.setLayer(active.id, { clip: v })}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={() => engine.duplicateLayer(active.id)}>
            <Copy className="size-4" /> Duplicar
          </Button>
          <Button onClick={() => engine.mergeDown(active.id)} disabled={activeIdx <= 0}>
            <ChevronsDown className="size-4" /> Combinar
          </Button>
          <Button onClick={() => engine.clearLayer(active.id)}>
            <Eraser className="size-4" /> Limpiar
          </Button>
          <Button onClick={() => engine.deleteLayer(active.id)} disabled={engine.layers.length <= 1}>
            <Trash2 className="size-4" /> Eliminar
          </Button>
        </div>
      </div>

      <SectionTitle>Lienzo</SectionTitle>
      <div className="space-y-3">
        <label className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-sm">
          Color de fondo
          <input
            type="color"
            aria-label="Color de fondo"
            value={engine.background}
            onChange={(e) => engine.setDoc({ background: e.target.value })}
            className="h-9 w-14 cursor-pointer rounded-lg border border-input bg-transparent p-0.5"
          />
        </label>
        <label className="block space-y-1.5 text-xs text-muted-foreground">
          Textura de papel
          <SelectInput value={engine.paper} onChange={(e) => engine.setDoc({ paper: e.target.value as PaperTexture })}>
            {(Object.keys(PAPER_LABELS) as PaperTexture[]).map((k) => (
              <option key={k} value={k}>
                {PAPER_LABELS[k]}
              </option>
            ))}
          </SelectInput>
        </label>
      </div>
    </PanelShell>
  );
}

export function GuidesPanel({
  engine,
  side,
  onClose,
}: {
  engine: StudioEngine;
  side: "left" | "right";
  onClose: () => void;
}) {
  const sym: Symmetry[] = ["none", "vertical", "horizontal", "quadrant", "radial"];
  return (
    <PanelShell title="Guías de dibujo" side={side} onClose={onClose}>
      <SectionTitle>Simetría</SectionTitle>
      <div className="grid grid-cols-2 gap-1.5">
        {sym.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={engine.symmetry === s}
            onClick={() => engine.setGuides({ symmetry: s })}
            className={cn(
              "rounded-xl px-3 py-2 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring",
              engine.symmetry === s ? "bg-primary text-primary-foreground" : "bg-track hover:bg-accent",
              s === "none" && "col-span-2",
            )}
          >
            {SYMMETRY_LABELS[s]}
          </button>
        ))}
      </div>
      {engine.symmetry === "radial" && (
        <div className="mt-3">
          <LabeledSlider
            label="Segmentos radiales"
            display={`${engine.radialCount}`}
            value={engine.radialCount}
            min={3}
            max={16}
            step={1}
            onChange={(v) => engine.setGuides({ radialCount: Math.round(v) })}
          />
        </div>
      )}
      <SectionTitle>Cuadrícula</SectionTitle>
      <Toggle label="Mostrar cuadrícula" checked={engine.grid} onChange={(v) => engine.setGuides({ grid: v })} />
      {engine.grid && (
        <LabeledSlider
          label="Tamaño de celda"
          display={`${engine.gridSize} px`}
          value={engine.gridSize}
          min={8}
          max={Math.max(64, Math.round(Math.max(engine.width, engine.height) / 4))}
          log
          onChange={(v) => engine.setGuides({ gridSize: Math.round(v) })}
        />
      )}
      <SectionTitle>Vista</SectionTitle>
      <p className="mb-2 text-xs text-muted-foreground">
        Zoom {Math.round(engine.view.zoom * 100)}% · Rotación {Math.round((engine.view.rot * 180) / Math.PI)}°
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={() => engine.fitView()}>Ajustar a pantalla</Button>
        <Button onClick={() => engine.resetRotation()}>Enderezar lienzo</Button>
      </div>
    </PanelShell>
  );
}
