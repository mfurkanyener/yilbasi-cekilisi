// Yeni çekiliş açar ve yalnızca yönetici linkini yazar.
// Kullanım: SETUP_CODE=... node scripts/create-room.js <site> <ISO tarih> <cekilis.json>
// cekilis.json: { "names": ["Deniz Kaya", ...], "couples": [["Deniz Kaya", "Ece Kaya"]], "budget": "500 TL", "giftDate": "31 Aralık" }
import { readFileSync } from 'node:fs';
import { newRoom, makeInfo } from '../src/core.js';

const [site = 'http://localhost:4173', at = new Date(Date.now() + 5 * 60e3).toISOString(), file = new URL('../cekilis.ornek.json', import.meta.url)] = process.argv.slice(2);
const { names, couples = [], budget = 'X', giftDate = 'X' } = JSON.parse(readFileSync(file, 'utf8'));
const pairs = couples.map((p) => p.map((n) => { const i = names.indexOf(n); if (i < 0) throw new Error(`Çiftteki "${n}" isim listesinde yok`); return i; }));
const drawAt = Date.parse(at);
if (!Number.isFinite(drawAt)) throw new Error('Tarih anlaşılamadı. Örnek: 2026-12-24T20:00:00+03:00');
const url = site.replace(/\/$/, '');
const { id, config, token } = newRoom({ names, couples: pairs });
const info = makeInfo(id, token, { drawAt, budget, giftDate, rev: 0 });
const res = await fetch(url + '/api/room', {
  method: 'POST',
  body: JSON.stringify({ create: { id, config, info, code: process.env.SETUP_CODE ?? 'yerel' } }),
});
if (!res.ok) { console.error(await res.text()); process.exit(1); }
console.log(`Yönetici linki (kimseyle paylaşma):\n${url}/#${id}-y-${token}`);
