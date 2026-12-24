import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/core.js';
import { createHandler } from '../lib/handler.js';
import { memoryStore } from '../lib/store.js';

const NAMES = ['Deniz', 'Ece', 'Mert', 'Can', 'Ayşe'];
const DRAW = 1_000_000;

async function setup() {
  const clock = { now: DRAW - 1 };
  const h = createHandler({ store: memoryStore(), setupCode: 'kod', now: () => clock.now });
  const room = c.newRoom({ names: NAMES, couples: [[0, 1]] });
  const info = c.makeInfo(room.id, room.token, { drawAt: DRAW, budget: 'X', giftDate: 'X', rev: 0 });
  const send = async (body) => { const r = await h.POST(new Request('http://x/', { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, ...(await r.json()) }; };
  const post = (field, value) => send({ id: room.id, field, value });
  const state = async () => (await (await h.GET(new Request(`http://x/?id=${room.id}`))).json()).fields;
  assert.equal((await send({ create: { id: room.id, config: room.config, info, code: 'kod' } })).status, 200);
  const people = NAMES.map((_, i) => ({ i, sk: c.randomSecret(), seed: c.randomSecret(), invite: c.inviteToken(room.token, i) }));
  const join = (p) => post('key:' + p.i, c.makeKey(room.id, p.i, p.invite, p.sk));
  const draw = async (p) => { const m = c.makeShuffle(room.id, await state(), p.i, p.sk, p.seed); return post(m.field, m.value); };
  const share = async (p) => post('share:' + p.i, c.makeShare(room.id, await state(), p.i, p.sk));
  return { ...room, clock, send, post, state, people, join, draw, share };
}

test('kurallar: 12 eşleşme var, hepsi kurallara uyuyor', () => {
  const all = c.validAssignments(5, [[0, 1]]);
  assert.equal(all.length, 12);
  for (const row of all) {
    assert.equal(new Set(row).size, 5);
    row.forEach((to, i) => { assert.notEqual(to, i); assert.notEqual(row[to], i); });
    assert.notEqual(row[0], 1);
    assert.notEqual(row[1], 0);
  }
});

test('adalet: 12 eşleşmenin her biri eşit sıklıkta çıkıyor', () => {
  const N = 24_000, counts = Array(12).fill(0);
  for (let t = 0; t < N; t++) counts[c.permutation(c.randomSecret(), 12)[0]]++;
  const chi = counts.reduce((s, x) => s + (x - N / 12) ** 2 / (N / 12), 0);
  assert.ok(chi < 45, `ki-kare ${chi}`); // sd=11, p < 0.00001
});

test('baştan sona çekiliş, karışık basma sırası, yönetici ve denetim', async () => {
  for (const order of [[3, 0, 4, 1, 2], [0, 1, 2, 3, 4], [2, 4, 1, 0, 3]]) {
    const r = await setup();
    for (const p of r.people) assert.equal((await r.join(p)).status, 200);
    r.clock.now = DRAW;
    for (const i of order) assert.equal((await r.draw(r.people[i])).status, 200);
    for (const p of r.people) assert.equal((await r.share(p)).status, 200);
    let s = await r.state();
    const mine = r.people.map((p) => c.myResult(s, p.i, p.sk));
    assert.ok(c.validAssignments(5, [[0, 1]]).some((x) => x.join() === mine.join()));
    assert.deepEqual(c.adminResults(s, r.token), mine);
    // Başkasının zarfı kendi anahtarınla açılmaz
    assert.throws(() => c.myResult(s, 1, r.people[0].sk));
    // Yanlış yönetici anahtarı açmaz
    assert.throws(() => c.adminResults(s, c.randomToken()));
    // İzledi kaydı: yalnızca kendi anahtarıyla, bir kez
    const seen = (i, by) => r.post('seen:' + i, c.makeSeen(r.id, i, r.people[by].sk));
    assert.equal((await seen(0, 1)).status, 400);
    assert.equal((await seen(0, 0)).status, 200);
    assert.equal((await seen(0, 0)).status, 409);
    // Yönetici denetimi açmadan kimse anahtarını paylaşamaz
    const early = await r.post('open:0', { sk: r.people[0].sk, seed: r.people[0].seed });
    assert.equal(early.status, 400);
    assert.match(early.error, /Yönetici/);
    assert.ok(!(await r.state())['open:0']);
    assert.equal((await r.post('release', c.makeRelease(r.id, c.randomToken()))).status, 400);
    assert.equal((await r.post('release', c.makeRelease(r.id, r.token))).status, 200);
    for (const p of r.people) assert.equal((await r.post('open:' + p.i, { sk: p.sk, seed: p.seed })).status, 200);
    s = await r.state();
    assert.deepEqual(c.audit(s), mine);
  }
});

test('saat kilidi: 20:00 öncesi çekilemez, başladıktan sonra saat değişmez', async () => {
  const r = await setup();
  for (const p of r.people) await r.join(p);
  assert.equal((await r.draw(r.people[0])).status, 425);
  assert.equal((await r.post('release', c.makeRelease(r.id, r.token))).status, 400);
  assert.equal((await r.post('seen:0', c.makeSeen(r.id, 0, r.people[0].sk))).status, 400);
  r.clock.now = DRAW;
  assert.equal((await r.draw(r.people[0])).status, 200);
  const late = c.makeInfo(r.id, r.token, { drawAt: DRAW + 5, budget: 'X', giftDate: 'X', rev: 1 });
  assert.equal((await r.post('info', late)).status, 400);
  const budget = c.makeInfo(r.id, r.token, { drawAt: DRAW, budget: '500 TL', giftDate: 'X', rev: 1 });
  assert.equal((await r.post('info', budget)).status, 200);
  const fake = c.makeInfo(r.id, c.randomToken(), { drawAt: DRAW, budget: '1', giftDate: 'X', rev: 2 });
  assert.equal((await r.post('info', fake)).status, 400);
});

test('eksik kişi varken çekilmez; kimse iki kez çekemez veya katılamaz', async () => {
  const r = await setup();
  r.clock.now = DRAW;
  for (const p of r.people.slice(0, 4)) await r.join(p);
  assert.equal((await r.join({ ...r.people[0], sk: c.randomSecret() })).status, 409);
  // Deniz'in linkiyle Ayşe olunamaz
  assert.equal((await r.join({ ...r.people[4], invite: r.people[0].invite })).status, 400);
  await r.join(r.people[4]);
  await r.draw(r.people[0]);
  assert.equal((await r.draw(r.people[0])).status, 400);
  assert.equal((await r.share(r.people[0])).status, 400);
});

test('hileler: başkası adına çekme, desteyi bozma, hileli karıştırma', async () => {
  const r = await setup();
  for (const p of r.people) await r.join(p);
  r.clock.now = DRAW;
  let s = await r.state();
  const forged = c.makeShuffle(r.id, s, 1, r.people[0].sk, r.people[0].seed);
  assert.equal((await r.post(forged.field, forged.value)).status, 400);
  const bad = c.makeShuffle(r.id, s, 0, r.people[0].sk, r.people[0].seed);
  bad.value.deck.reverse();
  assert.equal((await r.post(bad.field, bad.value)).status, 400);
  // Söylediğinden farklı tohum kullanan kişi denetimde yakalanır
  for (const p of r.people) await r.draw(p);
  for (const p of r.people) await r.share(p);
  await r.post('release', c.makeRelease(r.id, r.token));
  for (const p of r.people) await r.post('open:' + p.i, { sk: p.sk, seed: p.i === 2 ? c.randomSecret() : p.seed });
  s = await r.state();
  assert.throws(() => c.audit(s), /Mert/);
});

test('aynı anda iki kişi basarsa biri kabul edilir, diğeri yeniden dener', async () => {
  const r = await setup();
  for (const p of r.people) await r.join(p);
  r.clock.now = DRAW;
  const s = await r.state();
  const moves = [0, 1].map((i) => c.makeShuffle(r.id, s, i, r.people[i].sk, r.people[i].seed));
  const res = await Promise.all(moves.map((m) => r.post(m.field, m.value)));
  assert.deepEqual(res.map((x) => x.status).sort(), [200, 409]);
});

test('oda açma yetkisi ve oda ayarının değiştirilememesi', async () => {
  const r = await setup();
  const next = c.newRoom({ names: NAMES, couples: [[0, 1]] });
  const info = c.makeInfo(next.id, next.token, { drawAt: DRAW, budget: 'X', giftDate: 'X', rev: 0 });
  const base = { id: next.id, config: next.config, info };
  assert.equal((await r.send({ create: { ...base, code: 'yanlis' } })).status, 403);
  assert.equal((await r.send({ create: { ...base, config: { ...next.config, couples: [] }, code: 'kod' } })).status, 400);
  const prevSig = c.sign(c.adminKey(r.token), 'new-room', r.id, next.id);
  assert.equal((await r.send({ create: { ...base, prev: r.id, prevSig } })).status, 200);
});
