// Herkesin videosunu isme göre siteye hazırlar (sonra yayınlamak gerekir).
// Kullanım: node scripts/video.js   (çalıştır, sonra yönetici sayfasının adresini kopyala; panodan kendisi alır)
// ya da:    node scripts/video.js "<yönetici linki>"
// Hangi videonun kime ait olduğu videolar/liste.json dosyasında yazar. Sıra numarası elle girilmez:
// isimler çekilişin kendisinden okunur ve her şey tutmadan hiçbir dosyaya dokunulmaz.
// Hazır H.264 MP4 (moov başta) olduğu gibi kopyalanır, diğerleri avconvert ile 720p H.264 MP4'e çevrilir.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { adminKey, checkConfig, inviteRev, inviteToken, publicKey, videoPath } from '../src/core.js';
import { matchVideos } from '../lib/videos.js';

const stop = (m) => { console.error('DURDU, hiçbir şey değişmedi: ' + m); process.exit(1); };
let [admin, listFile = join(import.meta.dirname, '../videolar/liste.json')] = process.argv.slice(2);
if (!admin) {
  console.log('Yönetici sayfasının adresini kopyalaman bekleniyor (en çok 100 saniye)...');
  for (let t = 0; t < 100 && !admin; t++) {
    const clip = execFileSync('pbpaste', { encoding: 'utf8' });
    admin = /https:\/\/[^\s/#]+\/?#[0-9a-f]{24}-y-[0-9a-f]{32}(?![0-9a-f])/.exec(clip)?.[0]; // localhost denemesi alınmaz
    if (!admin && /#[0-9a-f]{24}-[0-5]-[0-9a-f]{32}/.test(clip)) stop('Kopyaladığın bir katılımcının davet linki. Yönetici sayfasının kendi adresi gerekiyor.');
    if (!admin) await new Promise((ok) => setTimeout(ok, 1000));
  }
  if (!admin) stop('Yönetici linki kopyalanmadı. Komutu yeniden çalıştırıp adresi kopyala.');
}
const link = /^(https?:\/\/[^/#]+)\/?#([0-9a-f]{24})-y-([0-9a-f]{32})$/.exec(admin ?? '');
if (!link) stop('Yönetici linki eksik ya da hatalı. Kullanım: node scripts/video.js');
const [, site, id, token] = link;

const res = await fetch(`${site}/api/room?id=${id}`, { signal: AbortSignal.timeout(15_000) }).catch(() => stop('Siteye ulaşılamadı.'));
if (!res.ok) stop('Bu çekiliş sitede bulunamadı.');
const { fields } = await res.json();
const { config } = fields;
const pathOf = (i) => videoPath(inviteToken(token, i, inviteRev(fields, i))); // davet yenilendiyse adres de değişir
let plan;
try {
  checkConfig(id, config);
  if (publicKey(adminKey(token)) !== config.admin) throw new Error('Bu link yönetici linki değil.');
  plan = matchVideos(config, JSON.parse(readFileSync(listFile, 'utf8')));
} catch (e) { stop(e.message); }

const pub = join(import.meta.dirname, '../public');
for (const p of plan) {
  p.src = resolve(dirname(listFile), p.file);
  if (!existsSync(p.src)) stop(`${p.name} için video yok: ${p.src}`);
  if (statSync(p.src).size > 95e6) stop(`${p.name} videosu 95 MB'tan büyük.`);
  const newer = readdirSync(dirname(p.src)).find((f) => /\.(mp4|mov)$/i.test(f) && statSync(join(dirname(p.src), f)).mtimeMs > statSync(p.src).mtimeMs);
  if (newer) stop(`${p.name} için listede ${basename(p.src)} yazıyor ama klasörde daha yeni bir video var: ${newer}. videolar/liste.json dosyasını düzelt.`);
  p.out = join(pub, pathOf(p.i));
}
mkdirSync(join(pub, 'v'), { recursive: true });
for (const p of plan) {
  const src = readFileSync(p.src), moov = src.indexOf('moov');
  const ready = /\.mp4$/i.test(p.src) && moov > 0 && moov < src.indexOf('mdat') && src.includes('avc1');
  if (ready) copyFileSync(p.src, p.out);
  else execFileSync('avconvert', ['--preset', 'Preset1280x720', '--source', p.src, '--output', p.out, '--replace'], { stdio: ['ignore', 'ignore', 'inherit'] });
  console.log(`${p.name}  <-  ${p.file}  (${(statSync(p.out).size / 1e6).toFixed(1)} MB)`);
}
for (const [a, b] of config.couples) console.log(`İzleme sırası: önce ${config.names[a]}, sonra ${config.names[b]}`);
const missing = config.names.filter((_, i) => !plan.some((p) => p.i === i));
if (missing.length) console.log('Listede videosu olmayan: ' + missing.join(', '));
const known = new Set(config.names.map((_, i) => basename(pathOf(i))));
const extra = readdirSync(join(pub, 'v')).filter((f) => f.endsWith('.mp4') && !known.has(f));
if (extra.length) console.log(`Bu çekilişe ait olmayan eski dosya: ${extra.map((f) => 'public/v/' + f).join(', ')} (kimseye görünmez, istersen sil)`);
console.log('Hazır. Şimdi siteyi yayınla: vercel deploy --prod');
