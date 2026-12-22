// Petit serveur pour essayer l'appli sur le PC : node outils/serveur.mjs, puis http://localhost:4173
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { join, normalize, extname } from 'node:path';
const root = join(import.meta.dirname, '..');
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
http.createServer(async (q, r) => {
  const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); const f = join(root, p.endsWith('\\') || p.endsWith('/') ? p + 'index.html' : p);
  try { const b = await readFile(f); r.writeHead(200, { 'content-type': (T[extname(f)] || 'text/plain') + (/\.(html|js|css)$/.test(f) ? ';charset=utf-8' : ''), 'cache-control': 'no-store' }); r.end(b); }
  catch { r.writeHead(404); r.end(); }
}).listen(4173, '127.0.0.1');
