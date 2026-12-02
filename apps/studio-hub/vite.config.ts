import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import {
  MAX_PROXY_BODY_BYTES,
  readArchitectProxyConfig,
  routeArchitectRequest,
} from "./server/architect-proxy.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

type NodeMiddleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => void;

/** Buffers a Node request body, failing once it exceeds `maxBytes`. */
function readRequestBody(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    req.on("data", (chunk: Buffer | string) => {
      const buf = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk;
      totalBytes += buf.byteLength;
      if (totalBytes > maxBytes) {
        reject(new Error(`Request body exceeds ${maxBytes} bytes.`));
        req.destroy();
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/**
 * Serves `/api/architect/*` from the shared Web-standard handlers in server/architect-proxy.ts,
 * the same code the Vercel functions in api/architect/ run. The key comes from `.env` /
 * `.env.local` (repo root or this app) and stays on the Node server.
 */
function createGenuiArchitectProxyPlugin(env: Record<string, string>): Plugin {
  // Local servers: no per-IP limit.
  const config = readArchitectProxyConfig({ ...process.env, ...env }, { rateLimit: 0 });

  const middleware: NodeMiddleware = (req, res, next) => {
    const rawUrl = req.url ?? "/";
    if (!rawUrl.startsWith("/api/architect/")) {
      next();
      return;
    }
    void (async () => {
      const controller = new AbortController();
      res.on("close", () => controller.abort());
      try {
        const method = req.method ?? "GET";
        const body =
          method === "GET" || method === "HEAD"
            ? undefined
            : (await readRequestBody(req, MAX_PROXY_BODY_BYTES)).toString("utf8");
        const headers = new Headers();
        for (const [name, value] of Object.entries(req.headers)) {
          if (typeof value === "string") headers.set(name, value);
          else if (Array.isArray(value)) headers.set(name, value.join(", "));
        }
        const request = new Request(`http://${req.headers.host ?? "localhost"}${rawUrl}`, {
          method,
          headers,
          ...(body ? { body } : {}),
          signal: controller.signal,
        });
        const response = await routeArchitectRequest(request, config);
        if (!response) {
          next();
          return;
        }
        res.statusCode = response.status;
        response.headers.forEach((value, name) => res.setHeader(name, value));
        if (!response.body) {
          res.end();
          return;
        }
        const reader = response.body.getReader();
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value && !res.writableEnded) res.write(Buffer.from(value));
        }
        if (!res.writableEnded) res.end();
      } catch (err) {
        if (!res.headersSent) {
          res.statusCode = controller.signal.aborted ? 499 : 400;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(
            JSON.stringify({
              code: controller.signal.aborted ? "CLIENT_ABORTED" : "BAD_REQUEST",
              error: err instanceof Error ? err.message : "Request failed.",
            }),
          );
        } else if (!res.writableEnded) {
          res.end();
        }
      }
    })();
  };

  return {
    name: "genui-architect-proxy",
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

/** URL prefix the app sets as `window.EXCALIDRAW_ASSET_PATH` (see src/excalidraw-assets.ts). */
const EXCALIDRAW_ASSET_PREFIX = "/excalidraw-assets/";
const FONT_FILE = /^[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+\.woff2$/;

/**
 * Serves Excalidraw's fonts from this origin instead of its esm.sh fallback.
 * Dev: streams `<pkg>/dist/prod/fonts/**` at `/excalidraw-assets/fonts/**`.
 * Build: copies that folder to `dist/excalidraw-assets/fonts/` (not committed to git).
 */
function selfHostExcalidrawFontsPlugin(): Plugin {
  // The package's `exports` map hides package.json, so resolve its folder through the
  // direct-dependency link pnpm creates in this app's node_modules.
  const fontsDir = path.join(
    fs.realpathSync(path.join(__dirname, "node_modules", "@excalidraw", "excalidraw")),
    "dist",
    "prod",
    "fonts",
  );
  let outDir = "";

  return {
    name: "genui-self-host-excalidraw-fonts",
    configResolved(config) {
      // Vite also calls closeBundle when a dev or Vitest server shuts down; copy on builds only.
      outDir = config.command === "build" ? path.resolve(config.root, config.build.outDir) : "";
    },
    configureServer(server) {
      server.middlewares.use(`${EXCALIDRAW_ASSET_PREFIX}fonts/`, (req, res, next) => {
        const relative = decodeURIComponent((req.url ?? "").split("?")[0] ?? "").replace(/^\/+/, "");
        if (!FONT_FILE.test(relative)) {
          next();
          return;
        }
        const file = path.join(fontsDir, relative);
        if (!file.startsWith(fontsDir + path.sep) || !fs.existsSync(file)) {
          next();
          return;
        }
        res.setHeader("Content-Type", "font/woff2");
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        fs.createReadStream(file).pipe(res);
      });
    },
    closeBundle() {
      if (!outDir || !fs.existsSync(fontsDir)) return;
      fs.cpSync(fontsDir, path.join(outDir, EXCALIDRAW_ASSET_PREFIX, "fonts"), { recursive: true });
    },
  };
}

/** URL prefix for WizFrame hub walkthrough GIF & featured-app screenshots sourced from docs/screenshots/. */
const WIZFRAME_MEDIA_PREFIX = "/images/wizframe/";
const WIZFRAME_MEDIA_FILE = /^[A-Za-z0-9._-]+\.(?:gif|png)$/;

/**
 * Serves repo-root `docs/screenshots/*` at `/images/wizframe/*` so README.md and the
 * WizFrame hub share one single source of truth with zero duplicated binaries in git.
 */
function wizframeMediaPlugin(): Plugin {
  const screenshotsDir = path.resolve(__dirname, "../../docs/screenshots");
  let outDir = "";

  const attachMiddleware = (middlewares: {
    use: (
      route: string,
      fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void,
    ) => void;
  }) => {
    middlewares.use(WIZFRAME_MEDIA_PREFIX, (req, res, next) => {
      const relative = decodeURIComponent((req.url ?? "").split("?")[0] ?? "").replace(/^\/+/, "");
      if (!WIZFRAME_MEDIA_FILE.test(relative)) {
        next();
        return;
      }
      const file = path.join(screenshotsDir, relative);
      if (!file.startsWith(screenshotsDir + path.sep) || !fs.existsSync(file)) {
        next();
        return;
      }
      const ext = path.extname(file).toLowerCase();
      res.setHeader("Content-Type", ext === ".gif" ? "image/gif" : "image/png");
      res.setHeader("Cache-Control", "public, max-age=3600");
      fs.createReadStream(file).pipe(res);
    });
  };

  return {
    name: "wizframe-showcase-media",
    configResolved(config) {
      outDir = config.command === "build" ? path.resolve(config.root, config.build.outDir) : "";
    },
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
    closeBundle() {
      if (!outDir || !fs.existsSync(screenshotsDir)) return;
      fs.cpSync(screenshotsDir, path.join(outDir, "images", "wizframe"), { recursive: true });
    },
  };
}

export default defineConfig(({ mode }) => {
  const rootEnv = loadEnv(mode, path.resolve(__dirname, "../.."), "");
  const localEnv = loadEnv(mode, __dirname, "");
  const mergedEnv = { ...rootEnv, ...localEnv };

  return {
    plugins: [
      react(),
      tailwindcss(),
      createGenuiArchitectProxyPlugin(mergedEnv),
      selfHostExcalidrawFontsPlugin(),
      wizframeMediaPlugin(),
    ],
    publicDir: path.resolve(__dirname, "../../public"),
    resolve: {
      alias: {
        "@genui-studio/templates": path.resolve(
          __dirname,
          "../../packages/templates/src/index.ts",
        ),
      },
    },
    build: {
      target: "esnext",
    },
  };
});
