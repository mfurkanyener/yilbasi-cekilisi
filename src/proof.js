// Karıştırma kanıtı (Terelius-Wikström). Destenin gerçekten yalnızca karıştırılıp yeniden şifrelendiğini,
// sırayı ele vermeden gösterir. Bu olmadan biri başkalarının şifreli sonucunu kendi hücresine kopyalayıp
// herkesin gönderdiği paylarla açabilirdi. Anlatımı: Haenni ve ark., "Pseudo-Code Algorithms for
// Verifiable Re-Encryption Mix-Nets" (2017). Fark: burada her sütunun şifreleme sayısı ayrıdır.
import { ristretto255, ristretto255_hasher } from '@noble/curves/ed25519.js';
import { pippenger } from '@noble/curves/abstract/curve.js';
import { sha512 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes, randomBytes } from '@noble/hashes/utils.js';

const P = ristretto255.Point, G = P.BASE, L = P.Fn.ORDER;
const mod = (x) => ((x % L) + L) % L;
const toBig = (bytes) => BigInt('0x' + bytesToHex(bytes));
const random = () => mod(toBig(randomBytes(64)));
const challenge = (...parts) => mod(toBig(sha512(utf8ToBytes(JSON.stringify(['karistirma-kaniti', ...parts])))));
const msm = (points, scalars) => pippenger(P, points, scalars);
const sum = (list) => list.reduce((a, b) => a.add(b), P.ZERO);
const dot = (a, b) => mod(a.reduce((t, x, i) => t + x * b[i], 0n));
const hex = (points) => points.map((p) => p.toHex());

// Aralarındaki bağıntıyı kimsenin bilmediği sabit noktalar.
const fixed = [];
const generators = (count) => {
  while (fixed.length < count) fixed.push(ristretto255_hasher.hashToCurve(utf8ToBytes(`yilbasi-cekilisi/karistirma/${fixed.length}`)));
  return fixed.slice(0, count);
};
const columns = (deck, n) => Array.from({ length: 2 * n }, (_, k) => deck.map((row) => P.fromHex(row.slice(k * 64, k * 64 + 64))));

// ctx: kanıtın ait olduğu çekiliş, sıra, kişi, anahtarlar ve iki destenin özeti.
// perm[r]: yeni destedeki r. satırın eski destedeki yeri. rand[r][i]: o satırın i. hücresine eklenen sayı.
export function prove(ctx, pk, deck, perm, rand) {
  const N = perm.length, n = rand[0].length;
  const [h0, ...h] = generators(N + 1);
  const r = perm.map(random), c = Array(N);
  perm.forEach((from, i) => { c[from] = G.multiplyUnsafe(r[from]).add(h[i]); });
  const seed = challenge(ctx, pk.toHex(), hex(c)).toString(16);
  const u = c.map((_, j) => challenge(seed, 'u', j)), v = perm.map((from) => u[from]);

  const rHat = perm.map(random), chain = [];
  let rTotal = 0n;
  for (let i = 0; i < N; i++) {
    chain.push(msm([G, chain[i - 1] ?? h0], [rHat[i], v[i]]));
    rTotal = mod(rHat[i] + v[i] * rTotal);
  }
  const secret = [mod(r.reduce((a, b) => a + b, 0n)), rTotal, dot(r, u), ...rand[0].map((_, k) => dot(rand.map((row) => row[k]), v)), ...rHat, ...v];
  const w = secret.map(random);
  const wCol = w.slice(3, 3 + n), wHat = w.slice(3 + n, 3 + n + N), wV = w.slice(3 + n + N);
  const cols = columns(deck, n);
  const t = [
    G.multiplyUnsafe(w[0]), G.multiplyUnsafe(w[1]), msm([G, ...h], [w[2], ...wV]),
    ...cols.map((col, k) => msm([k % 2 ? pk : G, ...col], [mod(-wCol[k >> 1]), ...wV])),
    ...chain.map((_, i) => msm([G, chain[i - 1] ?? h0], [wHat[i], wV[i]])),
  ];
  const e = challenge(seed, hex(chain), hex(t));
  return hex([...c, ...chain]).join('') + [e, ...secret.map((x, i) => mod(w[i] + e * x))].map((x) => x.toString(16).padStart(64, '0')).join('');
}

export function verifyProof(ctx, pk, prev, deck, n, proof) {
  try {
    const N = prev.length, words = 4 * N + n + 4;
    if (deck.length !== N || typeof proof !== 'string' || proof.length !== 64 * words || !/^[0-9a-f]+$/.test(proof)) return false;
    const part = Array.from({ length: words }, (_, i) => proof.slice(i * 64, i * 64 + 64));
    const c = part.slice(0, N).map((x) => P.fromHex(x)), chain = part.slice(N, 2 * N).map((x) => P.fromHex(x));
    const [e, ...s] = part.slice(2 * N).map((x) => BigInt('0x' + x));
    if ([e, ...s].some((x) => x >= L)) return false;
    const sCol = s.slice(3, 3 + n), sHat = s.slice(3 + n, 3 + n + N), sV = s.slice(3 + n + N);
    const [h0, ...h] = generators(N + 1);
    const seed = challenge(ctx, pk.toHex(), hex(c)).toString(16);
    const u = c.map((_, j) => challenge(seed, 'u', j));
    const no = mod(-e), noU = u.map((x) => mod(no * x));
    const before = columns(prev, n), after = columns(deck, n);
    const t = [
      msm([G, sum(c).subtract(sum(h))], [s[0], no]),
      msm([G, chain[N - 1], h0], [s[1], no, mod(e * u.reduce((a, b) => mod(a * b), 1n))]),
      msm([G, ...h, ...c], [s[2], ...sV, ...noU]),
      ...after.map((col, k) => msm([k % 2 ? pk : G, ...col, ...before[k]], [mod(-sCol[k >> 1]), ...sV, ...noU])),
      ...chain.map((x, i) => msm([G, chain[i - 1] ?? h0, x], [sHat[i], sV[i], no])),
    ];
    return challenge(seed, hex(chain), hex(t)) === e;
  } catch { return false; }
}
