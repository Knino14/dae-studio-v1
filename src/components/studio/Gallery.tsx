import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, FolderInput, Heart, MoreHorizontal, PencilLine, Plus, Settings as SettingsIcon, Sparkles, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { useAccount } from "@/studio/account";
import { listProjects, patchProject } from "@/studio/db";
import { importFile } from "@/studio/exporters";
import { isStandaloneOffline } from "@/studio/offline";
import { createProject, deleteProject, duplicateProject, type NewProjectOptions } from "@/studio/persistence";
import { ensureShowcaseProject } from "@/studio/showcase";
import { onLibraryChange, queueSync } from "@/studio/sync";
import type { ProjectMeta } from "@/studio/types";
import { NewCanvasDialog } from "./NewCanvasDialog";
import { Button, IconButton, Modal, TextInput } from "./ui";

function ago(t: number): string {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "ahora mismo";
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  if (d < 30) return `hace ${d} ${d === 1 ? "día" : "días"}`;
  return new Date(t).toLocaleDateString("es");
}

function Card({
  p,
  onOpen,
  onMenu,
}: {
  p: ProjectMeta;
  onOpen: () => void;
  onMenu: () => void;
}) {
  const url = useMemo(() => (p.thumb ? URL.createObjectURL(p.thumb) : null), [p.thumb]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);
  return (
    <li className="group relative">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Abrir ${p.name}`}
        className="block w-full overflow-hidden rounded-2xl border border-border bg-card text-left shadow-xs transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className="flex aspect-[4/3] items-center justify-center bg-workspace p-3">
          {url ? (
            <img src={url} alt="" draggable={false} className="max-h-full max-w-full rounded-sm shadow-md" />
          ) : (
            <span
              className="rounded-sm shadow-md"
              style={{
                backgroundColor: p.background,
                aspectRatio: `${p.width} / ${p.height}`,
                height: p.height >= p.width ? "100%" : undefined,
                width: p.width > p.height ? "100%" : undefined,
              }}
            />
          )}
        </span>
        <span className="block px-3 py-2.5 pr-11">
          <span className="block truncate text-sm font-medium">{p.name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {p.width} × {p.height} px · {ago(p.updatedAt)}
          </span>
        </span>
      </button>
      <IconButton label={`Opciones de ${p.name}`} onClick={onMenu} className="absolute right-1.5 bottom-2 size-9">
        <MoreHorizontal className="size-4" />
      </IconButton>
    </li>
  );
}

export function Gallery({
  refreshKey,
  onOpen,
  onOpenSettings,
  onSignIn,
  onOpenGift,
}: {
  refreshKey: number;
  onOpen: (id: string) => void;
  onOpenSettings: () => void;
  onSignIn: () => void;
  onOpenGift: () => void;
}) {
  const [projects, setProjects] = useState<ProjectMeta[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [menu, setMenu] = useState<ProjectMeta | null>(null);
  const [mode, setMode] = useState<"menu" | "rename" | "delete">("menu");
  const [newName, setNewName] = useState("");
  const [importing, setImporting] = useState(false);
  const [showcaseBusy, setShowcaseBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const standalone = isStandaloneOffline();
  const { user, profile } = useAccount();

  const reload = () => void listProjects().then(setProjects).catch(() => setProjects([]));
  useEffect(() => {
    reload();
    return onLibraryChange(reload);
  }, [refreshKey]);

  const create = async (o: NewProjectOptions) => {
    const meta = await createProject(o);
    setCreating(false);
    onOpen(meta.id);
  };
  const openShowcase = async () => {
    if (showcaseBusy) return;
    setShowcaseBusy(true);
    try {
      const meta = await ensureShowcaseProject();
      toast.success("Obra de prueba lista");
      onOpen(meta.id);
      queueSync(800);
    } catch {
      toast.error("No se pudo crear la obra de prueba");
    } finally {
      setShowcaseBusy(false);
    }
  };
  const closeMenu = () => {
    setMenu(null);
    setMode("menu");
  };

  return (
    <div className="scroll-y relative size-full bg-transparent">
      <div
        className="mx-auto max-w-6xl px-4 pb-10 sm:px-6"
        style={{
          paddingTop: "calc(env(safe-area-inset-top) + 1.25rem)",
          paddingBottom: "calc(env(safe-area-inset-bottom) + 2.5rem)",
        }}
      >
        <header className="glass grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl px-3">
          <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <img
              src="/icons/icon-192.png"
              alt="Emblema de Dae-Studio"
              width={52}
              height={52}
              draggable={false}
              className="size-13 rounded-2xl shadow-md ring-1 ring-black/20"
            />
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold tracking-tight">Dae-Studio</h1>
              <p className="truncate text-xs text-muted-foreground">
                {profile?.displayName ? `Hola, ${profile.displayName}` : "Tu estudio de ilustración y pintura"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {!standalone && (
              <button
                type="button"
                onClick={user ? onOpenSettings : onSignIn}
                aria-label={user ? "Cuenta y perfil" : "Iniciar sesión"}
                title={user ? (user.email ?? "Cuenta") : "Iniciar sesión"}
                className="flex h-10 items-center gap-2 rounded-xl px-2 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="flex size-7 items-center justify-center overflow-hidden rounded-full bg-accent">
                  {profile?.avatarUrl ? (
                    <img src={profile.avatarUrl} alt="" className="size-full object-cover" />
                  ) : (
                    <UserRound className="size-4 text-muted-foreground" />
                  )}
                </span>
                {!user && <span className="hidden sm:inline">Iniciar sesión</span>}
              </button>
            )}
            <IconButton label="Importar obra o imagen" onClick={() => fileRef.current?.click()} disabled={importing}>
              <FolderInput className="size-[18px]" />
            </IconButton>
            <IconButton label="Un detalle especial" onClick={onOpenGift}>
              <Heart className="size-[18px]" />
            </IconButton>
            <IconButton label="Ajustes" onClick={onOpenSettings}>
              <SettingsIcon className="size-[18px]" />
            </IconButton>
            <Button
              variant="secondary"
              onClick={() => void openShowcase()}
              disabled={showcaseBusy}
              aria-label="Crear obra de prueba"
              title="Crear obra de prueba"
              className="ml-1 px-3"
            >
              <Sparkles className="size-4" /> <span className="hidden lg:inline">Obra de prueba</span>
            </Button>
            <Button variant="primary" onClick={() => setCreating(true)} className="ml-1">
              <Plus className="size-4" /> <span>Nueva obra</span>
            </Button>
          </div>
        </header>

        <input
          ref={fileRef}
          type="file"
          accept=".daestudio,.psd,image/png,image/jpeg,image/webp"
          className="hidden"
          aria-label="Archivo para importar"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setImporting(true);
            try {
              await importFile(f);
              toast.success("Obra importada");
              reload();
              queueSync();
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "No se pudo importar el archivo");
            } finally {
              setImporting(false);
            }
          }}
        />

        {projects === null ? null : projects.length === 0 ? (
          <div className="glass mx-auto mt-16 flex max-w-sm flex-col items-center rounded-3xl p-6 text-center">
            <img
              src="/icons/icon-512.png"
              alt=""
              width={144}
              height={144}
              draggable={false}
              className="size-36 rounded-[2rem] shadow-xl ring-1 ring-black/20"
            />
            <h2 className="mt-6 text-lg font-semibold">Tu galería está lista</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Crea tu primera obra o importa un proyecto, un PSD o una imagen para empezar a pintar.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button variant="primary" onClick={() => setCreating(true)}>
                <Plus className="size-4" /> Crear mi primera obra
              </Button>
              <Button onClick={() => void openShowcase()} disabled={showcaseBusy}>
                <Sparkles className="size-4" /> {showcaseBusy ? "Pintando demostración…" : "Ver obra de prueba"}
              </Button>
            </div>
          </div>
        ) : (
          <ul className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {projects.map((p) => (
              <Card
                key={p.id}
                p={p}
                onOpen={() => onOpen(p.id)}
                onMenu={() => {
                  setMenu(p);
                  setNewName(p.name);
                }}
              />
            ))}
          </ul>
        )}
      </div>

      {creating && <NewCanvasDialog onCreate={(o) => void create(o)} onClose={() => setCreating(false)} />}

      {menu && (
        <Modal title={mode === "delete" ? "Eliminar obra" : mode === "rename" ? "Cambiar nombre" : menu.name} onClose={closeMenu}>
          {mode === "menu" && (
            <div className="space-y-1.5">
              <Button className="w-full justify-start" onClick={() => setMode("rename")}>
                <PencilLine className="size-4" /> Cambiar nombre
              </Button>
              <Button
                className="w-full justify-start"
                onClick={async () => {
                  await duplicateProject(menu.id);
                  closeMenu();
                  reload();
                  queueSync();
                }}
              >
                <Copy className="size-4" /> Duplicar
              </Button>
              <Button className="w-full justify-start" onClick={() => setMode("delete")}>
                <Trash2 className="size-4" /> Eliminar…
              </Button>
            </div>
          )}
          {mode === "rename" && (
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                await patchProject(menu.id, { name: newName.trim() || menu.name, updatedAt: Date.now() });
                closeMenu();
                reload();
                queueSync();
              }}
            >
              <TextInput autoFocus aria-label="Nombre de la obra" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={60} />
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={closeMenu}>
                  Cancelar
                </Button>
                <Button type="submit" variant="primary">
                  Guardar
                </Button>
              </div>
            </form>
          )}
          {mode === "delete" && (
            <div>
              <p className="text-sm">
                «{menu.name}» se eliminará de este dispositivo{menu.syncedAt > 0 ? " y de tu cuenta en la nube" : ""}. No se
                puede deshacer.
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <Button variant="ghost" onClick={closeMenu}>
                  Cancelar
                </Button>
                <Button
                  variant="danger"
                  onClick={async () => {
                    await deleteProject(menu.id);
                    closeMenu();
                    reload();
                    queueSync(500);
                  }}
                >
                  Eliminar
                </Button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
