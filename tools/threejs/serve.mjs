#!/usr/bin/env node
// Tiny static asset server for Three.js viewer & headless capture.
// Serves tools/threejs/, /tmp/itt_threejs_env/{glb,node_modules/three}, and repo assets/blender/{faces,outfits,textures}.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const ENV_ROOT = process.env.ITT_THREEJS_ENV || "/tmp/itt_threejs_env";
const GLB_DIR = process.env.ITT_GLB_DIR || path.join(ENV_ROOT, "glb");
const THREE_DIR = path.join(ENV_ROOT, "node_modules", "three");
const BLENDER_ASSETS = path.join(REPO_ROOT, "assets", "blender");
const EXTERNAL_PACKS = path.join(REPO_ROOT, "assets", "external", "packs");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
};

function resolveSafe(baseDir, relPath) {
  const clean = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, "");
  const full = path.join(baseDir, clean);
  if (!full.startsWith(baseDir)) return null;
  return full;
}

export function createServer() {
  return http.createServer((req, res) => {
    try {
      const urlObj = new URL(req.url, "http://127.0.0.1");
      let pathname = decodeURIComponent(urlObj.pathname);
      if (pathname === "/") pathname = "/index.html";

      let filePath = null;
      if (pathname.startsWith("/glb/")) {
        filePath = resolveSafe(GLB_DIR, pathname.slice("/glb/".length));
      } else if (pathname.startsWith("/vendor/three/")) {
        filePath = resolveSafe(THREE_DIR, pathname.slice("/vendor/three/".length));
      } else if (pathname.startsWith("/repo-assets/")) {
        filePath = resolveSafe(BLENDER_ASSETS, pathname.slice("/repo-assets/".length));
      } else if (pathname.startsWith("/external-packs/")) {
        filePath = resolveSafe(EXTERNAL_PACKS, pathname.slice("/external-packs/".length));
      } else {
        filePath = resolveSafe(__dirname, pathname.slice(1));
      }

      if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end(`Not found: ${pathname}`);
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const mime = MIME[ext] || "application/octet-stream";
      const stat = fs.statSync(filePath);
      res.writeHead(200, {
        "Content-Type": mime,
        "Content-Length": stat.size,
        "Cache-Control": "no-cache",
        "Access-Control-Allow-Origin": "*",
      });
      fs.createReadStream(filePath).pipe(res);
    } catch (err) {
      res.writeHead(500, { "Content-Type": "text/plain" });
      res.end(String(err));
    }
  });
}

export function startServer(port = 0) {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.on("error", reject);
    srv.listen(port, "127.0.0.1", () => {
      const addr = srv.address();
      resolve({ server: srv, port: addr.port, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT || 8787);
  startServer(port).then(({ url }) => {
    console.log(`[serve] In This Town Three.js viewer running at ${url}`);
    console.log(`[serve] GLB dir: ${GLB_DIR}`);
    console.log(`[serve] Three.js vendor: ${THREE_DIR}`);
  }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
