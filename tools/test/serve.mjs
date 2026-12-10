/**
 * Server locale del diorama (refactor/v2-moduli, passo 2): moduli ES e file di dati non si caricano da file://, quindi il
 * diorama si apre da qui. Solo Node, nessuna dipendenza da scaricare. Serve la radice del progetto, senza cache.
 *
 * Uso (da tools/test):
 *   npm run serve                         → http://localhost:3000/
 *   npm run serve -- --porta 8080
 *   npm run serve -- --base /gravina-3d/  → http://localhost:3000/gravina-3d/ (lo stesso percorso di GitHub Pages)
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const port = Number(arg('--porta', 3000));
const base = `/${arg('--base', '/').replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');

const TIPI = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm', '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
};

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let rel = decodeURIComponent(url.pathname);
  if (!rel.startsWith(base)) { res.writeHead(302, { Location: base }); return res.end(); }
  rel = rel.slice(base.length);
  let file = path.resolve(ROOT, rel || 'index.html');
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  // come GitHub Pages: niente file nascosti (.git, .venv…)
  if (path.relative(ROOT, file).split(path.sep).some((p) => p.startsWith('.')) || !fs.existsSync(file)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('404: non trovato');
  }
  res.writeHead(200, { 'Content-Type': TIPI[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(port, () => console.log(`Gravina 3D: http://localhost:${port}${base}   (Ctrl+C per fermare)`));
