import { useEffect, useRef, useState } from "react";
import { Camera, Download, Heart, ImagePlus, LoaderCircle, LogOut, RefreshCw, UserRound } from "lucide-react";
import { toast } from "sonner";
import giftAsset from "@/assets/ilustracion-pareja.webp.asset.json";
import { saveAvatar, saveDisplayName, signOut, useAccount } from "@/studio/account";
import { clearAll, kvGet, kvSet, listProjects, storageEstimate } from "@/studio/db";
import { isGiftCode } from "@/studio/gift";
import { isStandaloneOffline } from "@/studio/offline";
import { decodeImage, useLastSavedAt } from "@/studio/persistence";
import { updateSettings, useSettings } from "@/studio/settings";
import { syncNow, useSyncInfo } from "@/studio/sync";
import { cn } from "@/lib/utils";
import { TaperControls } from "./panels";
import { Button, LabeledSlider, Modal, SectionTitle, Segmented, TextInput, Toggle } from "./ui";

const pct = (v: number) => `${Math.round(v * 100)}%`;
const mb = (n: number) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(0.1, n / 1e6).toFixed(1)} MB`);
const time = (t: number) => (t ? new Date(t).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" }) : "—");

function AccountSection({ onSignIn }: { onSignIn: () => void }) {
  const { user, profile } = useAccount();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const touched = useRef(false);
  // Follow the saved name until the artist starts typing her own.
  useEffect(() => {
    if (!touched.current) setName(profile?.displayName ?? "");
  }, [profile?.displayName]);

  if (!user) {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl bg-track p-3">
        <p className="text-sm text-muted-foreground">
          Inicia sesión con tu correo para sincronizar tus obras entre dispositivos.
        </p>
        <Button variant="primary" onClick={onSignIn}>
          Iniciar sesión
        </Button>
      </div>
    );
  }
  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3 rounded-2xl bg-track p-3">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        <button
          type="button"
          aria-label="Cambiar foto de perfil"
          title="Cambiar foto de perfil"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          className="relative size-16 overflow-hidden rounded-full bg-accent focus-visible:outline-2 focus-visible:outline-ring"
        >
          {profile?.avatarUrl ? (
            <img src={profile.avatarUrl} alt="Foto de perfil" className="size-full object-cover" />
          ) : (
            <UserRound className="mx-auto size-7 text-muted-foreground" />
          )}
          <span className="absolute inset-x-0 bottom-0 flex h-5 items-center justify-center bg-black/55 text-white">
            <Camera className="size-3" />
          </span>
        </button>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{profile?.displayName || "Artista"}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Archivo de foto de perfil"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void run(() => saveAvatar(f), "Foto de perfil actualizada");
        }}
      />
      <form
        className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => saveDisplayName(name), "Nombre guardado");
        }}
      >
        <label className="block space-y-1.5 text-xs text-muted-foreground">
          Nombre visible
          <TextInput
            value={name}
            onChange={(e) => {
              touched.current = true;
              setName(e.target.value);
            }}
            maxLength={60}
            placeholder="Tu nombre de artista"
          />
        </label>
        <Button type="submit" disabled={busy || name.trim() === (profile?.displayName ?? "")}>
          {busy ? <LoaderCircle className="size-4 animate-spin" /> : "Guardar"}
        </Button>
      </form>
      <Button variant="ghost" onClick={() => void signOut()} className="w-full">
        <LogOut className="size-4" /> Cerrar sesión
      </Button>
    </div>
  );
}

function StorageSection({ onLibraryCleared }: { onLibraryCleared: () => void }) {
  const [est, setEst] = useState<{ usage: number; quota: number } | null>(null);
  const [count, setCount] = useState(0);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [confirm, setConfirm] = useState(false);
  const { user } = useAccount();
  const refresh = () => {
    void storageEstimate().then(setEst);
    void listProjects().then((p) => setCount(p.length));
    void navigator.storage?.persisted?.().then(setPersisted);
  };
  useEffect(refresh, []);
  return (
    <div className="space-y-3">
      <div>
        <div className="flex items-baseline justify-between text-sm">
          <span>
            {count} {count === 1 ? "obra" : "obras"} en este dispositivo
          </span>
          <span className="text-xs text-muted-foreground">{est ? `${mb(est.usage)} de ${mb(est.quota)}` : "—"}</span>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-track" aria-hidden>
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${est && est.quota ? Math.min(100, Math.max(1, (est.usage / est.quota) * 100)) : 0}%` }}
          />
        </div>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <p className="text-xs text-muted-foreground">
          {persisted
            ? "Almacenamiento protegido: el sistema no borrará tus obras para liberar espacio."
            : "Protege el almacenamiento para que el sistema no borre tus obras si falta espacio."}
        </p>
        {!persisted && (
          <Button
            onClick={() =>
              void navigator.storage?.persist?.().then((ok) => {
                setPersisted(ok);
                toast(ok ? "Almacenamiento protegido" : "El sistema no lo permitió por ahora");
              })
            }
          >
            Proteger
          </Button>
        )}
      </div>
      {confirm ? (
        <div className="rounded-2xl border border-destructive/50 p-3">
          <p className="text-sm">
            Se eliminarán todas las obras de este dispositivo
            {user ? " y también de tu cuenta en la nube" : ""}. Esta acción no se puede deshacer.
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                const all = await listProjects();
                const prev = (await kvGet<string[]>("deleted")) ?? [];
                const synced = all.filter((p) => p.syncedAt > 0).map((p) => p.id);
                await kvSet("deleted", [...new Set([...prev, ...synced])]);
                await clearAll();
                setConfirm(false);
                refresh();
                onLibraryCleared();
                void syncNow();
                toast("Obras eliminadas");
              }}
            >
              Eliminar todo
            </Button>
          </div>
        </div>
      ) : (
        <Button onClick={() => setConfirm(true)} disabled={count === 0}>
          Eliminar todas las obras…
        </Button>
      )}
    </div>
  );
}

export function SettingsDialog({
  inStudio,
  onClose,
  onSignIn,
  onReplayTour,
  onLibraryCleared,
  onRedeem,
}: {
  inStudio: boolean;
  onClose: () => void;
  onSignIn: () => void;
  onReplayTour: () => void;
  onLibraryCleared: () => void;
  onRedeem: () => void;
}) {
  const standalone = isStandaloneOffline();
  const s = useSettings();
  const sync = useSyncInfo();
  const { user } = useAccount();
  const lastSaved = useLastSavedAt();
  const [code, setCode] = useState("");
  const [invalidCode, setInvalidCode] = useState(false);
  const [hasCustomWallpaper, setHasCustomWallpaper] = useState(false);
  const [wallpaperBusy, setWallpaperBusy] = useState(false);
  const wallpaperInput = useRef<HTMLInputElement>(null);
  const ink = s.theme === "dark" ? "#ececec" : "#262626";

  useEffect(() => {
    void kvGet<Blob>("wallpaper").then((blob) => setHasCustomWallpaper(Boolean(blob)));
  }, []);

  const syncText: Record<typeof sync.state, string> = {
    "signed-out": "Inicia sesión para activar la sincronización.",
    offline: "Sin conexión. Tus cambios se subirán al volver a estar en línea.",
    idle: sync.pending ? `${sync.pending} en cola` : `Todo sincronizado · ${time(sync.lastSync)}`,
    syncing: "Sincronizando…",
    error: "Hubo un problema al sincronizar. Se reintentará automáticamente.",
    paused: "Sincronización en pausa.",
  };

  const saveWallpaper = async (file: File) => {
    if (file.size > 20 * 1024 * 1024) {
      toast.error("Elige una imagen de menos de 20 MB");
      return;
    }
    setWallpaperBusy(true);
    try {
      const image = await decodeImage(file);
      if ("close" in image && typeof image.close === "function") image.close();
      await kvSet("wallpaper", file);
      setHasCustomWallpaper(true);
      updateSettings({ wallpaperSource: "custom", wallpaperRevision: s.wallpaperRevision + 1 });
      toast.success("Fondo de pantalla actualizado");
    } catch {
      toast.error("No se pudo leer esa imagen");
    } finally {
      setWallpaperBusy(false);
    }
  };

  return (
    <Modal title="Ajustes" onClose={onClose} wide>
      <SectionTitle>Cuenta y perfil</SectionTitle>
      {standalone ? (
        <p className="rounded-2xl bg-track p-3 text-sm text-muted-foreground">
          Estás usando la App Offline. Tus obras se guardan en este navegador; no necesitas cuenta ni conexión.
        </p>
      ) : (
        <AccountSection onSignIn={onSignIn} />
      )}

      <SectionTitle>Lápiz y ratón</SectionTitle>
      <div className="space-y-3">
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">Origen de la presión</p>
          <Segmented
            label="Origen de la presión"
            value={s.pressureMode}
            options={[
              { value: "auto", label: "Automática" },
              { value: "simulated", label: "Simulada por velocidad" },
              { value: "real", label: "Solo del lápiz" },
            ]}
            onChange={(v) => updateSettings({ pressureMode: v })}
          />
          <p className="text-xs text-muted-foreground">
            En automática, Dae-Studio usa la presión real del Apple Pencil y la simula con lápices genéricos, dedo o ratón.
          </p>
        </div>
        <LabeledSlider
          label="Sensibilidad a la presión"
          display={pct(s.pressureSensitivity)}
          value={s.pressureSensitivity}
          min={0}
          max={1}
          step={0.01}
          onChange={(v) => updateSettings({ pressureSensitivity: v })}
        />
        <LabeledSlider
          label="Influencia de la velocidad"
          display={pct(s.velocityInfluence)}
          value={s.velocityInfluence}
          min={0}
          max={1}
          step={0.01}
          onChange={(v) => updateSettings({ velocityInfluence: v })}
        />
        <TaperControls ink={ink} />
      </div>

      <SectionTitle>Gestos táctiles</SectionTitle>
      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">Dibujar con el dedo</p>
        <Segmented
          label="Dibujar con el dedo"
          value={s.fingerDraw}
          options={[
            { value: "auto", label: "Hasta usar un lápiz" },
            { value: "always", label: "Siempre" },
            { value: "never", label: "Nunca" },
          ]}
          onChange={(v) => updateSettings({ fingerDraw: v })}
        />
      </div>
      <Toggle label="Rechazo de palma" hint="Ignora la mano apoyada mientras dibujas con lápiz" checked={s.palmRejection} onChange={(v) => updateSettings({ palmRejection: v })} />
      <Toggle label="Toque con dos dedos para deshacer" checked={s.twoFingerUndo} onChange={(v) => updateSettings({ twoFingerUndo: v })} />
      <Toggle label="Toque con tres dedos para rehacer" checked={s.threeFingerRedo} onChange={(v) => updateSettings({ threeFingerRedo: v })} />
      <Toggle label="Girar el lienzo con dos dedos" checked={s.rotateGesture} onChange={(v) => updateSettings({ rotateGesture: v })} />
      <Toggle label="Mantener pulsado para el cuentagotas" checked={s.longPressEyedropper} onChange={(v) => updateSettings({ longPressEyedropper: v })} />
      <Toggle label="QuickShape" hint="Mantén quieto el final del trazo para crear líneas y formas limpias" checked={s.quickShape} onChange={(v) => updateSettings({ quickShape: v })} />

      <SectionTitle>{standalone ? "Copia automática" : "Copia automática y nube"}</SectionTitle>
      <Toggle
        label="Copia automática silenciosa"
        hint={`Guarda en este dispositivo cada 5 minutos y al salir${lastSaved ? ` · última copia ${time(lastSaved)}` : ""}`}
        checked={s.autoBackup}
        onChange={(v) => updateSettings({ autoBackup: v })}
      />
      {!standalone && (
        <>
          <Toggle
            label="Sincronización en la nube"
            hint={user && !s.cloudSync ? syncText.paused : syncText[sync.state]}
            checked={s.cloudSync}
            onChange={(v) => {
              updateSettings({ cloudSync: v });
              void syncNow();
            }}
          />
          {user && s.cloudSync && (
            <Button onClick={() => void syncNow()} disabled={sync.state === "syncing"} className="mt-1">
              <RefreshCw className={sync.state === "syncing" ? "size-4 animate-spin" : "size-4"} /> Sincronizar ahora
            </Button>
          )}
        </>
      )}

      <SectionTitle>Apariencia</SectionTitle>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">Tema</p>
          <Segmented
            label="Tema"
            value={s.theme}
            options={[
              { value: "dark", label: "Oscuro" },
              { value: "light", label: "Claro" },
            ]}
            onChange={(v) => updateSettings({ theme: v })}
          />
        </div>
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">Mano dominante</p>
          <Segmented
            label="Mano dominante"
            value={s.handed}
            options={[
              { value: "right", label: "Diestro" },
              { value: "left", label: "Zurdo" },
            ]}
            onChange={(v) => updateSettings({ handed: v })}
          />
        </div>
      </div>

      <div className="mt-4 space-y-3 rounded-2xl bg-track p-3">
        <div>
          <p className="text-sm font-medium">Fondo de pantalla</p>
          <p className="text-xs text-muted-foreground">Personaliza la galería sin alterar el color ni la textura del lienzo.</p>
        </div>
        <div
          role="radiogroup"
          aria-label="Imagen de fondo"
          className={cn("grid gap-2", s.miyunzuUnlocked ? "grid-cols-3" : "grid-cols-2")}
        >
          {(
            [
              { id: "none", label: "Sin imagen" },
              ...(s.miyunzuUnlocked ? [{ id: "miyunzu", label: "MiYunzu" } as const] : []),
              { id: "custom", label: "Mi imagen" },
            ] as const
          ).map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={s.wallpaperSource === option.id}
              disabled={option.id === "custom" && !hasCustomWallpaper}
              onClick={() => updateSettings({ wallpaperSource: option.id })}
              className={cn(
                "flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-40",
                s.wallpaperSource === option.id ? "bg-card text-foreground shadow-xs ring-1 ring-primary/60" : "bg-background/45 text-muted-foreground hover:bg-accent",
              )}
            >
              {option.id === "miyunzu" ? (
                <img src={giftAsset.url} alt="" loading="lazy" width={40} height={40} className="size-10 rounded-lg object-cover" />
              ) : option.id === "custom" ? (
                <ImagePlus className="size-5" aria-hidden />
              ) : (
                <span className="size-5 rounded-full border border-current" aria-hidden />
              )}
              <span className="truncate">{option.label}</span>
            </button>
          ))}
        </div>
        <input
          ref={wallpaperInput}
          type="file"
          accept="image/*"
          className="hidden"
          aria-label="Archivo de fondo de pantalla"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void saveWallpaper(file);
          }}
        />
        <Button onClick={() => wallpaperInput.current?.click()} disabled={wallpaperBusy} className="w-full">
          {wallpaperBusy ? <LoaderCircle className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
          {hasCustomWallpaper ? "Cambiar mi imagen…" : "Subir una imagen…"}
        </Button>
        <LabeledSlider
          label="Opacidad de la imagen"
          display={pct(s.wallpaperOpacity)}
          value={s.wallpaperOpacity}
          min={0.04}
          max={0.85}
          step={0.01}
          onChange={(v) => updateSettings({ wallpaperOpacity: v })}
        />
        <p className="text-xs text-muted-foreground">Una opacidad menor atenúa el fondo para dar prioridad a textos y botones.</p>
      </div>

      <SectionTitle>Almacenamiento</SectionTitle>
      {inStudio ? (
        <p className="text-sm text-muted-foreground">Vuelve a la galería para gestionar el almacenamiento.</p>
      ) : (
        <StorageSection onLibraryCleared={onLibraryCleared} />
      )}

      <SectionTitle>Canjear código</SectionTitle>
      <form
        className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (isGiftCode(code)) {
            onClose();
            onRedeem();
          } else setInvalidCode(true);
        }}
      >
        <TextInput
          aria-label="Código"
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setInvalidCode(false);
          }}
          placeholder="Escribe tu código"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          maxLength={40}
          aria-invalid={invalidCode}
        />
        <Button type="submit" variant="primary" disabled={!code.trim()}>
          <Heart className="size-4" /> Canjear
        </Button>
      </form>
      {invalidCode && (
        <p role="alert" className="mt-2 rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
          Ese código no es válido. Inténtalo otra vez.
        </p>
      )}

      {!standalone && (
        <>
          <SectionTitle>App Offline</SectionTitle>
          <div className="space-y-3 rounded-2xl bg-track p-3">
            <p className="text-xs text-muted-foreground">
              Un único archivo con todo el estudio, los pinceles y el regalo MiYunzu. Ábrelo sin conexión; tus obras se guardarán en ese navegador.
            </p>
            <a
              href="/dae-studio.html"
              download="dae-studio.html"
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Download className="size-4" /> Descargar App Offline (.html)
            </a>
          </div>
        </>
      )}

      <SectionTitle>Ayuda</SectionTitle>
      <Button onClick={onReplayTour}>Ver el recorrido de bienvenida</Button>
      <p className="mt-4 text-center text-xs text-muted-foreground">Dae-Studio · estudio de ilustración y pintura digital</p>
    </Modal>
  );
}
