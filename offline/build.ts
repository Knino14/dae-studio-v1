// Builds the complete browser studio into one HTML file. This runs at dev-server request
// time and during the client build; it is never imported by the application bundle.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { build as viteBuild, type Plugin } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function dataUrl(file: string, mime: string): Promise<string> {
  const bytes = await readFile(path.join(root, file));
  return `data:${mime};base64,${bytes.toString("base64")}`;
}

async function embeddedAssets(): Promise<Plugin> {
  const illustration = (
    await readFile(path.join(root, "offline/ilustracion-pareja.b64"), "utf8")
  ).trim();
  const illustrationUrl = `data:image/webp;base64,${illustration}`;
  const icon192 = await dataUrl("public/icons/icon-192.png", "image/png");
  const icon512 = await dataUrl("public/icons/icon-512.png", "image/png");
  return {
    name: "dae-standalone-assets",
    enforce: "pre",
    load(id) {
      if (id.endsWith("ilustracion-pareja.webp.asset.json")) {
        return JSON.stringify({ url: illustrationUrl });
      }
      return null;
    },
    transform(code, id) {
      if (!id.endsWith("components/studio/Gallery.tsx")) return null;
      return code
        .replaceAll('"/icons/icon-192.png"', JSON.stringify(icon192))
        .replaceAll('"/icons/icon-512.png"', JSON.stringify(icon512));
    },
  };
}

type OutputChunk = { type: string; fileName: string; code?: string; source?: string | Uint8Array };
type BuildResult = { output: OutputChunk[] };

/** Returns a portable HTML document with JavaScript, CSS, icons and the gift image inline. */
export async function buildOfflineHtml(): Promise<string> {
  // Vite 8 reads the process environment while resolving JSX and dependency conditions.
  const previousNodeEnv = process.env["NODE_ENV"];
  process.env["NODE_ENV"] = "production";
  let result: BuildResult | BuildResult[];
  try {
    result = (await viteBuild({
      configFile: false,
      root,
      mode: "production",
      logLevel: "silent",
      publicDir: false,
      plugins: [await embeddedAssets(), react(), tailwindcss()],
      resolve: { alias: { "@": path.join(root, "src") } },
      define: {
        "process.env.NODE_ENV": JSON.stringify("production"),
        "process.env.SUPABASE_URL": JSON.stringify(""),
        "process.env.SUPABASE_PUBLISHABLE_KEY": JSON.stringify(""),
      },
      build: {
        write: false,
        target: "es2022",
        minify: true,
        cssMinify: true,
        assetsInlineLimit: () => true,
        reportCompressedSize: false,
        chunkSizeWarningLimit: 10_000,
        rollupOptions: {
          input: path.join(root, "src/offline.tsx"),
          output: {
            format: "iife",
            inlineDynamicImports: true,
            entryFileNames: "dae-studio.js",
            assetFileNames: "dae-studio.[ext]",
          },
        },
      },
    })) as unknown as BuildResult | BuildResult[];
  } finally {
    if (previousNodeEnv === undefined) delete process.env["NODE_ENV"];
    else process.env["NODE_ENV"] = previousNodeEnv;
  }
  const output = (Array.isArray(result) ? result : [result]).flatMap((item) => item.output);
  const scripts = output.filter((item) => item.type === "chunk" && item.fileName.endsWith(".js"));
  const styles = output.filter((item) => item.type === "asset" && item.fileName.endsWith(".css"));
  if (scripts.length !== 1 || !scripts[0]?.code)
    throw new Error("La versión offline no produjo un único script");
  const javascript = scripts[0].code.replaceAll("</script", "<\\/script");
  const css = styles.map((item) => String(item.source ?? "")).join("\n");
  const favicon = await dataUrl("public/favicon.png", "image/png");

  return `<!doctype html>
<html lang="es" class="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<meta name="theme-color" content="#262626">
<meta name="description" content="Dae-Studio: estudio completo de ilustración y pintura digital, autocontenido y sin conexión.">
<link rel="icon" type="image/png" href="${favicon}">
<title>Dae-Studio — App Offline</title>
<style>${css}</style>
</head>
<body><div id="root"></div><script>${javascript}</script></body>
</html>`;
}
