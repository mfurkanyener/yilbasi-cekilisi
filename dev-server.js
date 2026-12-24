// Yerel deneme sunucusu. Veriler bellekte durur, sunucu kapanınca silinir.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

process.env.SETUP_CODE ??= 'yerel';
process.env.OPEN_CREATE ??= '1';
const api = await import('./api/room.js');
const port = Number(process.env.PORT ?? 4173);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.mp4': 'video/mp4' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  if (url.pathname === '/api/room' && ['GET', 'POST'].includes(req.method)) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const r = await api[req.method](new Request(url, { method: req.method, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(await r.text());
  }
  try {
    const path = normalize(url.pathname === '/' ? '/index.html' : url.pathname);
    const body = await readFile(join(import.meta.dirname, 'public', path));
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Bulunamadı');
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
