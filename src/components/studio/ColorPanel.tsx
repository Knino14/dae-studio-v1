// Colour wheel (hue ring + saturation/brightness square), HSB/RGB sliders, harmonies, recents and palette.
import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import {
  HARMONY_LABELS,
  harmony,
  hexToRgb,
  hsvToRgb,
  rgbToHex,
  rgbToHsv,
  type HSV,
  type HarmonyKind,
} from "@/studio/color";
import type { StudioEngine } from "@/studio/engine";
import { LabeledSlider, SectionTitle, Segmented, SelectInput, TextInput } from "./ui";
import { PanelShell } from "./panels";

const WHEEL = 232;
const RING = 24;
const SQ = Math.floor(((WHEEL - RING * 2 - 14) / Math.SQRT2));

function Swatches({
  colors,
  label,
  onPick,
  onRemove,
}: {
  colors: string[];
  label: string;
  onPick: (c: string) => void;
  onRemove?: (c: string) => void;
}) {
  return (
    <div role="list" aria-label={label} className="flex flex-wrap gap-1.5">
      {colors.map((c, i) => (
        <button
          key={`${c}-${i}`}
          type="button"
          role="listitem"
          aria-label={`Color ${c}`}
          title={onRemove ? `${c} · doble toque para quitar` : c}
          onClick={() => onPick(c)}
          onDoubleClick={() => onRemove?.(c)}
          className="size-8 rounded-full border border-black/25 shadow-xs focus-visible:outline-2 focus-visible:outline-ring"
          style={{ backgroundColor: c }}
        />
      ))}
    </div>
  );
}

export function ColorPanel({
  engine,
  side,
  recents,
  palette,
  onPalette,
  onClose,
}: {
  engine: StudioEngine;
  side: "left" | "right";
  recents: string[];
  palette: string[];
  onPalette: (p: string[]) => void;
  onClose: () => void;
}) {
  const [hsv, setHsv] = useState<HSV>(() => rgbToHsv(hexToRgb(engine.color) ?? { r: 0, g: 0, b: 0 }));
  const [mode, setMode] = useState<"hsb" | "rgb">("hsb");
  const [kind, setKind] = useState<HarmonyKind>("complementary");
  const [hex, setHex] = useState(engine.color);
  const wheelRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<"ring" | "square" | null>(null);

  // Follow colours picked elsewhere (eyedropper, swatches) without losing the hue of grays.
  useEffect(() => {
    setHex(engine.color);
    setHsv((cur) => {
      if (rgbToHex(hsvToRgb(cur)) === engine.color) return cur;
      const next = rgbToHsv(hexToRgb(engine.color) ?? { r: 0, g: 0, b: 0 });
      return next.s === 0 ? { ...next, h: cur.h } : next;
    });
  }, [engine.color]);

  const apply = (next: HSV) => {
    setHsv(next);
    engine.setColor(rgbToHex(hsvToRgb(next)));
  };
  const rgb = hsvToRgb(hsv);
  const pure = rgbToHex(hsvToRgb({ h: hsv.h, s: 1, v: 1 }));

  const onWheelPointer = (e: React.PointerEvent, start: boolean) => {
    const r = wheelRef.current?.getBoundingClientRect();
    if (!r) return;
    const x = e.clientX - r.left - WHEEL / 2;
    const y = e.clientY - r.top - WHEEL / 2;
    if (start) {
      const dist = Math.hypot(x, y);
      dragging.current = dist > WHEEL / 2 - RING - 6 ? "ring" : "square";
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (dragging.current === "ring") {
      apply({ ...hsv, h: ((Math.atan2(y, x) * 180) / Math.PI + 90 + 360) % 360 });
    } else if (dragging.current === "square") {
      const s = Math.min(1, Math.max(0, (x + SQ / 2) / SQ));
      const v = Math.min(1, Math.max(0, 1 - (y + SQ / 2) / SQ));
      apply({ ...hsv, s, v });
    }
  };

  const ringAngle = ((hsv.h - 90) * Math.PI) / 180;
  const ringR = WHEEL / 2 - RING / 2;

  return (
    <PanelShell title="Color" side={side} onClose={onClose}>
      <div className="flex justify-center pt-1">
        <div
          ref={wheelRef}
          role="application"
          aria-label="Rueda de color: anillo de tono y cuadro de saturación y brillo"
          className="relative touch-none"
          style={{ width: WHEEL, height: WHEEL }}
          onPointerDown={(e) => onWheelPointer(e, true)}
          onPointerMove={(e) => {
            if (dragging.current && e.currentTarget.hasPointerCapture(e.pointerId)) onWheelPointer(e, false);
          }}
          onPointerUp={() => (dragging.current = null)}
          onPointerCancel={() => (dragging.current = null)}
        >
          <div
            className="absolute inset-0 rounded-full"
            style={{
              background:
                "conic-gradient(from 0deg, #f00, #ff0 60deg, #0f0 120deg, #0ff 180deg, #00f 240deg, #f0f 300deg, #f00)",
              WebkitMask: `radial-gradient(circle, transparent ${WHEEL / 2 - RING - 0.5}px, #000 ${WHEEL / 2 - RING}px)`,
              mask: `radial-gradient(circle, transparent ${WHEEL / 2 - RING - 0.5}px, #000 ${WHEEL / 2 - RING}px)`,
            }}
          />
          <div
            className="absolute rounded-md"
            style={{
              width: SQ,
              height: SQ,
              left: (WHEEL - SQ) / 2,
              top: (WHEEL - SQ) / 2,
              background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${pure})`,
            }}
          />
          <div
            className="pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-sm ring-1 ring-black/40"
            style={{
              left: WHEEL / 2 + Math.cos(ringAngle) * ringR,
              top: WHEEL / 2 + Math.sin(ringAngle) * ringR,
              backgroundColor: pure,
            }}
          />
          <div
            className="pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-sm ring-1 ring-black/40"
            style={{
              left: (WHEEL - SQ) / 2 + hsv.s * SQ,
              top: (WHEEL - SQ) / 2 + (1 - hsv.v) * SQ,
              backgroundColor: engine.color,
            }}
          />
        </div>
      </div>

      <div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        <div className="size-11 rounded-xl border border-black/25" style={{ backgroundColor: engine.color }} aria-hidden />
        <TextInput
          aria-label="Código hexadecimal"
          value={hex}
          maxLength={7}
          spellCheck={false}
          autoCapitalize="off"
          onChange={(e) => {
            setHex(e.target.value);
            const c = hexToRgb(e.target.value);
            if (c && e.target.value.replace("#", "").length === 6) engine.setColor(rgbToHex(c));
          }}
          onBlur={() => setHex(engine.color)}
          className="h-10 font-mono text-sm uppercase"
        />
      </div>

      <div className="mt-3">
        <Segmented
          label="Modelo de color"
          value={mode}
          options={[
            { value: "hsb", label: "HSB" },
            { value: "rgb", label: "RGB" },
          ]}
          onChange={setMode}
        />
      </div>
      <div className="mt-3 space-y-2.5">
        {mode === "hsb" ? (
          <>
            <LabeledSlider label="Tono" display={`${Math.round(hsv.h)}°`} value={hsv.h} min={0} max={359} step={1} onChange={(h) => apply({ ...hsv, h })} />
            <LabeledSlider label="Saturación" display={`${Math.round(hsv.s * 100)}%`} value={hsv.s} min={0} max={1} step={0.01} onChange={(s) => apply({ ...hsv, s })} />
            <LabeledSlider label="Brillo" display={`${Math.round(hsv.v * 100)}%`} value={hsv.v} min={0} max={1} step={0.01} onChange={(v) => apply({ ...hsv, v })} />
          </>
        ) : (
          (["r", "g", "b"] as const).map((ch) => (
            <LabeledSlider
              key={ch}
              label={ch === "r" ? "Rojo" : ch === "g" ? "Verde" : "Azul"}
              display={`${rgb[ch]}`}
              value={rgb[ch]}
              min={0}
              max={255}
              step={1}
              onChange={(v) => engine.setColor(rgbToHex({ ...rgb, [ch]: v }))}
            />
          ))
        )}
      </div>

      <SectionTitle>Armonía</SectionTitle>
      <div className="space-y-2">
        <SelectInput aria-label="Tipo de armonía" value={kind} onChange={(e) => setKind(e.target.value as HarmonyKind)}>
          {(Object.keys(HARMONY_LABELS) as HarmonyKind[]).map((k) => (
            <option key={k} value={k}>
              {HARMONY_LABELS[k]}
            </option>
          ))}
        </SelectInput>
        <Swatches colors={harmony(hsv, kind)} label="Colores armónicos" onPick={(c) => engine.setColor(c)} />
      </div>

      <SectionTitle>Recientes</SectionTitle>
      {recents.length ? (
        <Swatches colors={recents} label="Colores recientes" onPick={(c) => engine.setColor(c)} />
      ) : (
        <p className="text-xs text-muted-foreground">Los colores que uses aparecerán aquí.</p>
      )}

      <SectionTitle>Mi paleta</SectionTitle>
      <div className="flex flex-wrap items-center gap-1.5">
        <Swatches
          colors={palette}
          label="Mi paleta"
          onPick={(c) => engine.setColor(c)}
          onRemove={(c) => onPalette(palette.filter((x) => x !== c))}
        />
        <button
          type="button"
          aria-label="Añadir el color actual a mi paleta"
          title="Añadir el color actual"
          onClick={() => {
            if (!palette.includes(engine.color)) onPalette([...palette, engine.color].slice(-40));
          }}
          className="flex size-8 items-center justify-center rounded-full border border-dashed border-foreground/40 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Plus className="size-4" />
        </button>
      </div>
      {palette.length > 0 && <p className="mt-2 text-[11px] text-muted-foreground">Doble toque sobre un color para quitarlo.</p>}
    </PanelShell>
  );
}
