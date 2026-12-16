import type { Plugin } from "vite";
import { buildOfflineHtml } from "./build";

/** Serves the same fresh standalone document in dev and emits it with the published client. */
export function daeOfflineDownload(): Plugin {
  let cached: Promise<string> | null = null;
  const getDocument = () => {
    cached ??= buildOfflineHtml().catch((error: unknown) => {
      cached = null;
      throw error;
    });
    return cached;
  };

  return {
    name: "dae-offline-download",
    configureServer(server) {
      const invalidate = () => {
        cached = null;
      };
      server.watcher.on("add", invalidate);
      server.watcher.on("change", invalidate);
      server.watcher.on("unlink", invalidate);
      server.middlewares.use("/dae-studio.html", (req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD") return next();
        void getDocument()
          .then((html) => {
            res.statusCode = 200;
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            res.setHeader("Content-Disposition", 'attachment; filename="dae-studio.html"');
            res.setHeader("Cache-Control", "no-store");
            res.setHeader("Content-Length", Buffer.byteLength(html));
            res.end(req.method === "HEAD" ? undefined : html);
          })
          .catch(next);
      });
    },
    async generateBundle() {
      if (this.environment.name !== "client") return;
      this.emitFile({ type: "asset", fileName: "dae-studio.html", source: await getDocument() });
    },
  };
}
