// The drawing workspace: full-screen canvas with a slim top bar, a tool rail and floating panels.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Blend,
  Brush,
  ChevronLeft,
  Download,
  Eraser,
  Hand,
  Image as ImageIcon,
  Layers,
  LoaderCircle,
  Pipette,
  Redo2,
  Ruler,
  Settings as SettingsIcon,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { kvGet, kvSet } from "@/studio/db";
import type { StudioEngine } from "@/studio/engine";
import { BackupAgent, openEngine, useBackupState } from "@/studio/persistence";
import { useSettings } from "@/studio/settings";
import { queueSync, setOpenProject, useSyncInfo } from "@/studio/sync";
import type { Tool } from "@/studio/types";
import { cn } from "@/lib/utils";
import { ColorPanel } from "./ColorPanel";
import { ExportDialog } from "./ExportDialog";
import { BrushPanel, GuidesPanel, LayersPanel } from "./panels";
import { ReferenceWindow } from "./ReferenceWindow";
import { Button, IconButton, Slider } from "./ui";

type Panel = "brush" | "layers" | "color" | "guides" | null;

const TOOLS: { tool: Tool; label: string; icon: typeof Brush }[] = [
  { tool: "brush", label: "Pincel (B)", icon: Brush },
  { tool: "eraser", label: "Borrador (E)", icon: Eraser },
  { tool: "smudge", label: "Difuminar (S)", icon: Blend },
  { tool: "eyedropper", label: "Cuentagotas (I)", icon: Pipette },
  { tool: "hand", label: "Mover lienzo (H)", icon: Hand },
];

/** Tiny, silent status dot: local backup + cloud sync. */
function StatusDot() {
  const backup = useBackupState();
  const sync = useSyncInfo();
  let label = "Copia local al día";
  let color = "bg-foreground/45";
  let pulse = false;
  if (backup === "error") {
    label = "No se pudo guardar la copia local";
    color = "bg-destructive";
  } else if (backup === "saving" || backup === "pending") {
    label = "Guardando copia…";
    color = "bg-warn";
    pulse = backup === "saving";
  } else if (sync.state === "syncing") {
    label = "Sincronizando con la nube…";
    color = "bg-ok";
    pulse = true;
  } else if (sync.state === "idle" && sync.pending === 0) {
    label = "Guardado y sincronizado con la nube";
    color = "bg-ok";
  } else if (sync.state === "idle" || sync.state === "error") {
    label = "Guardado en este dispositivo · pendiente de subir a la nube";
  } else if (sync.state === "offline") {
    label = "Guardado en este dispositivo · sin conexión";
  }
  return (
    <span role="status" aria-label={label} title={label} className="flex size-6 shrink-0 items-center justify-center">
      <span className={cn("size-2 rounded-full", color, pulse && "animate-soft-pulse")} />
    </span>
  );
}

export function StudioView({
  projectId,
  onExit,
  onOpenSettings,
}: {
  projectId: string;
  onExit: () => void;
  onOpenSettings: () => void;
}) {
  const [engine, setEngine] = useState<StudioEngine | null>(null);
  const agentRef = useRef<BackupAgent | null>(null);
  const [leaving, setLeaving] = useState(false);
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;

  useEffect(() => {
    let cancelled = false;
    let loaded: StudioEngine | null = null;
    let agent: BackupAgent | null = null;
    setOpenProject(projectId);
    openEngine(projectId)
      .then((e) => {
        if (!e) {
          toast.error("No se encontró la obra");
          onExitRef.current();
          return;
        }
        if (cancelled) {
          e.dispose();
          return;
        }
        loaded = e;
        agent = new BackupAgent(e);
        agent.start();
        agentRef.current = agent;
        setEngine(e);
      })
      .catch(() => {
        toast.error("No se pudo abrir la obra");
        onExitRef.current();
      });
    return () => {
      cancelled = true;
      setOpenProject(null);
      agentRef.current = null;
      const e = loaded;
      if (agent && e) void agent.stop().finally(() => {
        e.dispose();
        queueSync(1500);
      });
    };
  }, [projectId]);

  const exit = async () => {
    if (leaving) return;
    setLeaving(true);
    try {
      await agentRef.current?.stop();
    } finally {
      onExit();
    }
  };

  if (!engine) {
    return (
      <div className="flex size-full items-center justify-center bg-workspace text-muted-foreground" role="status">
        <LoaderCircle className="mr-2 size-5 animate-spin" /> Abriendo obra…
      </div>
    );
  }
  return <Workspace engine={engine} onExit={exit} leaving={leaving} onOpenSettings={onOpenSettings} />;
}

function Workspace({
  engine,
  onExit,
  leaving,
  onOpenSettings,
}: {
  engine: StudioEngine;
  onExit: () => void;
  leaving: boolean;
  onOpenSettings: () => void;
}) {
  useSyncExternalStore(engine.subscribe, engine.getVersion, engine.getVersion);
  const settings = useSettings();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [showExport, setShowExport] = useState(false);
  const [showRef, setShowRef] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [recents, setRecents] = useState<string[]>([]);
  const [palette, setPalette] = useState<string[]>([]);
  const [drop, setDrop] = useState<{ x: number; y: number } | null>(null);
  const swatchDrag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const railSide = settings.handed === "right" ? "left" : "right";
  const panelSide = settings.handed === "right" ? "right" : "left";
  const dark = settings.theme === "dark";
  const ink = dark ? "#ececec" : "#262626";

  // Canvas lifecycle.
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    engine.attach(c);
    const ro = new ResizeObserver(() => engine.resize());
    ro.observe(c);
    return () => {
      ro.disconnect();
      engine.detach();
    };
  }, [engine]);

  useEffect(() => {
    engine.workspaceColor = dark ? "#262626" : "#d6d6d6";
    engine.guideColor = dark ? "rgba(226,170,214,0.95)" : "rgba(150,60,130,0.9)";
    engine.requestRender();
  }, [engine, dark]);

  // Notices, recent colours, saved palette.
  useEffect(() => {
    engine.onNotice = (msg) => toast(msg, { duration: 1600 });
    engine.onColorUsed = (c) =>
      setRecents((cur) => {
        if (cur[0] === c) return cur;
        const next = [c, ...cur.filter((x) => x !== c)].slice(0, 16);
        void kvSet("recents", next).catch(() => {});
        return next;
      });
    void kvGet<string[]>("recents").then((r) => r && setRecents(r));
    void kvGet<string[]>("palette").then((p) => p && setPalette(p));
    return () => {
      engine.onNotice = null;
      engine.onColorUsed = null;
    };
  }, [engine]);

  // Desktop keyboard shortcuts.
  useEffect(() => {
    const typing = (t: EventTarget | null) =>
      t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
    const down = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) engine.redo();
        else engine.undo();
      } else if (mod && k === "y") {
        e.preventDefault();
        engine.redo();
      } else if (mod || e.altKey) return;
      else if (e.code === "Space") {
        e.preventDefault();
        engine.spaceDown = true;
      } else if (k === "b") engine.setTool("brush");
      else if (k === "e") engine.setTool("eraser");
      else if (k === "i") engine.setTool("eyedropper");
      else if (k === "s") engine.setTool("smudge");
      else if (k === "h") engine.setTool("hand");
      else if (e.key === "[") engine.stepSize(-1);
      else if (e.key === "]") engine.stepSize(1);
      else if (k === "0") engine.fitView();
      else if (e.key === "Escape") setPanel(null);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") engine.spaceDown = false;
    };
    const blur = () => (engine.spaceDown = false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [engine]);

  const toggle = (p: Exclude<Panel, null>) => setPanel((cur) => (cur === p ? null : p));
  const params = engine.currentParams;
  const paintTool = engine.tool === "brush" || engine.tool === "eraser" || engine.tool === "smudge";

  // ColorDrop: drag the colour swatch onto the canvas to flood-fill.
  const swatchDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    swatchDrag.current = { x: e.clientX, y: e.clientY, moved: false };
  };
  const swatchMove = (e: React.PointerEvent) => {
    const d = swatchDrag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) d.moved = true;
    if (d.moved) setDrop({ x: e.clientX, y: e.clientY });
  };
  const swatchUp = (e: React.PointerEvent) => {
    const d = swatchDrag.current;
    swatchDrag.current = null;
    setDrop(null);
    if (!d) return;
    if (!d.moved) {
      toggle("color");
      return;
    }
    const c = canvasRef.current;
    if (!c || document.elementFromPoint(e.clientX, e.clientY) !== c) return;
    const r = c.getBoundingClientRect();
    if (!engine.dropFill(e.clientX - r.left, e.clientY - r.top)) {
      toast("Suelta el color dentro del lienzo", { duration: 1600 });
    }
  };

  return (
    <div className="relative size-full overflow-hidden bg-workspace">
      <canvas
        ref={canvasRef}
        aria-label="Lienzo de dibujo"
        className={cn("absolute inset-0 size-full touch-none", engine.tool === "hand" ? "cursor-grab" : "cursor-crosshair")}
      />

      {/* Top bar */}
      <header
        className="glass absolute inset-x-0 top-0 z-30 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-none border-x-0 border-t-0 px-2"
        style={{
          paddingTop: "env(safe-area-inset-top)",
          paddingLeft: "max(0.5rem, env(safe-area-inset-left))",
          paddingRight: "max(0.5rem, env(safe-area-inset-right))",
        }}
      >
        <div className="flex h-12 min-w-0 items-center gap-1">
          <Button variant="ghost" onClick={onExit} disabled={leaving} className="h-10 shrink-0 px-2.5" aria-label="Volver a la galería">
            {leaving ? <LoaderCircle className="size-4 animate-spin" /> : <ChevronLeft className="size-4" />}
            <span className="hidden sm:inline">Galería</span>
          </Button>
          {renaming ? (
            <input
              autoFocus
              defaultValue={engine.name}
              aria-label="Nombre de la obra"
              maxLength={60}
              className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background/60 px-2 text-sm sm:max-w-64"
              onBlur={(e) => {
                engine.setDoc({ name: e.target.value.trim() || engine.name });
                setRenaming(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
              }}
            />
          ) : (
            <button
              type="button"
              onClick={() => setRenaming(true)}
              title="Cambiar nombre"
              className="min-w-0 truncate rounded-lg px-2 py-1.5 text-sm font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            >
              {engine.name}
            </button>
          )}
          <StatusDot />
        </div>
        <div className="flex h-12 items-center">
          <IconButton label="Deshacer" onClick={() => engine.undo()} disabled={!engine.canUndo}>
            <Undo2 className="size-[18px]" />
          </IconButton>
          <IconButton label="Rehacer" onClick={() => engine.redo()} disabled={!engine.canRedo}>
            <Redo2 className="size-[18px]" />
          </IconButton>
          <span className="mx-1 h-5 w-px bg-border" aria-hidden />
          <IconButton label="Guías de dibujo" active={panel === "guides"} onClick={() => toggle("guides")}>
            <Ruler className="size-[18px]" />
          </IconButton>
          <IconButton label="Ventana de referencia" active={showRef} onClick={() => setShowRef((v) => !v)}>
            <ImageIcon className="size-[18px]" />
          </IconButton>
          <IconButton label="Capas" active={panel === "layers"} onClick={() => toggle("layers")}>
            <Layers className="size-[18px]" />
          </IconButton>
          <IconButton label="Exportar" onClick={() => setShowExport(true)}>
            <Download className="size-[18px]" />
          </IconButton>
          <IconButton label="Ajustes" onClick={onOpenSettings}>
            <SettingsIcon className="size-[18px]" />
          </IconButton>
        </div>
      </header>

      {/* Tool rail */}
      <nav
        aria-label="Herramientas"
        className={cn(
          "glass absolute z-20 flex max-h-[calc(100dvh-5.5rem)] w-14 flex-col items-center gap-1 rounded-2xl py-2",
          railSide === "left" ? "left-3" : "right-3",
        )}
        style={{
          top: "calc(50% + 1.5rem)",
          transform: "translateY(-50%)",
          ...(railSide === "left"
            ? { marginLeft: "env(safe-area-inset-left)" }
            : { marginRight: "env(safe-area-inset-right)" }),
        }}
      >
        {TOOLS.map(({ tool, label, icon: Icon }) => (
          <IconButton
            key={tool}
            label={label}
            active={engine.tool === tool}
            onClick={() => {
              if (engine.tool === tool && tool !== "eyedropper" && tool !== "hand") toggle("brush");
              else engine.setTool(tool);
            }}
          >
            <Icon className="size-[18px]" />
          </IconButton>
        ))}
        <span className="my-1 h-px w-8 bg-border" aria-hidden />
        <span className="text-[10px] tabular-nums text-muted-foreground" aria-hidden>
          {Math.round(params.size)}
        </span>
        <Slider
          vertical
          label="Tamaño del pincel"
          value={params.size}
          min={0.5}
          max={600}
          step={0.5}
          log
          onChange={(v) => engine.setParams({ size: Math.max(0.5, v) })}
          className={cn("h-32 min-h-16 shrink", !paintTool && "pointer-events-none opacity-40")}
        />
        <span className="mt-1 text-[10px] tabular-nums text-muted-foreground" aria-hidden>
          {Math.round(params.opacity * 100)}%
        </span>
        <Slider
          vertical
          label="Opacidad del pincel"
          value={params.opacity}
          min={0.02}
          max={1}
          step={0.01}
          onChange={(v) => engine.setParams({ opacity: v })}
          className={cn("h-24 min-h-16 shrink", !paintTool && "pointer-events-none opacity-40")}
        />
        <button
          type="button"
          aria-label="Color actual. Toca para abrir el color o arrástralo al lienzo para rellenar"
          title="Color · arrástralo al lienzo para rellenar (ColorDrop)"
          onPointerDown={swatchDown}
          onPointerMove={swatchMove}
          onPointerUp={swatchUp}
          onPointerCancel={() => {
            swatchDrag.current = null;
            setDrop(null);
          }}
          className="mt-2 size-10 shrink-0 touch-none rounded-full border-2 border-white/80 shadow-sm ring-1 ring-black/40 focus-visible:outline-2 focus-visible:outline-ring"
          style={{ backgroundColor: engine.color }}
        />
      </nav>

      {drop && (
        <span
          aria-hidden
          className="pointer-events-none fixed z-50 size-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-lg ring-1 ring-black/40"
          style={{ left: drop.x, top: drop.y, backgroundColor: engine.color }}
        />
      )}

      {/* ColorDrop threshold */}
      {engine.fillActive && (
        <div
          role="group"
          aria-label="Umbral de ColorDrop"
          className="glass animate-pop absolute left-1/2 z-30 grid w-[min(24rem,calc(100vw-9rem))] -translate-x-1/2 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl px-3 py-2"
          style={{ top: "calc(env(safe-area-inset-top) + 3.75rem)" }}
        >
          <span className="text-xs whitespace-nowrap text-muted-foreground">
            Umbral {Math.round(engine.fillTolerance * 100)}%
          </span>
          <Slider
            label="Umbral de relleno"
            value={engine.fillTolerance}
            min={0}
            max={1}
            step={0.01}
            onChange={(v) => engine.setFillTolerance(v)}
          />
          <Button variant="primary" className="h-8 px-3" onClick={() => engine.finalizeFill()}>
            Listo
          </Button>
        </div>
      )}

      {panel === "brush" && <BrushPanel engine={engine} side={panelSide} ink={ink} onClose={() => setPanel(null)} />}
      {panel === "layers" && <LayersPanel engine={engine} side={panelSide} onClose={() => setPanel(null)} />}
      {panel === "guides" && <GuidesPanel engine={engine} side={panelSide} onClose={() => setPanel(null)} />}
      {panel === "color" && (
        <ColorPanel
          engine={engine}
          side={panelSide}
          recents={recents}
          palette={palette}
          onPalette={(p) => {
            setPalette(p);
            void kvSet("palette", p).catch(() => {});
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {showRef && <ReferenceWindow onClose={() => setShowRef(false)} />}
      {showExport && <ExportDialog engine={engine} onClose={() => setShowExport(false)} />}
    </div>
  );
}
