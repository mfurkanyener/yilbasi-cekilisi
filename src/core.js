// Çekilişin çekirdeği. Sunucu ve tarayıcı aynı doğrulama kodunu kullanır.
//
// Kurallara uyan tüm eşleşmeler ortak anahtarla (ElGamal, ristretto255) şifrelenir.
// Her katılımcı desteyi kendi cihazında karıştırıp yeniden şifreler. En üstteki satır
// sonuçtur. Bir hücreyi açmak için herkesin payı gerekir; hücrenin sahibi kendi payını
// yalnızca yöneticiye şifreli verir. Yani sonucu sahibi ve yönetici görebilir.
import { ristretto255 } from '@noble/curves/ed25519.js';
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, utf8ToBytes, randomBytes } from '@noble/hashes/utils.js';
import { prove, verifyProof } from './proof.js';

const P = ristretto255.Point;
const G = P.BASE;
const L = P.Fn.ORDER;

const mod = (x) => ((x % L) + L) % L;
const toBig = (bytes) => BigInt('0x' + bytesToHex(bytes));
export const hash = (...parts) => bytesToHex(sha256(utf8ToBytes(JSON.stringify(parts))));
const hashScalar = (...parts) => mod(toBig(sha512(utf8ToBytes(JSON.stringify(parts))))) || 1n;
const scalarHex = (s) => s.toString(16).padStart(64, '0');
const readScalar = (h) => {
  if (!/^[0-9a-f]{64}$/.test(h)) throw new Error('Geçersiz sayı');
  const s = BigInt('0x' + h);
  if (s <= 0n || s >= L) throw new Error('Geçersiz sayı');
  return s;
};
const readPoint = (h) => {
  if (!/^[0-9a-f]{64}$/.test(h)) throw new Error('Geçersiz nokta');
  return P.fromHex(h);
};
export const randomSecret = () => scalarHex(mod(toBig(randomBytes(64))) || 1n);
export const randomToken = () => bytesToHex(randomBytes(16));
export const publicKey = (sk) => G.multiply(readScalar(sk)).toHex();

export function sign(sk, ...msg) {
  const x = readScalar(sk);
  const k = readScalar(randomSecret());
  const R = G.multiply(k).toHex();
  const e = hashScalar('sig', publicKey(sk), R, msg);
  return R + scalarHex(mod(k + e * x));
}
export function verify(pk, sig, ...msg) {
  try {
    if (!/^[0-9a-f]{128}$/.test(sig)) return false;
    const R = sig.slice(0, 64);
    const e = hashScalar('sig', pk, R, msg);
    return G.multiply(readScalar(sig.slice(64))).equals(readPoint(R).add(readPoint(pk).multiply(e)));
  } catch { return false; }
}

// ---- Kurallar ----
export function validAssignments(n, couples = []) {
  const apart = new Set(couples.flatMap(([a, b]) => [`${a}>${b}`, `${b}>${a}`]));
  const out = [];
  const walk = (row) => {
    const giver = row.length;
    if (giver === n) return void out.push(row);
    for (let to = 0; to < n; to++) {
      if (to === giver || row.includes(to)) continue;
      if (apart.has(`${giver}>${to}`)) continue;
      if (to < giver && row[to] === giver) continue; // karşılıklı hediyeleşme
      walk([...row, to]);
    }
  };
  walk([]);
  return out;
}

// Kendi sonucunu bilen biri, kurallardan diğer bütün eşleşmeleri de çıkarabilir mi?
export function guessable(n, couples = []) {
  const all = validAssignments(n, couples), seen = {};
  for (const row of all) row.forEach((to, i) => { seen[`${i}>${to}`] = (seen[`${i}>${to}`] ?? 0) + 1; });
  return Object.values(seen).includes(1);
}

// ---- Oda ve linkler ----
export const adminKey = (token) => scalarHex(hashScalar('admin', token));
// r: davetin kaçıncı kez yenilendiği (0 = ilk davet).
export const inviteToken = (token, i, r = 0) => hash('invite', token, i, ...(r ? [r] : [])).slice(0, 32);
// Kişiye özel videonun dosya adı: daveti bilmeyen adresi tahmin edemez.
export const videoPath = (invite) => `/v/${hash('video', invite).slice(0, 32)}.mp4`;
export const inviteKey = (invite) => scalarHex(hashScalar('invite-key', invite));
// host: çekilişe katılan yöneticinin sırası. Yoksa yönetici çekilişin dışındadır. Oda kimliğine girdiği için sonradan değişmez.
export const roomId = (config) => hash('room', config.names, config.couples, config.admin, config.invites, config.nonce, ...(config.host === undefined ? [] : ['host', config.host])).slice(0, 24);
export const hosted = (s) => s.config.host !== undefined;

export function newRoom({ names, couples, host }) {
  const token = randomToken();
  const config = {
    names, couples,
    admin: publicKey(adminKey(token)),
    invites: names.map((_, i) => publicKey(inviteKey(inviteToken(token, i)))),
    nonce: randomToken(),
    ...(host !== undefined && { host }),
  };
  return { id: roomId(config), config, token };
}

// ---- Davet yenileme ----
// Hiçbir kayıt silinmez: yenilenen davet inv:i:r, onunla katılan cihaz key:i:r alanına yazılır.
// İlk karıştırmadan sonra yenileme olmaz, çünkü deste o anki anahtarlarla şifrelenir.
export const MAX_RENEW = 9;
export const inviteRev = (s, i) => { let r = 0; while (r < MAX_RENEW && s[`inv:${i}:${r + 1}`]) r++; return r; };
export const inviteOf = (s, i, r = inviteRev(s, i)) => (r ? s[`inv:${i}:${r}`].key : s.config.invites[i]);
export const keyField = (s, i, r = inviteRev(s, i)) => (r ? `key:${i}:${r}` : `key:${i}`);
export const keyOf = (s, i) => s[keyField(s, i)];
export function makeRenewal(id, s, i, token) {
  const r = inviteRev(s, i) + 1;
  const key = publicKey(inviteKey(inviteToken(token, i, r)));
  return { field: `inv:${i}:${r}`, value: { key, sig: sign(adminKey(token), 'renew', id, i, r, key) } };
}

// openAt: yöneticinin de katıldığı çekilişte bütün eşleşmelerin açılacağı an.
const infoMsg = (id, v) => ['info', id, v.drawAt, v.budget, v.giftDate, v.rev, ...(v.openAt === undefined ? [] : ['open', v.openAt])];
export const MIN_WAIT = 3600e3; // çekiliş ile sonuçların açılması arasında en az bu kadar olur
export const makeInfo = (id, token, v) => ({ ...v, sig: sign(adminKey(token), ...infoMsg(id, v)) });

export function checkConfig(id, c) {
  need(Array.isArray(c?.names) && c.names.length >= 3 && c.names.length <= 6, 'Katılımcı sayısı 3-6 olmalı');
  need(c.names.every((x) => typeof x === 'string' && x.trim() && x.length <= 40), 'Geçersiz isim');
  need(new Set(c.names).size === c.names.length, 'Aynı isim iki kez var');
  const idx = (x) => Number.isInteger(x) && x >= 0 && x < c.names.length;
  need(Array.isArray(c.couples) && c.couples.length <= 15 && c.couples.every((p) => Array.isArray(p) && p.length === 2 && p.every(idx)), 'Geçersiz çift');
  need(Array.isArray(c.invites) && c.invites.length === c.names.length, 'Geçersiz davet');
  [c.admin, ...c.invites].forEach(readPoint);
  need(c.host === undefined || idx(c.host), 'Geçersiz yönetici');
  need(roomId(c) === id, 'Oda kimliği uyuşmuyor');
  need(validAssignments(c.names.length, c.couples).length > 0, 'Bu kurallarla eşleşme yapılamıyor');
}

// ---- Şifreli deste ----
const encodeTarget = (j) => G.multiply(BigInt(j + 1));
const readCell = (row, i) => [readPoint(row.slice(i * 128, i * 128 + 64)), readPoint(row.slice(i * 128 + 64, i * 128 + 128))];

export const baseDeck = (config) =>
  validAssignments(config.names.length, config.couples).map((row) => row.map((to) => P.ZERO.toHex() + encodeTarget(to).toHex()).join(''));

const jointKey = (state, n) => {
  let sum = P.ZERO;
  for (let i = 0; i < n; i++) sum = sum.add(readPoint(keyOf(state, i).pk));
  return sum;
};
const stream = (seed, ...label) => mod(toBig(sha512(utf8ToBytes(JSON.stringify([seed, ...label])))));

export function permutation(seed, size) {
  const perm = Array.from({ length: size }, (_, i) => i);
  for (let i = size - 1; i > 0; i--) {
    const j = Number(stream(seed, 'perm', i) % BigInt(i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  return perm;
}
const rerand = (seed, r, i) => stream(seed, 'r', r, i) || 1n;
export function shuffleDeck(deck, pk, seed, n) {
  return permutation(seed, deck.length).map((from, r) => {
    let row = '';
    for (let i = 0; i < n; i++) {
      const [a, b] = readCell(deck[from], i);
      const k = rerand(seed, r, i);
      row += a.add(G.multiply(k)).toHex() + b.add(pk.multiply(k)).toHex();
    }
    return row;
  });
}

// ---- Durum ----
const need = (ok, msg) => { if (!ok) throw new Error(msg); };
export const allJoined = (s) => s.config.names.every((_, i) => keyOf(s, i));
export const shuffles = (s) => s.config.names.map((_, k) => s['shuf:' + k]).filter(Boolean);
export const hasDrawn = (s, i) => shuffles(s).some((x) => x.by === i);
export const allDrawn = (s) => shuffles(s).length === s.config.names.length;
export const allShared = (s) => s.config.names.every((_, i) => s['share:' + i]);
export const allOpened = (s) => s.config.names.every((_, i) => s['open:' + i]);
const topDeck = (s, k = shuffles(s).length) => (k ? s['shuf:' + (k - 1)].deck : baseDeck(s.config));
const keysDigest = (s) => hash('keys', s.config.names.map((_, i) => keyOf(s, i).pk));
const deckDigest = (deck) => hash('deck', deck);

// ---- Hamleler (tarayıcıda üretilir) ----
export const makeKey = (id, i, invite, sk) => {
  const pk = publicKey(sk);
  return { pk, proof: sign(sk, 'key', id, i), invite: sign(inviteKey(invite), 'join', id, i, pk) };
};

const proofContext = (id, s, k, by, prev, deck) => [id, k, by, keysDigest(s), deckDigest(prev), deckDigest(deck)];
// k. karıştırmanın kanıtını denetler. Sunucu kanıtsız karıştırmayı kaydetmez; cihazlar da pay göndermeden önce buna bakar.
export function provenShuffle(id, s, k, v = s['shuf:' + k]) {
  const n = s.config.names.length, prev = topDeck(s, k);
  return verifyProof(proofContext(id, s, k, v.by, prev, v.deck), jointKey(s, n), prev, v.deck, n, v.proof);
}

export function makeShuffle(id, s, i, sk, seed) {
  const n = s.config.names.length;
  const k = shuffles(s).length;
  const prev = topDeck(s);
  const pk = jointKey(s, n);
  const deck = shuffleDeck(prev, pk, seed, n);
  const perm = permutation(seed, prev.length);
  const proof = prove(proofContext(id, s, k, i, prev, deck), pk, deck, perm, perm.map((_, r) => s.config.names.map((_, c) => rerand(seed, r, c))));
  return { field: 'shuf:' + k, value: { by: i, deck, proof, sig: sign(sk, 'shuf', id, k, i, keysDigest(s), deckDigest(prev), deckDigest(deck)) } };
}
export function makeShare(id, s, i, sk) {
  const row = topDeck(s)[0];
  const x = readScalar(sk);
  const parts = s.config.names.map((_, j) => (j === i ? null : readCell(row, j)[0].multiply(x).toHex()));
  // Yönetici de katılıyorsa onun okuyabileceği kopya hiç üretilmez.
  const k = readScalar(randomSecret());
  const own = readCell(row, i)[0].multiply(x);
  const admin = hosted(s) ? null : G.multiply(k).toHex() + own.add(readPoint(s.config.admin).multiply(k)).toHex();
  return { parts, admin, sig: sign(sk, 'share', id, i, deckDigest(topDeck(s)), parts, admin) };
}

// Yönetici hediyeler verildikten sonra denetimi açar; ondan önce kimse anahtarını paylaşamaz.
export const makeRelease = (id, token) => ({ sig: sign(adminKey(token), 'release', id) });

// Kişi videosunu sonuna kadar izledi. Eşinin videosu bununla açılır.
export const makeSeen = (id, i, sk) => ({ sig: sign(sk, 'seen', id, i) });

// Bir hamleyi, o ana kadarki duruma göre doğrular. Geçersizse hata fırlatır.
export function check(id, s, field, v) {
  need(v && typeof v === 'object', 'Geçersiz veri');
  const c = s.config;
  const n = c.names.length;
  if (field === 'info') {
    need(Number.isSafeInteger(v.drawAt) && Number.isSafeInteger(v.rev), 'Geçersiz tarih');
    need([v.budget, v.giftDate].every((x) => typeof x === 'string' && x.length <= 40), 'Metin çok uzun');
    need(hosted(s) ? Number.isSafeInteger(v.openAt) && v.openAt >= v.drawAt + MIN_WAIT : v.openAt === undefined, 'Sonuçların açılacağı saat çekilişten en az bir saat sonra olmalı');
    return need(verify(c.admin, v.sig, ...infoMsg(id, v)), 'Yönetici imzası geçersiz');
  }
  if (field === 'release') {
    need(!hosted(s), 'Bu çekilişte sonuçlar kendiliğinden açılır');
    need(allShared(s), 'Çekiliş henüz bitmedi');
    return need(verify(c.admin, v.sig, 'release', id), 'Yönetici imzası geçersiz');
  }
  const [kind, num, ver, ...rest] = field.split(':');
  const i = Number(num), r = Number(ver ?? 0);
  need(/^[0-5]$/.test(num) && i < n && !rest.length, 'Geçersiz alan');
  need(ver === undefined || (/^[1-9]$/.test(ver) && ['key', 'inv'].includes(kind)), 'Geçersiz alan');
  if (kind === 'inv') {
    need(!s['shuf:0'], 'Çekiliş başladı, davet artık yenilenemez');
    need(r === 1 || (r > 1 && s[`inv:${i}:${r - 1}`]), 'Sıra bozuk');
    readPoint(v.key);
    return need(verify(c.admin, v.sig, 'renew', id, i, r, v.key), 'Yönetici imzası geçersiz');
  }
  if (kind === 'key') {
    need(!r || s[`inv:${i}:${r}`], 'Geçersiz alan');
    readPoint(v.pk);
    need(verify(v.pk, v.proof, 'key', id, i), 'Anahtar kanıtı geçersiz');
    return need(verify(inviteOf(s, i, r), v.invite, 'join', id, i, v.pk), 'Davet linki geçersiz');
  }
  if (kind === 'shuf') {
    need(allJoined(s), 'Herkes katılmadan çekilemez');
    need(shuffles(s).length >= i, 'Sıra bozuk');
    need(Number.isInteger(v.by) && v.by >= 0 && v.by < n, 'Geçersiz katılımcı');
    for (let k = 0; k < i; k++) need(s['shuf:' + k].by !== v.by, 'Bu kişi zaten çekti');
    const prev = topDeck(s, i);
    const re = new RegExp(`^[0-9a-f]{${128 * n}}$`);
    need(Array.isArray(v.deck) && v.deck.length === prev.length && v.deck.every((r) => re.test(r)), 'Deste bozuk');
    return need(verify(keyOf(s, v.by).pk, v.sig, 'shuf', id, i, v.by, keysDigest(s), deckDigest(prev), deckDigest(v.deck)), 'İmza geçersiz');
  }
  if (kind === 'share') {
    need(allDrawn(s), 'Herkes çekmeden zarf açılamaz');
    need(Array.isArray(v.parts) && v.parts.length === n && v.parts.every((x, j) => (j === i ? x === null : /^[0-9a-f]{64}$/.test(x))), 'Pay bozuk');
    need(hosted(s) ? v.admin === null : /^[0-9a-f]{128}$/.test(v.admin), 'Pay bozuk');
    return need(verify(keyOf(s, i).pk, v.sig, 'share', id, i, deckDigest(topDeck(s)), v.parts, v.admin), 'İmza geçersiz');
  }
  if (kind === 'open') {
    // Yönetici de katılıyorsa anahtar zarftan önce sunucuya bırakılır; sunucu openAt gelene kadar kimseye göndermez.
    need(hosted(s) ? allDrawn(s) : allShared(s), 'Çekiliş henüz bitmedi');
    need(hosted(s) || s.release, 'Yönetici denetimi henüz açmadı');
    need(/^[0-9a-f]{64}$/.test(v.seed), 'Geçersiz tohum');
    return need(publicKey(v.sk) === keyOf(s, i).pk, 'Anahtar uyuşmuyor');
  }
  if (kind === 'seen') {
    need(allShared(s), 'Çekiliş henüz bitmedi');
    return need(verify(keyOf(s, i).pk, v.sig, 'seen', id, i), 'İmza geçersiz');
  }
  throw new Error('Geçersiz alan');
}
const versions = Array.from({ length: MAX_RENEW }, (_, r) => r + 1);
export function fieldOrder(n) {
  const people = Array.from({ length: n }, (_, i) => i);
  const each = (k) => people.map((i) => `${k}:${i}`), all = (k) => people.flatMap((i) => versions.map((r) => `${k}:${i}:${r}`));
  return ['info', ...all('inv'), ...each('key'), ...all('key'), ...each('shuf'), ...each('share'), 'release', ...each('open'), ...each('seen')];
}

// ---- Sonuç ----
const findTarget = (point, n) => {
  for (let j = 0; j < n; j++) if (encodeTarget(j).equals(point)) return j;
  throw new Error('Sonuç okunamadı: gönderilen paylardan biri hatalı');
};
function openCell(s, j, ownShare) {
  const n = s.config.names.length;
  let point = readCell(topDeck(s)[0], j)[1].subtract(ownShare);
  for (let i = 0; i < n; i++) if (i !== j) point = point.subtract(readPoint(s['share:' + i].parts[j]));
  return findTarget(point, n);
}
export const myResult = (s, i, sk) => openCell(s, i, readCell(topDeck(s)[0], i)[0].multiply(readScalar(sk)));
// Anahtarlar açıldıktan sonra herkesin sonucu.
export const openResults = (s) => s.config.names.map((_, i) => myResult(s, i, s['open:' + i].sk));
export function adminResults(s, token) {
  const x = readScalar(adminKey(token));
  return s.config.names.map((_, j) => {
    const a = s['share:' + j].admin;
    return openCell(s, j, readPoint(a.slice(64)).subtract(readPoint(a.slice(0, 64)).multiply(x)));
  });
}

// Herkes anahtarını açınca tüm çekilişi baştan oynatır ve her adımı karşılaştırır.
export function audit(s) {
  const n = s.config.names.length;
  const pk = jointKey(s, n);
  let deck = baseDeck(s.config);
  shuffles(s).forEach((x) => {
    deck = shuffleDeck(deck, pk, s['open:' + x.by].seed, n);
    need(deckDigest(deck) === deckDigest(x.deck), `${s.config.names[x.by]} adımı uyuşmuyor`);
  });
  s.config.names.forEach((name, i) => {
    const x = readScalar(s['open:' + i].sk);
    s['share:' + i].parts.forEach((p, j) => {
      if (j !== i) need(readCell(deck[0], j)[0].multiply(x).toHex() === p, `${name} adımı uyuşmuyor`);
    });
  });
  const result = s.config.names.map((_, i) => myResult(s, i, s['open:' + i].sk));
  need(validAssignments(n, s.config.couples).some((r) => r.join() === result.join()), 'Sonuç kurallara uymuyor');
  return result;
}
