// Export and import: PNG, JPG, WEBP, PSD (layers preserved) and .daestudio packages.
import type { StudioEngine } from "./engine";
import { buildPackage, canvasToBlob, decodeImage, importPackage, saveEngine } from "./persistence";
import { putProject } from "./db";
import { ctx2d, makeCanvas, uid, type BlendMode, type LayerMeta, type ProjectMeta } from "./types";

export type ExportFormat = "png" | "jpg" | "webp" | "psd" | "daestudio";

export const FORMAT_INFO: Record<ExportFormat, { label: string; hint: string; ext: string }> = {
  png: { label: "PNG", hint: "Sin pérdida, admite transparencia", ext: "png" },
  jpg: { label: "JPG", hint: "Ligero, ideal para compartir", ext: "jpg" },
  webp: { label: "WEBP", hint: "Muy ligero, admite transparencia", ext: "webp" },
  psd: { label: "PSD", hint: "Conserva las capas (Procreate, Photoshop, ibisPaint)", ext: "psd" },
  daestudio: { label: ".daestudio", hint: "Proyecto completo de Dae-Studio", ext: "daestudio" },
};

const PSD_BLEND: Record<BlendMode, string> = {
  normal: "normal",
  multiply: "multiply",
  screen: "screen",
  overlay: "overlay",
  add: "linear dodge",
  "soft-light": "soft light",
  darken: "darken",
  difference: "difference",
};

export function safeName(name: string): string {
  return name.trim().replace(/[\\/:*?"<>|]+/g, "-").slice(0, 80) || "obra";
}

export async function exportArtwork(
  engine: StudioEngine,
  format: ExportFormat,
  opts: { transparent: boolean; paper: boolean; quality: number },
): Promise<{ blob: Blob; filename: string }> {
  const filename = `${safeName(engine.name)}.${FORMAT_INFO[format].ext}`;
  if (format === "daestudio") {
    engine.commitPending();
    engine.dirty = true;
    await saveEngine(engine);
    const blob = await buildPackage(engine.id);
    if (!blob) throw new Error("No se pudo empaquetar el proyecto");
    return { blob, filename };
  }
  if (format === "psd") {
    const { writePsd } = await import("ag-psd");
    engine.commitPending();
    const bg = makeCanvas(engine.width, engine.height);
    const b = ctx2d(bg);
    b.fillStyle = engine.background;
    b.fillRect(0, 0, engine.width, engine.height);
    const flat = engine.flatten({ background: true, paper: false });
    const psd = {
      width: engine.width,
      height: engine.height,
      canvas: flat,
      children: [
        { name: "Fondo", canvas: bg },
        ...engine.layers.map((l) => ({
          name: l.name,
          canvas: l.canvas,
          opacity: l.opacity,
          hidden: !l.visible,
          clipping: l.clip,
          transparencyProtected: l.alphaLock,
          blendMode: PSD_BLEND[l.blend],
        })),
      ],
    };
    const buffer = writePsd(psd as Parameters<typeof writePsd>[0], { generateThumbnail: true });
    bg.width = 0;
    flat.width = 0;
    return { blob: new Blob([buffer], { type: "image/vnd.adobe.photoshop" }), filename };
  }
  const transparent = opts.transparent && format !== "jpg";
  const flat = engine.flatten({ background: !transparent, paper: opts.paper });
  const mime = format === "png" ? "image/png" : format === "jpg" ? "image/jpeg" : "image/webp";
  const blob = await canvasToBlob(flat, mime, format === "png" ? undefined : opts.quality);
  flat.width = 0;
  if (format === "webp" && blob.type !== "image/webp") {
    throw new Error("Este navegador no puede exportar WEBP");
  }
  return { blob, filename };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Call synchronously from a click: iPad gets the share sheet ("Guardar en Archivos"), desktop a download. */
export async function deliverFile(blob: Blob, filename: string) {
  const file = new File([blob], filename, { type: blob.type || "application/octet-stream" });
  const touch = matchMedia("(pointer: coarse)").matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return;
    } catch (e) {
      if ((e as DOMException).name === "AbortError") return;
    }
  }
  downloadBlob(blob, filename);
}

const MAX_SIDE = 8192;

async function projectFromLayers(
  name: string,
  width: number,
  height: number,
  layers: { meta: Omit<LayerMeta, "id">; canvas: HTMLCanvasElement }[],
): Promise<ProjectMeta> {
  const now = Date.now();
  const metas: LayerMeta[] = [];
  const blobs = new Map<string, Blob>();
  for (const l of layers) {
    const id = uid();
    metas.push({ id, ...l.meta });
    blobs.set(id, await canvasToBlob(l.canvas));
  }
  const thumbScale = Math.min(1, 480 / Math.max(width, height));
  const t = makeCanvas(width * thumbScale, height * thumbScale);
  const tc = ctx2d(t);
  tc.fillStyle = "#ffffff";
  tc.fillRect(0, 0, t.width, t.height);
  for (const l of layers) if (l.meta.visible) tc.drawImage(l.canvas, 0, 0, t.width, t.height);
  const meta: ProjectMeta = {
    id: uid(),
    name,
    width,
    height,
    dpi: 300,
    background: "#ffffff",
    paper: "none",
    layers: metas,
    activeLayerId: metas[metas.length - 1]!.id,
    createdAt: now,
    updatedAt: now,
    syncedAt: 0,
    thumb: await canvasToBlob(t, "image/jpeg", 0.82),
  };
  await putProject(meta, blobs);
  return meta;
}

const baseLayer = (name: string): Omit<LayerMeta, "id"> => ({
  name,
  visible: true,
  opacity: 1,
  blend: "normal",
  alphaLock: false,
  clip: false,
});

/** Imports a .daestudio project, a PSD (layers kept) or a flat image as a new artwork. */
export async function importFile(file: File): Promise<ProjectMeta> {
  const lower = file.name.toLowerCase();
  const title = file.name.replace(/\.[^.]+$/, "") || "Obra importada";
  if (lower.endsWith(".daestudio")) {
    return importPackage(new Uint8Array(await file.arrayBuffer()), { keepId: false });
  }
  if (lower.endsWith(".psd")) {
    const { readPsd } = await import("ag-psd");
    const psd = readPsd(await file.arrayBuffer());
    if (psd.width > MAX_SIDE || psd.height > MAX_SIDE) throw new Error("El PSD es demasiado grande para este dispositivo");
    const reverse = Object.fromEntries(Object.entries(PSD_BLEND).map(([k, v]) => [v, k])) as Record<string, BlendMode>;
    const out: { meta: Omit<LayerMeta, "id">; canvas: HTMLCanvasElement }[] = [];
    type PsdLayer = NonNullable<typeof psd.children>[number];
    const walk = (nodes: PsdLayer[] | undefined) => {
      for (const n of nodes ?? []) {
        if (n.children) {
          walk(n.children);
          continue;
        }
        const c = makeCanvas(psd.width, psd.height);
        if (n.canvas) ctx2d(c).drawImage(n.canvas, n.left ?? 0, n.top ?? 0);
        out.push({
          canvas: c,
          meta: {
            name: n.name || "Capa",
            visible: !n.hidden,
            opacity: n.opacity ?? 1,
            blend: reverse[n.blendMode ?? "normal"] ?? "normal",
            alphaLock: !!n.transparencyProtected,
            clip: !!n.clipping,
          },
        });
      }
    };
    walk(psd.children);
    if (!out.length) {
      const c = makeCanvas(psd.width, psd.height);
      if (psd.canvas) ctx2d(c).drawImage(psd.canvas, 0, 0);
      out.push({ canvas: c, meta: baseLayer("Capa 1") });
    }
    return projectFromLayers(title, psd.width, psd.height, out);
  }
  if (!file.type.startsWith("image/")) throw new Error("Formato no compatible");
  const img = await decodeImage(file);
  const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const c = makeCanvas(img.width * k, img.height * k);
  ctx2d(c).drawImage(img, 0, 0, c.width, c.height);
  return projectFromLayers(title, c.width, c.height, [{ canvas: c, meta: baseLayer("Imagen") }]);
}
