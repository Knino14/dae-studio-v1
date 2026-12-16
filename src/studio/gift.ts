// The MiYunzu gift is an ordinary local-first project, so layers, export and cloud sync keep working.
import giftAsset from "@/assets/ilustracion-pareja.webp.asset.json";
import { listProjects, putProject } from "./db";
import { canvasToBlob, createProject, decodeImage } from "./persistence";
import { makeCanvas, ctx2d, uid, type LayerMeta, type ProjectMeta } from "./types";

export const GIFT_PROJECT_NAME = "Para MiYunzu";
export const GIFT_MESSAGE =
  "Lo hice con cariño para ti, no es perfecta ni creo que pueda sustituir tus aplicaciones pero espero que te sirva y, te guste mucho, te amo, mi pequeña artista ^^";

export function isGiftCode(value: string): boolean {
  return value.trim().toLocaleLowerCase("es") === "miyunzu";
}

/** Reuses the gift by name; otherwise stores the complete illustration at its native pixel size. */
export async function ensureGiftProject(): Promise<ProjectMeta> {
  const existing = (await listProjects()).find((p) => p.name === GIFT_PROJECT_NAME);
  if (existing) return existing;

  const response = await fetch(giftAsset.url);
  if (!response.ok) throw new Error("No se pudo cargar la ilustración. Comprueba tu conexión e inténtalo de nuevo.");
  const image = await decodeImage(await response.blob());
  try {
    const width = image.width;
    const height = image.height;
    const meta = await createProject({
      name: GIFT_PROJECT_NAME,
      width,
      height,
      dpi: 300,
      background: "#ffffff",
      paper: "none",
    });
    const base = meta.layers[0];
    if (!base) throw new Error("No se pudo preparar la capa de referencia");

    const canvas = makeCanvas(width, height);
    ctx2d(canvas).drawImage(image, 0, 0, width, height);
    const illustration = await canvasToBlob(canvas);
    const scale = Math.min(1, 480 / Math.max(width, height));
    const thumbCanvas = makeCanvas(width * scale, height * scale);
    ctx2d(thumbCanvas).drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
    const thumb = await canvasToBlob(thumbCanvas, "image/jpeg", 0.86);

    const drawingLayer: LayerMeta = {
      id: uid(),
      name: "Capa para dibujar",
      visible: true,
      opacity: 1,
      blend: "normal",
      alphaLock: false,
      clip: false,
    };
    const gift: ProjectMeta = {
      ...meta,
      layers: [{ ...base, name: "Ilustración de referencia" }, drawingLayer],
      activeLayerId: drawingLayer.id,
      updatedAt: Date.now(),
      thumb,
    };
    await putProject(gift, new Map([[base.id, illustration]]));
    canvas.width = 0;
    thumbCanvas.width = 0;
    return gift;
  } finally {
    if ("close" in image && typeof image.close === "function") image.close();
  }
}
