import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/core.js';
import { createHandler } from '../lib/handler.js';
import { memoryStore } from '../lib/store.js';

const NAMES = ['Deniz', 'Ece', 'Mert', 'Can'];
const make = (room, drawAt) => ({ id: room.id, config: room.config, info: c.makeInfo(room.id, room.token, { drawAt, budget: 'X', giftDate: 'X', rev: 0 }) });
function server(options = {}, store = memoryStore()) {
  const h = createHandler({ store, setupCode: 'kod', now: () => 2000, ...options });
  const send = async (body, ip = '1.1.1.1') => { const r = await h.POST(new Request('http://x/', { method: 'POST', headers: { 'x-real-ip': ip }, body: JSON.stringify(body) })); return { status: r.status, ...(await r.json()) }; };
  return { h, send };
}
async function setup(store) {
  const { h, send } = server({}, store);
  const room = c.newRoom({ names: NAMES, couples: [] });
  assert.equal((await send({ create: { ...make(room, 1000), code: 'kod' } })).status, 200);
  const state = async () => (await (await h.GET(new Request(`http://x/?id=${room.id}`))).json()).fields;
  const post = (field, value) => send({ id: room.id, field, value });
  const people = NAMES.map((_, i) => ({ i, sk: c.randomSecret(), seed: c.randomSecret() }));
  const join = async (p, r = 0) => post(r ? `key:${p.i}:${r}` : `key:${p.i}`, c.makeKey(room.id, p.i, c.inviteToken(room.token, p.i, r), p.sk));
  const draw = async (p) => { const m = c.makeShuffle(room.id, await state(), p.i, p.sk, p.seed); return post(m.field, m.value); };
  const renew = async (i, token = room.token) => { const m = c.makeRenewal(room.id, await state(), i, token); return post(m.field, m.value); };
  return { ...room, state, post, people, join, draw, renew };
}
// Tarayıcının yaptığı gibi bütün kaydı sırayla doğrular.
function replay(id, fields) {
  let s = { config: fields.config };
  const order = c.fieldOrder(NAMES.length);
  for (const f of order) if (fields[f]) { c.check(id, s, f, fields[f]); s = { ...s, [f]: fields[f] }; }
  assert.deepEqual(Object.keys(s).sort(), Object.keys(fields).sort());
  return s;
}

test('yenilenen davetle çekiliş baştan sona biter ve denetlenir', async () => {
  const r = await setup();
  for (const p of r.people) await r.join(p);
  const lost = r.people[3].sk;
  assert.equal((await r.renew(3)).status, 200);
  assert.equal((await r.renew(3)).status, 200); // iki kez yenilenebilir
  assert.ok(!c.allJoined(await r.state()));
  await assert.rejects(r.draw(r.people[0])); // yeni cihaz katılmadan karıştırma üretilemez
  assert.equal((await r.post('shuf:0', { by: 0, deck: [], sig: '' })).status, 400); // sunucu da kabul etmez
  r.people[3].sk = c.randomSecret();
  assert.equal((await r.join(r.people[3], 1)).status, 400); // aradaki davet de geçmez
  assert.equal((await r.join(r.people[3], 2)).status, 200);
  replay(r.id, await r.state());
  const m = c.makeShuffle(r.id, await r.state(), 3, lost, c.randomSecret());
  assert.equal((await r.post(m.field, m.value)).status, 400); // eski cihaz çekemez
  for (const p of r.people) assert.equal((await r.draw(p)).status, 200);
  for (const p of r.people) assert.equal((await r.post('share:' + p.i, c.makeShare(r.id, await r.state(), p.i, p.sk))).status, 200);
  const s = await r.state();
  const mine = r.people.map((p) => c.myResult(s, p.i, p.sk));
  assert.deepEqual(c.adminResults(s, r.token), mine);
  await r.post('release', c.makeRelease(r.id, r.token));
  for (const p of r.people) assert.equal((await r.post('open:' + p.i, { sk: p.sk, seed: p.seed })).status, 200);
  assert.deepEqual(c.audit(replay(r.id, await r.state())), mine);
});

test('eski link katılamaz, yalnızca yönetici yeniler, çekiliş başlayınca yenilenmez', async () => {
  const r = await setup();
  for (const p of r.people.slice(1)) await r.join(p);
  assert.equal((await r.renew(0, c.randomToken())).status, 400);
  assert.equal((await r.renew(0)).status, 200);
  const old = await r.join(r.people[0]);
  assert.equal(old.status, 400);
  assert.match(old.error, /yenilendi/);
  assert.equal((await r.post('key:0:1', c.makeKey(r.id, 0, c.inviteToken(r.token, 0), r.people[0].sk))).status, 400);
  assert.equal((await r.post('key:1:1', c.makeKey(r.id, 1, c.inviteToken(r.token, 1, 1), r.people[1].sk))).status, 400); // yenilenmemiş davet
  assert.equal((await r.join(r.people[0], 1)).status, 200);
  assert.equal((await r.draw(r.people[1])).status, 200);
  assert.equal((await r.renew(2)).status, 400);
  for (const f of ['inv:0:10', 'inv:0:0', 'inv:0', 'shuf:1:1', 'key:0:1:1', 'inv:9:1']) assert.equal((await r.post(f, { key: 'x' })).status, 400, f);
});

test('yenileme ile ilk karıştırma aynı anda gelirse yalnızca biri yazılır', async () => {
  for (const first of ['inv', 'shuf']) {
    const inner = memoryStore();
    let hold = null; // sunucu durumu okuduktan sonra, yazmadan önce araya girilir
    const r = await setup({ ...inner, add: async (...a) => { if (hold && a[1].startsWith(first === 'inv' ? 'shuf' : 'inv')) await hold; return inner.add(...a); } });
    for (const p of r.people) await r.join(p);
    const s = await r.state();
    const a = c.makeRenewal(r.id, s, 2, r.token), b = c.makeShuffle(r.id, s, 0, r.people[0].sk, r.people[0].seed);
    const [fast, slow] = first === 'inv' ? [a, b] : [b, a];
    let go; hold = new Promise((ok) => { go = ok; });
    const late = r.post(slow.field, slow.value);
    await new Promise((ok) => setTimeout(ok, 60));
    assert.equal((await r.post(fast.field, fast.value)).status, 200);
    go();
    assert.equal((await late).status, 409);
    replay(r.id, await r.state());
  }
});

test('açık kurulum: şifresiz açılır, adres ve şifre denemesi sınırlıdır', async () => {
  const fresh = () => make(c.newRoom({ names: NAMES, couples: [] }), 1000);
  const closed = server();
  assert.equal((await closed.send({ create: fresh() })).status, 403);
  const open = server({ openCreate: true });
  assert.deepEqual(await (await open.h.GET(new Request('http://x/?setup'))).json(), { create: 'open' });
  assert.deepEqual(await (await closed.h.GET(new Request('http://x/?setup'))).json(), { create: 'code' });
  for (let k = 0; k < 5; k++) assert.equal((await open.send({ create: fresh() })).status, 200);
  assert.equal((await open.send({ create: fresh() })).status, 429);
  assert.equal((await open.send({ create: fresh() }, '2.2.2.2')).status, 200);
  assert.equal((await open.send({ create: { ...fresh(), code: 'kod' } })).status, 200); // şifre sınırı aşar
  for (let k = 0; k < 20; k++) await closed.send({ create: { ...fresh(), code: 'yanlis' } }, '3.3.3.3');
  assert.equal((await closed.send({ create: { ...fresh(), code: 'kod' } }, '3.3.3.3')).status, 429);
});

test('şişirilmiş veri kabul edilmez', async () => {
  const { send } = server({ openCreate: true });
  const big = make(c.newRoom({ names: NAMES, couples: [] }), 1000);
  assert.equal((await send({ create: { ...big, config: { ...big.config, fazla: 'x'.repeat(5000) } } })).status, 413);
  const r = await setup();
  assert.equal((await r.post('key:0', { ...c.makeKey(r.id, 0, c.inviteToken(r.token, 0), r.people[0].sk), fazla: 'x'.repeat(5000) })).status, 413);
});

test('en kalabalık çekiliş boyut sınırına sığar', () => {
  const room = c.newRoom({ names: Array.from({ length: 6 }, (_, i) => 'Ş'.repeat(39) + i), couples: [] });
  assert.ok(JSON.stringify(room.config).length < 3000);
  assert.ok(c.baseDeck(room.config).length * (128 * 6 + 3) < 148_000);
});
