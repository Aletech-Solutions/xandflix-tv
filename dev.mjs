// Local dev server: serves ./public and proxies /jf/* to Jellyfin (same as nginx in production).
// Usage: node dev.mjs [port]   (JELLYFIN_URL overrides the target)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.argv[2] || 8097);
const TARGET = new URL(process.env.JELLYFIN_URL || 'http://192.168.0.13:8096');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };

http.createServer((req, res) => {
  if (req.url.startsWith('/jf/')) {
    const headers = { ...req.headers, host: TARGET.host };
    const up = http.request({ host: TARGET.hostname, port: TARGET.port || 80, method: req.method, path: req.url.slice(3), headers }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    });
    up.on('error', (e) => { res.writeHead(502); res.end(String(e)); });
    req.pipe(up);
    res.on('close', () => up.destroy());
    return;
  }
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.join(ROOT, path.normalize(p));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(buf);
  });
}).listen(PORT, () => console.log(`Xandflix TV dev on http://localhost:${PORT} -> ${TARGET.href}`));
