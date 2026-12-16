// Small UI primitives shared by the gallery and the studio.
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export function IconButton({
  label,
  active,
  className,
  children,
  ...rest
}: { label: string; active?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-foreground/85 transition-colors",
        "hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-35 disabled:pointer-events-none",
        active && "bg-primary text-primary-foreground hover:bg-primary",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Button({
  variant = "secondary",
  className,
  ...rest
}: { variant?: "primary" | "secondary" | "ghost" | "danger" } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium transition-colors",
        "focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-45 disabled:pointer-events-none",
        variant === "primary" && "bg-primary text-primary-foreground hover:bg-primary/90",
        variant === "secondary" && "bg-secondary text-secondary-foreground hover:bg-accent",
        variant === "ghost" && "text-foreground/85 hover:bg-accent",
        variant === "danger" && "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        className,
      )}
      {...rest}
    />
  );
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  step?: number;
  /** logarithmic scale, for brush size */
  log?: boolean;
  vertical?: boolean;
  className?: string;
}

/** Pointer-driven slider that works with finger, stylus and mouse. */
export function Slider({ label, value, min, max, onChange, step, log, vertical, className }: SliderProps) {
  const ref = useRef<HTMLDivElement>(null);
  const toT = (v: number) => clamp(log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min), 0, 1);
  const fromT = (t: number) => {
    let v = log ? min * Math.pow(max / min, t) : min + (max - min) * t;
    if (step) v = Math.round(v / step) * step;
    return clamp(v, min, max);
  };
  const update = (e: React.PointerEvent) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const t = vertical ? 1 - (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    onChange(fromT(clamp(t, 0, 1)));
  };
  const t = toT(value);
  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(value * 100) / 100}
      aria-orientation={vertical ? "vertical" : "horizontal"}
      className={cn(
        "relative touch-none rounded-full bg-track focus-visible:outline-2 focus-visible:outline-ring",
        vertical ? "w-9 min-h-16" : "h-7 w-full",
        className,
      )}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        update(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) update(e);
      }}
      onKeyDown={(e) => {
        const dir =
          e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
        if (!dir) return;
        e.preventDefault();
        onChange(fromT(clamp(t + dir * 0.02, 0, 1)));
      }}
    >
      <div
        className="pointer-events-none absolute rounded-full bg-foreground/25"
        style={vertical ? { left: 0, right: 0, bottom: 0, height: `${t * 100}%` } : { top: 0, bottom: 0, left: 0, width: `${t * 100}%` }}
      />
      <div
        className="pointer-events-none absolute size-5 rounded-full border border-black/20 bg-white shadow-sm"
        style={
          vertical
            ? { left: "50%", bottom: `calc(${t * 100}% - ${t * 20}px)`, transform: "translateX(-50%)" }
            : { top: "50%", left: `calc(${t * 100}% - ${t * 20}px)`, transform: "translateY(-50%)" }
        }
      />
    </div>
  );
}

export function LabeledSlider({
  display,
  ...props
}: SliderProps & { display: string }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-muted-foreground">{props.label}</span>
        <span className="tabular-nums text-foreground/90">{display}</span>
      </div>
      <Slider {...props} />
    </div>
  );
}

export function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl py-2 text-left focus-visible:outline-2 focus-visible:outline-ring"
    >
      <span className="min-w-0">
        <span className="block text-sm">{label}</span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
      <span
        className={cn(
          "relative h-6 w-11 shrink-0 rounded-full transition-colors",
          checked ? "bg-primary" : "bg-track",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform",
            checked ? "translate-x-[22px]" : "translate-x-0.5",
          )}
        />
      </span>
    </button>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-xl bg-track p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "min-w-0 flex-1 truncate rounded-lg px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring",
            value === o.value ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({
  title,
  onClose,
  children,
  wide,
  dismissable = true,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  dismissable?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dismissable) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, dismissable]);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      style={{ paddingTop: "max(1rem, env(safe-area-inset-top))", paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && dismissable) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "glass animate-pop flex max-h-full w-full flex-col overflow-hidden rounded-3xl",
          wide ? "max-w-2xl" : "max-w-md",
        )}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-5 pt-4 pb-2">
          <h2 className="truncate text-base font-semibold">{title}</h2>
          {dismissable && (
            <IconButton label="Cerrar" onClick={onClose} className="size-9">
              <X className="size-4" />
            </IconButton>
          )}
        </div>
        <div className="scroll-y min-h-0 flex-1 px-5 pb-5">{children}</div>
      </div>
    </div>
  );
}

export function TextInput({ className, ...rest }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-11 w-full rounded-xl border border-input bg-background/60 px-3 text-foreground placeholder:text-muted-foreground/70",
        "focus-visible:outline-2 focus-visible:outline-ring",
        className,
      )}
      {...rest}
    />
  );
}

export function SelectInput({ className, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-10 w-full rounded-xl border border-input bg-background/60 px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring",
        className,
      )}
      {...rest}
    />
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="mt-5 mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{children}</h3>;
}
