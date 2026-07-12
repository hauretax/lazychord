/**
 * Sert le `out/` pour tester sur un vrai appareil.
 *
 *   npm run build && npm run serve
 *   adb reverse tcp:4321 tcp:4321
 *
 * Pourquoi pas `python -m http.server` : il n'envoie aucun en-tête de cache, et
 * Chrome décide alors tout seul de garder le HTML — on se retrouve à tester une
 * version périmée sans le savoir. Ici, le HTML et le service worker ne sont
 * jamais mis en cache, tandis que les fichiers de `/_next/static/` le sont pour
 * de bon : leur nom porte un hachage, ils ne changent jamais.
 */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const ROOT = new URL("../out/", import.meta.url).pathname;
const PORT = Number(process.env.PORT ?? 4321);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  // `normalize` neutralise les ../ : on ne sort pas de `out/`.
  const relative = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, "");

  let file = join(ROOT, relative);
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
  } catch {
    file = join(ROOT, "404.html");
  }

  let info;
  try {
    info = await stat(file);
  } catch {
    response.writeHead(404, { "content-type": "text/plain" });
    response.end("404");
    console.log(`404  ${pathname}`);
    return;
  }

  const extension = extname(file);
  const immutable = pathname.startsWith("/_next/static/");

  response.writeHead(200, {
    "content-type": TYPES[extension] ?? "application/octet-stream",
    "content-length": info.size,
    "cache-control": immutable
      ? "public, max-age=31536000, immutable"
      : "no-store",
  });
  createReadStream(file).pipe(response);
  console.log(`200  ${pathname}${immutable ? "  (immuable)" : ""}`);
});

server.listen(PORT, () => {
  console.log(`out/ servi sur http://localhost:${PORT}`);
});
