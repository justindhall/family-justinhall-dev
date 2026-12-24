import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";

const MIME: Record<string, string> = {
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".pdf": "application/pdf",
};

function docsDevPlugin(): Plugin {
  const root = resolve(__dirname);
  const media = [process.env.DOCS_MEDIA_DIR, join(root, "_docs-media"), join(root, ".docs-media"), "/tmp/pr5-handoff/media"].filter(
    Boolean,
  ) as string[];
  const indexDir = join(root, ".docs-index");

  function resolveDocs(urlPath: string): string | null {
    const rel = urlPath.replace(/^\/docs\//, "");
    if (!rel || rel.includes("..")) return null;
    if (rel === "documents-meta.json" || rel === "documents-search-index.json" || rel === "documents-by-ref.json") {
      const indexed = join(indexDir, rel);
      return existsSync(indexed) ? indexed : null;
    }
    if (rel.startsWith("transcripts/")) {
      const fromData = join(root, "data", rel);
      if (existsSync(fromData)) return fromData;
    }
    for (const dir of media) {
      const candidate = join(dir, rel);
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    }
    return null;
  }

  return {
    name: "docs-dev-static",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split("?")[0] ?? "";
        if (!url.startsWith("/docs/")) return next();
        const file = resolveDocs(url);
        if (!file) {
          res.statusCode = 404;
          res.end("not found");
          return;
        }
        res.setHeader("Content-Type", MIME[extname(file)] ?? "application/octet-stream");
        createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), docsDevPlugin()],
  base: "./",
  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),
    },
  },
  build: {
    // Sourcemaps embed Leaflet asset names like my-icon@2x.png that trip the
    // privacy email-pattern scan on dist/. Keep production output clean.
    sourcemap: false,
    assetsInlineLimit: 0,
  },
  publicDir: "public",
});
