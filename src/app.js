import './style.css';
import * as core from './core.js';
import { initMusic, toggleMusic, playing, duck, isDucked } from './music.js';
import { initSnow } from './snow.js';
import { createPage } from './create.js';
import { limitsHtml } from './limits.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const COLORS = ['#ff5f52', '#ffb938', '#4ccf8c', '#57b6ff', '#ff8cc0', '#c6e35a'];
const TZ = 'Europe/Istanbul';

const link = /^#([0-9a-f]{24})-([0-5y])-([0-9a-f]{32})$/.exec(location.hash);
const id = link?.[1];
const isAdmin = link?.[2] === 'y';
const me = link && !isAdmin ? Number(link[2]) : null;
const token = link?.[3];

let s = {};            // doğrulanmış hamleler
let offset = 0;        // sunucu saati - cihaz saati
let busy = false;
let broken = '';       // doğrulama hatası
let result = null;     // yalnızca zarf açıkken dolu
let shown = null;      // yönetici eşleşmeleri
let audited = '';
let auditPairs = null;         // denetimin yeniden hesapladığı eşleşmeler
let confirmNew = false;
let confirmRelease = false;
let confirmRenew = null;    // daveti yenilenecek kişi
let manual = null;         // kopyalanamayan davet: elle seçilsin diye gösterilir
let video = null;           // zarfı açan kişiye özel videonun adresi
let watching = false;
let videos = [];            // yönetici: kimin videosu hazır
let animating = false;
let lastChange = Date.now();

// ---- Cihazdaki oturum ----
const slot = `cekilis:${id}:${me}`;
const session = () => { try { return JSON.parse(localStorage.getItem(slot)); } catch { return null; } };
const save = (data) => localStorage.setItem(slot, JSON.stringify({ ...session(), ...data }));
const mine = () => { const l = session(); return Boolean(l?.sk && core.keyOf(s, me) && core.publicKey(l.sk) === core.keyOf(s, me).pk); };
// Yönetici daveti yenilediyse eski link geçmez.
let myInviteKey;
const current = () => core.inviteOf(s, me) === (myInviteKey ??= core.publicKey(core.inviteKey(token)));

// ---- Sunucu ----
async function api(body) {
  const have = Object.keys(s).filter((k) => k !== 'info').join(',');
  const res = await fetch(body ? '/api/room' : `/api/room?id=${id}&have=${have}`, {
    ...(body && { method: 'POST', body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => { throw new Error('Sunucuya ulaşılamadı. İnternetini kontrol edip tekrar dene.'); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'Sunucuya ulaşılamadı'), { status: res.status });
  return data;
}
const post = (field, value) => api({ id, field, value });

let syncing = null;
const sync = () => (syncing ??= doSync().finally(() => { syncing = null; }));
async function doSync() {
  const { now, fields } = await api();
  offset = now - Date.now();
  if (!s.config) { core.checkConfig(id, fields.config); s = { config: fields.config }; }
  for (const f of core.fieldOrder(s.config.names.length)) {
    const v = fields[f];
    if (!v || (f === 'info' ? s.info && v.rev <= s.info.rev : s[f])) continue;
    try { core.check(id, s, f, v); } catch (e) { broken = `Çekiliş kaydı doğrulanamadı (${e.message}). Yöneticiye haber ver.`; throw e; }
    s = { ...s, [f]: v };
    lastChange = Date.now();
  }
}

// Yöneticinin de katıldığı çekiliş: bütün eşleşmeler teslim saatinde kendiliğinden açılır.
const hosted = () => core.hosted(s);
const revealed = () => hosted() && core.allShared(s) && core.allOpened(s);

// Herkes çektikten sonra zarflar için payını kendiliğinden gönderir.
let sharing = null; // denetim sürerken ikinci kez başlamasın
const shareIfReady = () => (sharing ??= doShare().finally(() => { sharing = null; }));
async function doShare() {
  if (me !== null && hosted() && mine() && core.hasDrawn(s, me)) {
    // Çektiği andaki teslim saatini cihaz hatırlar; sonradan değişirse anahtarını bırakmaz.
    if (session().openAt === undefined) save({ openAt: s.info.openAt });
    if (session().openAt !== s.info.openAt) { broken = 'Teslim saati çekilişten sonra değişmiş görünüyor. Yöneticiye haber ver.'; return; }
  }
  if (me === null || !mine() || !core.allDrawn(s) || s['share:' + me]) return;
  const top = core.hash(core.shuffles(s).at(-1).deck);
  const l = session();
  // Aynı anahtarla yalnızca tek bir deste için pay verilir.
  if (l.sharedFor && l.sharedFor !== top) { broken = 'Çekiliş kaydı değişmiş görünüyor. Yöneticiye haber ver.'; return; }
  // Kanıtı tutmayan deste için pay verilmez. Kanıtsız kayıt yalnızca bu denetimden önce çekilmiş eski çekilişlerde olur.
  for (const [k, x] of core.shuffles(s).entries()) {
    if (x.proof === undefined || x.by === me) continue;
    await new Promise((r) => setTimeout(r, 30)); // kalabalık çekilişte ekran donmasın
    if (!core.provenShuffle(id, s, k)) { broken = 'Bir karıştırma doğrulanamadı. Zarflar açılmadı, yöneticiye haber ver.'; return; }
  }
  save({ sharedFor: top });
  if (hosted()) await post('open:' + me, { sk: l.sk, seed: l.seed }).catch((e) => { if (e.status !== 409) throw e; }); // 409: önceki denemede bırakılmış
  await post('share:' + me, core.makeShare(id, s, me, l.sk));
  await sync();
}

async function join() {
  await sync();
  if (!current()) throw new Error('Bu davet yenilendi. Yöneticiden yeni linkini iste.');
  if (core.keyOf(s, me)) return;
  const sk = core.randomSecret();
  save({ sk });
  if (session()?.sk !== sk) throw new Error('Tarayıcın kayıt tutmuyor. Gizli sekmeden çıkıp linki yeniden aç.');
  navigator.storage?.persist?.().catch(() => {});
  await post(core.keyField(s, me), core.makeKey(id, me, token, sk));
  await sync();
}

async function draw() {
  for (let attempt = 0; attempt < 8; attempt++) {
    await sync();
    if (core.hasDrawn(s, me)) return shareIfReady();
    const seed = core.randomSecret();
    save({ seed });
    const move = core.makeShuffle(id, s, me, session().sk, seed);
    try { await post(move.field, move.value); } catch (e) { if (e.status !== 409) throw e; } // biri aynı anda bastı
  }
  throw new Error('Aynı anda çok kişi bastı, tekrar dene.');
}

async function sendSeen() {
  if (me === null || !session()?.watched || !mine() || s['seen:' + me]) return;
  await post('seen:' + me, core.makeSeen(id, me, session().sk));
  await sync();
}

async function openAudit() {
  const l = session();
  await post('open:' + me, { sk: l.sk, seed: l.seed });
  await sync();
}

async function releaseAudit() {
  await post('release', core.makeRelease(id, token));
  confirmRelease = false;
  await sync();
}

// Teslim saati gelince denetim de kendiliğinden yapılır. Denetim tutmasa bile sonuçlar gösterilir.
function autoAudit() {
  if (!revealed() || audited) return;
  actions.audit();
  try { auditPairs ??= core.openResults(s); } catch { /* mesaj zaten görünüyor */ }
}

async function saveInfo(form) {
  const f = new FormData(form);
  const drawAt = f.has('drawAt') ? Date.parse(f.get('drawAt') + ':00+03:00') : s.info.drawAt;
  if (!Number.isFinite(drawAt)) throw new Error('Çekiliş saatini gir.');
  const openAt = f.has('openAt') ? Date.parse(f.get('openAt') + ':00+03:00') : s.info.openAt;
  if (hosted() && !(openAt >= drawAt + core.MIN_WAIT)) throw new Error('Hediye teslimi çekilişten en az bir saat sonra olmalı.');
  const v = { drawAt, budget: f.get('budget').trim() || 'X', giftDate: f.get('giftDate')?.trim() || 'X', rev: s.info.rev + 1, ...(hosted() && { openAt }) };
  await post('info', core.makeInfo(id, token, v));
  document.activeElement?.blur();
  await sync();
  flash('Kaydedildi');
}

async function newDraw() {
  const { names, couples, host } = s.config;
  const room = core.newRoom({ names, couples, host });
  const { budget, giftDate, drawAt, openAt } = s.info;
  const info = core.makeInfo(room.id, room.token, { budget, giftDate, drawAt, rev: 0, ...(hosted() && { openAt }) });
  await api({ create: { id: room.id, config: room.config, info, prev: id, prevSig: core.sign(core.adminKey(token), 'new-room', id, room.id) } });
  location.hash = `${room.id}-y-${room.token}`;
}

// ---- Kişiye özel video ----
const hasVideo = (path) => fetch(path, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(10_000) })
  .then((r) => r.ok && /^video\//.test(r.headers.get('content-type') ?? ''), () => false);
async function findVideo() {
  const path = core.videoPath(token);
  if (await hasVideo(path)) { video = path; render(); }
}
async function findVideos() {
  videos = await Promise.all(names().map((_, i) => hasVideo(core.videoPath(invite(i)))));
  render();
}
const GIFT = 'Size bir hediye var';
// Çiftlerde ilk yazılan kişinin videosu önce izlenir; ikincininki o bitince açılır.
const before = () => s.config.couples.find(([, b]) => b === me)?.[0];
const after = () => s.config.couples.find(([a]) => a === me)?.[1];
// Video ekranında zarf ve isim hiç bulunmaz; yan yana izlenebilir.
const saveVideo = () => `<p><a class="save" href="${video}" download="yilbasi-hediyem-2026.mp4">Videoyu kaydet</a></p>`;
const videoHtml = () => `<div class="gift"><h1>${GIFT}</h1><video src="${video}" controls playsinline></video>${saveVideo()}${btn('stopwatch', 'Videoyu kapat', 'plain under')}</div>`;
// Yalnızca zarf bir kez açılıp kapatıldıktan sonra görünür.
function giftHtml() {
  if (!video || !session()?.opened) return '';
  const first = before(), next = after();
  const play = btn('watch', `<svg viewBox="0 0 12 12" aria-hidden="true"><path fill="currentColor" d="M2 1l9 5-9 5z"/></svg>${session().watched ? 'Yeniden izle' : 'Videoyu izle'}`, 'present') + (session().watched ? saveVideo() : '');
  const box = (text, button) => `<div class="gift"><h2>${GIFT}</h2>${text ? `<p class="lead">${text}</p>` : ''}${button}</div>`;
  if (first !== undefined && !s['seen:' + first] && !session().unlocked) {
    return box(`İki videonun sırası var. Önce <strong>${esc(names()[first])}</strong> kendi telefonunda videosunu açsın, birlikte izleyin. O video bitince seninki burada açılacak.`, btn('unlock', 'Onu izledik, videomu aç', 'plain under'));
  }
  if (next !== undefined) {
    const name = `<strong>${esc(names()[next])}</strong>`;
    return box(session().watched ? `Hikâyenin devamı ${name} için hazırlanan videoda. Şimdi onun telefonuna geçin.` : `Bunu ${name} ile birlikte izleyin. Sonra sıra onun videosunda.`, play);
  }
  return box('', play);
}

// ---- Metin yardımcıları ----
const names = () => s.config.names;
const list = (idx) => new Intl.ListFormat('tr', { type: 'conjunction' }).format(idx.map((i) => esc(names()[i])));
const without = (fn) => names().map((_, i) => i).filter((i) => !fn(i));
const when = (t) => new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, day: 'numeric', month: 'long', weekday: 'long', hour: '2-digit', minute: '2-digit' }).format(t);
const localInput = (t) => new Date(t + 3 * 3600e3).toISOString().slice(0, 16);
const left = () => s.info.drawAt - (Date.now() + offset);
const invite = (i) => core.inviteToken(token, i, core.inviteRev(s, i));
const inviteUrl = (i) => `${location.origin}/#${id}-${i}-${invite(i)}`;
const btn = (act, text, cls = 'plain', extra = '') => `<button class="${cls}" data-act="${act}" ${extra}>${text}</button>`;

function clockHtml() {
  const t = Math.max(0, Math.ceil(left() / 1000));
  const d = Math.floor(t / 86400);
  const pad = (n) => String(n).padStart(2, '0');
  const parts = d ? [d, pad(Math.floor(t / 3600) % 24), pad(Math.floor(t / 60) % 60)] : [pad(Math.floor(t / 3600)), pad(Math.floor(t / 60) % 60), pad(t % 60)];
  return parts.map((p) => [...String(p)].map((c) => `<span>${c}</span>`).join('')).join('<i>:</i>');
}
const countdown = () => `<div class="clock" id="clock" role="timer" aria-label="Çekilişe kalan süre"></div><p class="when">${when(s.info.drawAt)}</p>`;

// ---- Ekranlar ----
function bulbState(i) {
  if (s['share:' + i]) return ['in lit', 'Hazır'];
  if (core.hasDrawn(s, i)) return ['in lit', 'Çekti'];
  if (core.keyOf(s, i)) return ['in', 'Burada'];
  return ['', 'Bekleniyor'];
}
function renderString() {
  const box = $('string');
  const n = names().length;
  if (!box.firstChild) {
    box.innerHTML = `<svg class="wire" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 14Q50 116 100 14"/></svg>` +
      names().map((name, i) => {
        const x = (i + .5) / n;
        return `<div class="bulb" style="--c:${COLORS[i]};--i:${i};--y:${14 + 4 * 51 * x * (1 - x)}px"><svg viewBox="0 0 40 66" aria-hidden="true"><path class="cap" d="M13 0h14v15H13z"/><path class="glass" d="M13 15h14c1 8 11 13 11 27 0 12-8 21-18 21S2 54 2 42c0-14 10-19 11-27z"/><path class="wireframe" d="M17 16l-4 24 4-5 3 6 3-6 4 5-4-24"/></svg><b>${esc(name)}</b><small></small></div>`;
      }).join('');
  }
  [...box.querySelectorAll('.bulb')].forEach((el, i) => {
    const [cls, text] = bulbState(i);
    if (el.className !== `bulb ${cls}`) el.className = `bulb ${cls}`;
    const small = el.querySelector('small');
    if (small.textContent !== text) small.textContent = text;
  });
  box.classList.toggle('all', core.allDrawn(s));
  renderTree();
}

// Ağaçtaki her süs bir katılımcı; yıldız herkes çekince yanar.
const ORNAMENTS = [[92, 214], [152, 206], [119, 160], [146, 116], [104, 104], [178, 226]];
function renderTree() {
  const tree = $('tree');
  if (!tree.firstChild) {
    tree.innerHTML = `<svg viewBox="0 0 240 278">
      <ellipse cx="120" cy="266" rx="112" ry="11" fill="#c9d8e6"/>
      <path fill="#6b4530" d="M107 234h26l3 32h-32z"/>
      <path fill="#1c5a47" d="M120 128c22 44 52 76 88 100-8 12-22 15-34 9-9 11-25 12-35 3-9 8-29 8-38 0-10 9-26 8-35-3-12 6-26 3-34-9 36-24 66-56 88-100z"/>
      <path fill="#247257" d="M120 78c17 40 42 70 72 92-7 11-19 13-30 7-8 10-22 11-31 3-7 6-15 6-22 0-9 8-23 7-31-3-11 6-23 4-30-7 30-22 55-52 72-92z"/>
      <path fill="#2e8a69" d="M120 32c12 34 31 60 55 79-6 10-17 11-26 5-8 9-20 9-29 1-9 8-21 8-29-1-9 6-20 5-26-5 24-19 43-45 55-79z"/>
      <path fill="none" stroke="#edf3f8" stroke-width="5" stroke-linecap="round" d="M120 38c-5 14-11 26-18 37M65 111c6 10 17 11 26 5M48 170c7 11 19 13 30 7M32 228c8 12 22 15 34 9M192 170c-4 6-9 9-15 9M208 228c-5 7-11 11-18 12"/>
      <path fill="none" stroke="#ffd98a" stroke-width="2" stroke-linecap="round" opacity=".75" d="M96 88c18 9 36 5 51-7M80 146c30 14 62 8 88-10M62 200c42 18 88 12 124-12"/>
      ${names().map((_, i) => { const [x, y] = ORNAMENTS[i]; return `<g class="orn" style="--c:${COLORS[i]}"><circle class="halo" cx="${x}" cy="${y}" r="24"/><path fill="#d8b25a" d="M${x - 3} ${y - 14}h6v5h-6z"/><circle class="ball" cx="${x}" cy="${y}" r="10"/><path class="shine" d="M${x - 5} ${y - 1}a5 5 0 0 1 4-5"/></g>`; }).join('')}
      <circle class="starglow" cx="120" cy="27" r="44"/>
      <path class="star" d="M120 6l6.2 13.4 14.6 1.8-10.8 10 2.9 14.5L120 38.500l-12.900 7.200 2.900-14.500-10.800-10 14.600-1.800z"/></svg>`;
  }
  [...tree.querySelectorAll('.orn')].forEach((el, i) => el.setAttribute('class', `orn ${bulbState(i)[0]}`));
  tree.classList.toggle('all', core.allDrawn(s));
}

const cardHtml = () => `<span>Hediye alacağın kişi</span><strong>${esc(names()[result])}</strong>`;
function stageParticipant() {
  const name = esc(names()[me]);
  if (!current() && !mine()) return '<h1>Bu davet yenilendi</h1><p class="lead">Bu link artık geçmiyor. Yöneticinin sana gönderdiği yeni linki aç; bulamazsan ondan tekrar iste.</p>';
  if (!core.keyOf(s, me)) return `<h1>Merhaba ${name}</h1><p class="lead">Bu davet sana özel. Işığını yakınca bu cihaza bağlanır, sonucu da yalnızca buradan görürsün.</p>${btn('join', `Ben ${name}, ışığımı yak`, 'go')}<p class="lead">Sen ${name} değilsen dokunma, yöneticiye haber ver.</p>`;
  if (!mine()) return `<h1>Bu davet başka bir cihazda açılmış</h1><p class="lead">İlk katıldığın telefondan ve tarayıcıdan gir. O tarayıcıyı bulamıyorsan ya da katılan sen değilsen yöneticiye haber ver: çekiliş başlamadıysa davetini yenileyebilir.</p>`;
  if (core.allShared(s)) {
    if (watching && video) return videoHtml();
    const open = result !== null;
    return `<h1>${open ? 'Hediye senden' : 'Zarfın hazır'}</h1>
      <div class="env ${open ? 'open' : ''}"><div class="back"></div>
      <div class="card" aria-live="polite">${open ? cardHtml() : ''}</div>
      <svg class="front" viewBox="0 0 320 200" preserveAspectRatio="none" aria-hidden="true"><path fill="#b32a35" d="M0 6l150 104q10 7 20 0L320 6v188q0 6-6 6H6q-6 0-6-6z"/><path fill="none" stroke="#8c1c27" stroke-width="2" d="M4 197l122-102M316 197L194 95"/></svg>
      <svg class="flap" viewBox="0 0 320 200" preserveAspectRatio="none" aria-hidden="true"><path fill="#d03c47" d="M6 0h308q8 2 2 8L172 122q-12 9-24 0L4 8Q-2 2 6 0z"/></svg>
      <button class="seal" id="seal" aria-label="Zarfı aç: basılı tut"><svg viewBox="0 0 100 100" aria-hidden="true"><path fill="#ffb938" d="M50 9c8 0 11 5 18 7s13 3 17 11 1 13 3 21-1 14-7 20-6 12-14 16-13 0-20 1-14 2-20-4-12-7-15-15 1-13 0-21 2-14 8-19 8-10 14-14 9-3 16-3z"/><path fill="none" stroke="#b87608" stroke-width="3" d="M43 30h14v9H43zM43 39c-1 6-9 9-9 18a16 16 0 0 0 32 0c0-9-8-12-9-18"/><circle class="ring" cx="50" cy="50" r="45" fill="none" stroke="#fff" stroke-width="5" transform="rotate(-90 50 50)"/></svg></button></div>
      <p class="lead">${open ? `Hediyeler verilene kadar kimseye söyleme.${hosted() ? ' İsmi bir yere not al: telefonunu kaybedersen yönetici de söyleyemez.' : ''}` : 'Yanında kimse yokken mührü basılı tut.'}</p>${open ? btn('close', video ? 'Zarfı kapat, hediye videona geç' : 'Zarfı kapat', video ? 'present' : 'plain under') : giftHtml()}`;
  }
  if (core.allDrawn(s)) {
    const wait = without((i) => s['share:' + i]);
    return `<h1>Bütün ışıklar yandı</h1><p class="lead">Zarflar mühürleniyor. <strong>${list(wait)}</strong> bu sayfayı açık tutunca tamamlanır.</p>`;
  }
  if (core.hasDrawn(s, me)) return `<h1>Işığın yandı</h1><p class="lead"><strong>${list(without((i) => core.hasDrawn(s, i)))}</strong> butona basınca zarflar gelecek. Sayfayı açık tut ya da sonra bu linkten geri dön.</p>`;
  if (left() > 0) return `${countdown()}${btn('draw', 'Çek', 'go', 'disabled')}<p class="lead">Buton saat gelince herkeste aynı anda açılır.</p>`;
  if (!core.allJoined(s)) return `<h1>Saat geldi, herkes gelmedi</h1>${btn('draw', 'Çek', 'go', 'disabled')}<p class="lead"><strong>${list(without((i) => core.keyOf(s, i)))}</strong> katılınca buton açılacak.</p>`;
  return `<h1>Çekiliş zamanı</h1><p class="lead">Bastığında kurayı kendi elinle karıştırırsın. Herkes bir kez karıştırınca zarflar açılır.</p>${btn('draw', busy ? 'Karıştırılıyor…' : 'Çek', 'go', busy ? 'disabled' : '')}`;
}

function stageAdmin() {
  if (core.allShared(s) && hosted()) {
    if (revealed() && auditPairs) return `<h1>Kim kime aldı</h1>${circle(auditPairs)}`;
    return `<h1>Çekiliş tamamlandı</h1><p class="lead">Herkes kendi zarfını açabilir. Eşleşmeleri sen de göremezsin; <strong>${when(s.info.openAt)}</strong> olunca burada kendiliğinden açılır.</p>`;
  }
  if (core.allShared(s)) {
    if (!shown) return `<h1>Çekiliş tamamlandı</h1><p class="lead">Herkes kendi zarfını açabilir. Sen tüm eşleşmeleri görebilirsin.</p>${btn('show', 'Eşleşmeleri göster', 'go')}`;
    return `<h1>Kim kime alıyor</h1>${circle(shown)}${pairs(shown)}${btn('hide', 'Eşleşmeleri gizle', 'plain under')}`;
  }
  if (core.allDrawn(s)) return `<h1>Herkes çekti</h1><p class="lead">Zarflar mühürleniyor. <strong>${list(without((i) => s['share:' + i]))}</strong> sayfayı açık tutmalı.</p>`;
  if (s['shuf:0']) return `<h1>Çekiliş sürüyor</h1><p class="lead">Basması beklenenler: <strong>${list(without((i) => core.hasDrawn(s, i)))}</strong></p>`;
  const wait = without((i) => core.keyOf(s, i));
  const status = wait.length ? `Katılması beklenenler: <strong>${list(wait)}</strong>` : 'Herkes katıldı.';
  if (left() > 0) return `${countdown()}<p class="lead">${status}</p>`;
  return `<h1>Butonlar açık</h1><p class="lead">${wait.length ? status + '. Herkes katılınca çekiliş başlar.' : 'Şimdi herkesin kendi ekranından basması gerekiyor.'}</p>`;
}

const arrow = '<svg viewBox="0 0 24 12" role="img" aria-label="hediye alıyor"><path d="M0 6h20M15 1l6 5-6 5" fill="none" stroke="#ffb938" stroke-width="2"/></svg>';
const pairs = (r) => `<ul class="pairs">${r.map((to, i) => `<li><span>${esc(names()[i])}</span>${arrow}<span>${esc(names()[to])}</span></li>`).join('')}</ul>`;
const splitName = (n) => (n.includes(' ') ? [n.slice(0, n.lastIndexOf(' ')), n.slice(n.lastIndexOf(' ') + 1)] : [n]);
function circle(r) {
  const ring = [0];
  while (r[ring.at(-1)] !== 0) ring.push(r[ring.at(-1)]);
  if (ring.length !== r.length) return '';
  const at = (k, rad) => { const a = (k / ring.length) * 2 * Math.PI - Math.PI / 2; return [210 + rad * Math.cos(a), 180 + rad * Math.sin(a)]; };
  const R = 104, gap = .2;
  const arcs = ring.map((_, k) => { const [x1, y1] = at(k + gap, R), [x2, y2] = at(k + 1 - gap, R); return `<path d="M${x1} ${y1}A${R} ${R} 0 0 1 ${x2} ${y2}" fill="none" stroke="#7d93a9" stroke-width="2.5" marker-end="url(#tip)"/>`; }).join('');
  const dots = ring.map((i, k) => { const [x, y] = at(k, R), [tx, ty] = at(k, R + 26); const side = Math.abs(tx - 210) < 20 ? 'middle' : tx > 210 ? 'start' : 'end'; return `<circle cx="${x}" cy="${y}" r="13" fill="${COLORS[i]}"/><text x="${tx}" y="${ty + 5}" text-anchor="${side}">${(side === 'middle' ? [names()[i]] : splitName(names()[i])).map((w, l) => `<tspan x="${tx}" dy="${l ? 17 : side === 'middle' ? 0 : -5}">${esc(w)}</tspan>`).join('')}</text>`; }).join('');
  return `<svg class="circle" viewBox="0 0 420 340" aria-hidden="true"><defs><marker id="tip" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0l10 5-10 5z" fill="#ffb938"/></marker></defs>${arcs}${dots}</svg>`;
}

const facts = () => `<dl class="facts"><div><dt>Üst limit</dt><dd>${esc(s.info.budget)}</dd></div><div><dt>Hediye teslimi</dt><dd>${hosted() ? when(s.info.openAt) : esc(s.info.giftDate)}</dd></div></dl>`;
function auditBlock() {
  if (!core.allShared(s)) return '';
  if (hosted()) {
    if (!revealed()) return `<div><h2>Kim kime alıyor?</h2><p class="note">Bütün eşleşmeler ${when(s.info.openAt)} olunca burada kendiliğinden açılır. O zamana kadar yönetici dahil kimse göremez.</p></div>`;
    return `<div id="results"><h2>Kim kime aldı</h2>${auditPairs ? pairs(auditPairs) : ''}<p class="note">${esc(audited)}</p></div>`;
  }
  const opened = names().filter((_, i) => s['open:' + i]).length;
  if (!s.release) {
    const wait = '<p class="note">Bu sayfa, hediyeler verildikten sonra çekilişi baştan oynatıp hile olup olmadığını kontrol edebilir. Sonuçlar erken görünmesin diye denetimi yalnızca yönetici açabilir.</p>';
    const ask = confirmRelease
      ? `<p class="warn">Bütün hediyeler verildi mi? Denetim açılınca anahtarını paylaşan herkesin kime çıktığı görünür. Bu geri alınamaz.</p><p class="under choices">${btn('cancelrelease', 'Vazgeç')}${btn('release', 'Evet, denetimi aç')}</p>`
      : btn('askrelease', 'Hediyeler verildi, denetimi aç');
    return `<details id="audit"><summary>Çekiliş adil miydi?</summary>${wait}${isAdmin ? ask : ''}</details>`;
  }
  let body = `<p class="note">Hediyeler verildikten sonra herkes anahtarını açarsa, bu sayfa çekilişi baştan oynatıp hile olup olmadığını kontrol eder. Anahtarını açınca kime çıktığın herkese görünür hale gelir. (${opened}/${names().length} açıldı)</p>`;
  if (core.allOpened(s)) body += audited ? `<p><strong>${esc(audited)}</strong></p>${auditPairs ? pairs(auditPairs) : ''}` : btn('audit', 'Çekilişi denetle');
  else if (me !== null && mine() && !s['open:' + me]) body += btn('open', 'Anahtarımı aç');
  return `<details id="audit"><summary>Çekiliş adil miydi?</summary>${body}</details>`;
}
const hostNote = () => `<div><h2>Yönetici de katılıyor</h2><p class="note">Bu çekilişte yönetici <strong>${esc(names()[s.config.host])}</strong> de katılımcı. Eşleşmeleri teslim saatine kadar o da göremez, hiçbir zaman değiştiremez.</p><details id="limits"><summary>Bilinmesi gereken sınırlar</summary>${limitsHtml}</details></div>`;
const extraParticipant = () => `${revealed() ? auditBlock() : ''}${facts()}
  <div><h2>Kurallar</h2><ul class="rules"><li>Kimse kendine çıkmaz.</li><li>Karşılıklı hediyeleşme olmaz.</li>${s.config.couples.map(([a, b]) => `<li>${esc(names()[a])} ve ${esc(names()[b])} birbirine çıkmaz.</li>`).join('')}<li>Çekiliş tekrarlanmaz.</li><li>Hediyeler verilene kadar kimse kime çıktığını söylemez.</li></ul></div>
  ${hosted() ? hostNote() : '<p class="note">Yönetici çekilişte yok. Tüm eşleşmeleri görebilir ama değiştiremez.</p>'}${revealed() ? '' : auditBlock()}`;

const canRenew = (i) => !s['shuf:0'] && core.inviteRev(s, i) < core.MAX_RENEW;
const extraAdmin = () => `${revealed() ? auditBlock() : ''}
  <div><h2>Yönetici linkin</h2><p class="note">Bu sayfaya yalnızca kendi adresinden dönebilirsin. Kaydet ve kimseyle paylaşma; kaybolursa geri getirilemez.</p><p class="under">${btn('copyadmin', 'Yönetici linkini kopyala')}</p></div>
  <div><h2>Davet linkleri</h2><p class="note">Her linki yalnızca sahibine gönder. Link ilk katılan cihaza bağlanır. Biri cihazını kaybederse ya da yanlış yerde katıldıysa, çekiliş başlamadan davetini yenileyebilirsin.</p>
  <ul class="people">${names().map((n, i) => `<li><div><b>${esc(n)}</b><small>${core.keyOf(s, i) ? 'Katıldı' : 'Henüz katılmadı'} · ${videos[i] ? `<a href="${core.videoPath(invite(i))}" target="_blank" rel="noopener">Videosu hazır</a>` : 'Videosu yok'}</small></div><div class="acts">${i === s.config.host ? `<a class="plain" href="${inviteUrl(i)}" target="_blank" rel="noopener">Kendi davetini aç</a>` : ''}${btn('copy', 'Daveti kopyala', 'plain', `data-i="${i}" aria-label="${esc(n)} davetini kopyala"`)}${canRenew(i) ? btn('askrenew', 'Yenile', 'plain', `data-i="${i}" aria-label="${esc(n)} davetini yenile"`) : ''}</div></li>${confirmRenew === i ? `<li class="ask"><p class="warn">${esc(n)} için yeni link oluşturulsun mu? Eski linki ve katıldığı cihaz geçersiz olur; yeni linki ona yeniden göndermen gerekir.${videos[i] ? ' Videosunu da yeniden eklemelisin.' : ''}</p><p class="choices">${btn('cancelrenew', 'Vazgeç')}${btn('renew', 'Evet, daveti yenile', 'plain', `data-i="${i}"`)}</p></li>` : ''}${manual === i ? `<li><label class="manual">Tarayıcın kopyalamaya izin vermedi. Metni buradan seçip kopyala:<textarea id="manual" rows="5" readonly>${esc(inviteText(i))}</textarea></label></li>` : ''}`).join('')}</ul></div>
  <form class="form" id="info"><h2 class="wide">Çekiliş ayarları</h2>
  <label class="wide">Çekiliş saati (Türkiye)<input type="datetime-local" name="drawAt" value="${localInput(s.info.drawAt)}" required ${s['shuf:0'] ? 'disabled' : ''}></label>
  <label ${hosted() ? 'class="wide"' : ''}>Üst limit<input name="budget" maxlength="40" value="${esc(s.info.budget)}"></label>
  ${hosted() ? `<label class="wide">Hediye teslimi (Türkiye)<input type="datetime-local" name="openAt" value="${localInput(s.info.openAt)}" required ${s['shuf:0'] ? 'disabled' : ''}></label>` : `<label>Hediye teslimi<input name="giftDate" maxlength="40" value="${esc(s.info.giftDate)}"></label>`}
  <button class="plain">Ayarları kaydet</button></form>
  ${hosted() ? hostNote() : ''}${revealed() ? '' : auditBlock()}
  <div><h2>Baştan başlamak</h2><p class="note">Çekiliş başladıktan sonra biri cihazını kaybederse yeni bir çekiliş açabilirsin. Herkese yeni link göndermen gerekir, bu yüzden gizlice tekrarlanamaz.</p>
  ${confirmNew ? `<p class="warn">Bu çekilişin davetleri yenisinde geçmez. Herkese yeniden link göndermen ve yeni yönetici adresini kaydetmen gerekir.</p><p class="under choices">${btn('cancelnew', 'Vazgeç')}${btn('new', 'Evet, yeni çekiliş aç')}</p>` : `<p class="under">${btn('asknew', 'Yeni çekiliş aç')}</p>`}</div>`;

const cache = {};
function put(where, html) {
  if (cache[where] === html) return;
  cache[where] = html;
  const open = ['audit', 'limits'].filter((x) => $(x)?.open);
  $(where).innerHTML = html;
  for (const x of open) if ($(x)) $(x).open = true;
}
function render() {
  if (!s.info) return;
  renderString();
  if (!animating) put('stage', isAdmin ? stageAdmin() : stageParticipant());
  if (!document.activeElement?.closest?.('#info input, #manual')) put('extra', isAdmin ? extraAdmin() : extraParticipant());
  if ($('clock')) { const h = clockHtml(); if (cache.clock !== h || !$('clock').firstChild) { $('clock').innerHTML = h; cache.clock = h; } }
  if (broken) $('msg').textContent = broken;
}

let flashTimer;
function flash(text) {
  $('msg').textContent = text;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { $('msg').textContent = broken; }, 5000);
}

// ---- Davet kopyalama ----
const inviteText = (i) => `Merhaba ${names()[i]}, yılbaşı çekilişi davetin (sana özel, kimseyle paylaşma):\n${inviteUrl(i)}`;
function legacyCopy(text) {
  const area = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
  area.style.cssText = 'position:fixed;top:0;opacity:0';
  document.body.append(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* desteklenmiyor */ }
  area.remove();
  return ok;
}
async function copyInvite(el) {
  const i = Number(el.dataset.i);
  const text = inviteText(i);
  // Bazı tarayıcılar panoya izin vermez ya da hiç yanıt dönmez.
  const modern = Promise.race([
    Promise.resolve().then(() => navigator.clipboard.writeText(text)).then(() => true, () => false),
    new Promise((r) => setTimeout(r, 1200, false)),
  ]);
  if ((await modern) || legacyCopy(text)) {
    manual = null;
    render();
    const now = document.querySelector(`[data-act=copy][data-i="${i}"]`);
    now.textContent = 'Kopyalandı';
    setTimeout(() => { now.textContent = 'Daveti kopyala'; }, 1800);
    return;
  }
  manual = i;
  render();
  $('manual').focus();
  $('manual').select();
}

// ---- Etkileşim ----
const actions = {
  join, draw,
  open: openAudit,
  new: newDraw,
  show() { shown = core.adminResults(s, token); },
  hide() { shown = null; },
  close() { result = null; },
  stopwatch() { watching = false; duck(false); },
  unlock() { save({ unlocked: true }); },
  watch() {
    result = null; // video açılırken isim ekranda kalamaz
    watching = true;
    render();
    const v = document.querySelector('.gift video');
    const center = () => v.scrollIntoView({ block: 'center' });
    center();
    v.addEventListener('loadedmetadata', center, { once: true }); // boyu ancak o zaman belli olur
    v.play().catch(() => {}); // engellenirse oynat düğmesi görünür
  },
  audit() { try { auditPairs = core.audit(s); audited = 'Her adım birebir tuttu. Çekiliş hilesiz ve kurallara uygun.'; } catch (e) { auditPairs = null; audited = `Uyuşmazlık bulundu: ${e.message}`; } },
  release: releaseAudit,
  askrelease() { confirmRelease = true; },
  cancelrelease() { confirmRelease = false; },
  askrenew(el) { confirmRenew = Number(el.dataset.i); },
  cancelrenew() { confirmRenew = null; },
  async renew(el) {
    const i = Number(el.dataset.i);
    await sync();
    const move = core.makeRenewal(id, s, i, token);
    await post(move.field, move.value);
    confirmRenew = null;
    videos[i] = false;
    await sync();
    flash(`${names()[i]} için yeni davet hazır. "Daveti kopyala"ya basıp gönder.`);
  },
  async copyadmin() {
    const ok = await navigator.clipboard.writeText(location.href).then(() => true, () => false);
    if (!ok && !legacyCopy(location.href)) throw new Error('Tarayıcın kopyalamaya izin vermedi. Adres çubuğundan kopyala.');
    flash('Yönetici linki kopyalandı. Güvenli bir yere kaydet.');
  },
  asknew() { confirmNew = true; },
  cancelnew() { confirmNew = false; },
};
async function run(fn) {
  if (busy) return;
  busy = true;
  render();
  await new Promise((r) => setTimeout(r, 30)); // "Karıştırılıyor" yazısı görünsün
  try { await fn(); } catch (e) { flash(e.message); }
  busy = false;
  render();
}
document.addEventListener('click', (e) => {
  if (e.detail === 0 && e.target.closest('#seal')) reveal(); // ekran okuyucu
  const el = e.target.closest('[data-act]');
  if (el?.dataset.act === 'copy') copyInvite(el);
  else if (el) run(() => actions[el.dataset.act](el));
});
document.addEventListener('submit', (e) => { if (e.target.id !== 'info') return; e.preventDefault(); run(() => saveInfo(e.target)); });

// Zarf: yanlışlıkla açılmasın diye mühür basılı tutulur.
let hold;
function reveal() {
  stopHold();
  try { result = core.myResult(s, me, session().sk); } catch (e) { return flash(e.message); }
  save({ opened: true });
  findVideo();
  const env = $('seal').closest('.env');
  env.querySelector('.card').innerHTML = cardHtml();
  env.classList.add('open');
  animating = true; // açılış bitene kadar sahne yeniden çizilmez
  setTimeout(() => { animating = false; render(); }, 1300);
}
const startHold = () => { if (hold) return; $('seal').classList.add('hold'); hold = setTimeout(reveal, 900); };
const stopHold = () => { clearTimeout(hold); hold = null; $('seal')?.classList.remove('hold'); };
document.addEventListener('pointerdown', (e) => { if (e.target.closest('#seal')) startHold(); });
for (const ev of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(ev, stopHold);
document.addEventListener('contextmenu', (e) => { if (e.target.closest('#seal')) e.preventDefault(); });
document.addEventListener('keydown', (e) => { if (e.target.id === 'seal' && ['Enter', ' '].includes(e.key)) { e.preventDefault(); startHold(); } });
document.addEventListener('keyup', stopHold);

// ---- Kar ve kardan adam ----
initSnow(() => document.hidden || isDucked());
$('snowman').addEventListener('click', (e) => { // dokununca zıplar
  const el = e.currentTarget;
  el.classList.remove('hop');
  el.getBoundingClientRect(); // animasyon baştan başlasın
  el.classList.add('hop');
});

// ---- Müzik ----
const sound = $('sound');
function renderSound() {
  const on = playing();
  sound.disabled = isDucked();
  sound.classList.toggle('on', on);
  sound.setAttribute('aria-label', on ? 'Müziği kapat' : 'Müziği aç');
}
sound.addEventListener('click', toggleMusic);
if (link && initMusic(renderSound)) { sound.hidden = false; renderSound(); }
// Medya olayları yukarı taşınmaz, bu yüzden yakalama aşamasında dinlenir.
document.addEventListener('play', () => duck(true), true);
for (const ev of ['pause', 'ended']) document.addEventListener(ev, () => duck(false), true);
document.addEventListener('ended', (e) => {
  if (!e.target.closest?.('.gift')) return;
  save({ watched: true });
  watching = false;
  render();
  sendSeen().then(render).catch(() => {}); // olmazsa döngü yeniden dener
}, true);
document.addEventListener('error', (e) => { if (e.target.tagName === 'VIDEO') { duck(false); flash('Video açılamadı. Sayfayı yenileyip tekrar dene.'); } }, true);

// ---- Döngü ----
async function loop() {
  try {
    if (!busy) { await sync(); await shareIfReady(); await sendSeen(); autoAudit(); }
  } catch (e) {
    if (!s.config) $('stage').innerHTML = `<h1>Çekiliş açılamadı</h1><p class="lead">${esc(e.message)}</p>`;
    if (e.status === 404) return;
  }
  render();
  const idle = Date.now() - lastChange > 300_000 && left() > 60_000;
  setTimeout(loop, document.hidden || idle ? 12_000 : 2_500);
}
window.addEventListener('hashchange', () => location.reload());
document.addEventListener('visibilitychange', () => { if (!document.hidden && s.info && !busy) sync().then(shareIfReady).then(render).catch(() => {}); });
if (link) { loop().then(() => { if (isAdmin && s.config) findVideos(); else if (session()?.opened) findVideo(); }); setInterval(render, 500); }
else if (location.hash.length > 1) $('stage').innerHTML = '<h1>Link eksik</h1><p class="lead">Davet linkinin tamamı kopyalanmamış. Mesajdaki linke dokunarak aç ya da yöneticiden tekrar iste.</p>';
else createPage($('stage'), { onReady: (hash) => { location.hash = hash; } }); // adres değişince sayfa yenilenir
