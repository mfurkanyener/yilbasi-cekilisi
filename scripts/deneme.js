// İki telefonu ve yönetici ekranını yan yana gösteren yerel deneme. Uydurma, bitmiş bir çekiliş kurar; gerçek siteye bağlanmaz.
// Kullanım: npm run deneme   (sayfa her yenilendiğinde baştan başlar)
import http from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import * as c from '../src/core.js';
import { createHandler } from '../lib/handler.js';
import { memoryStore } from '../lib/store.js';
import { matchVideos } from '../lib/videos.js';

const port = 4188;
const pub = join(import.meta.dirname, '../public');
const videos = join(import.meta.dirname, '../videolar');
const names = ['Deniz Kaya', 'Ece Kaya', 'Mert Aydın', 'Can Demir', 'Ayşe Nur Çelik'];
const api = createHandler({ store: memoryStore(), setupCode: 'deneme' });
const files = new Map(); // video adresi -> bilgisayardaki dosya
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.mp4': 'video/mp4' };

async function room() {
  const { id, config, token } = c.newRoom({ names, couples: [[0, 1]] });
  const send = async (body) => { const r = await api.POST(new Request('http://x/', { method: 'POST', body: JSON.stringify(body) })); if (!r.ok) throw new Error((await r.json()).error); };
  const state = async () => (await (await api.GET(new Request(`http://x/?id=${id}`))).json()).fields;
  await send({ create: { id, config, info: c.makeInfo(id, token, { drawAt: Date.now() - 1000, budget: 'X', giftDate: 'X', rev: 0 }), code: 'deneme' } });
  const people = names.map((_, i) => ({ i, sk: c.randomSecret(), seed: c.randomSecret(), invite: c.inviteToken(token, i) }));
  for (const p of people) await send({ id, field: 'key:' + p.i, value: c.makeKey(id, p.i, p.invite, p.sk) });
  for (const p of people) await send({ id, ...c.makeShuffle(id, await state(), p.i, p.sk, p.seed) });
  const s = await state();
  for (const p of people) await send({ id, field: 'share:' + p.i, value: c.makeShare(id, s, p.i, p.sk) });
  if (existsSync(join(videos, 'liste.json'))) for (const v of matchVideos(config, JSON.parse(readFileSync(join(videos, 'liste.json'), 'utf8')))) files.set(c.videoPath(people[v.i].invite), join(videos, v.file));
  const admin = { name: 'Yönetici (sen)', slot: '', data: 0, url: `/index.html#${id}-y-${token}` };
  return [...people.slice(0, 2).map((p) => ({ name: names[p.i] + ' telefonu', slot: `cekilis:${id}:${p.i}`, data: { sk: p.sk, seed: p.seed }, url: `/index.html#${id}-${p.i}-${p.invite}` })), admin];
}

const page = (phones) => `<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Deneme</title>
<style>body{margin:0;padding:16px;background:#e9edf1;color:#1a2433;font:16px/1.4 system-ui;text-align:center}main{display:flex;gap:20px;justify-content:center}section{flex:0 1 390px;min-width:0}h2{font-size:18px;margin:0 0 8px}iframe{width:100%;height:calc(100vh - 110px);min-height:480px;border:8px solid #1a2433;border-radius:28px;box-sizing:border-box}p{margin:0 0 12px}</style>
<p>Uydurma çekiliş, gerçek sonuçlar değil. Baştan başlamak için sayfayı yenile.</p>
<main>${phones.map((p) => `<section><h2>${p.name}</h2><iframe title="${p.name}" allow="autoplay; fullscreen"></iframe></section>`).join('')}</main>
<script>const p=${JSON.stringify(phones)};Object.keys(localStorage).filter(k=>k.startsWith('cekilis:')).forEach(k=>localStorage.removeItem(k));
document.querySelectorAll('iframe').forEach((f,i)=>{if(p[i].slot)localStorage.setItem(p[i].slot,JSON.stringify(p[i].data));f.src=p[i].url});</script></html>`;

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${port}`);
    if (url.pathname === '/') { res.writeHead(200, { 'content-type': types['.html'], 'cache-control': 'no-store' }); return res.end(page(await room())); }
    if (url.pathname === '/api/room') {
      const chunks = [];
      for await (const x of req) chunks.push(x);
      const r = await api[req.method === 'POST' ? 'POST' : 'GET'](new Request(url, { method: req.method, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined }));
      res.writeHead(r.status, Object.fromEntries(r.headers));
      return res.end(await r.text());
    }
    const file = files.get(url.pathname) ?? join(pub, normalize(url.pathname));
    const { size } = statSync(file);
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? ''); // videoda ileri sarmak için
    const start = range ? Number(range[1]) : 0, end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    res.writeHead(range ? 206 : 200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store', 'accept-ranges': 'bytes', 'content-length': end - start + 1, ...(range && { 'content-range': `bytes ${start}-${end}/${size}` }) });
    if (req.method === 'HEAD') return res.end();
    createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
  } catch (e) {
    if (!res.headersSent) res.writeHead(e.code === 'ENOENT' ? 404 : 500);
    res.end();
  }
}).listen(port, '127.0.0.1', () => console.log(`Aç: http://localhost:${port}`));
