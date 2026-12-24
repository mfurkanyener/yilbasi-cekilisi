import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/core.js';
import { createHandler } from '../lib/handler.js';
import { memoryStore } from '../lib/store.js';

const NAMES = ['Deniz', 'Ece', 'Mert', 'Can', 'Nur'], HOUR = 3600e3, DRAW = 1000, OPEN = DRAW + 5 * HOUR;
async function setup({ store = memoryStore() } = {}) {
  const clock = { t: DRAW + 1 };
  const h = createHandler({ store, setupCode: 'kod', now: () => clock.t });
  const send = async (body) => { const r = await h.POST(new Request('http://x/', { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, ...(await r.json()) }; };
  const room = c.newRoom({ names: NAMES, couples: [[0, 1]], host: 0 });
  const info = (v) => c.makeInfo(room.id, room.token, { drawAt: DRAW, openAt: OPEN, budget: 'X', giftDate: 'X', rev: 0, ...v });
  assert.equal((await send({ create: { id: room.id, config: room.config, info: info(), code: 'kod' } })).status, 200);
  const raw = async (q = '') => (await h.GET(new Request(`http://x/?id=${room.id}${q}`))).text();
  const state = async () => JSON.parse(await raw()).fields;
  const post = (field, value) => send({ id: room.id, field, value });
  const people = NAMES.map((_, i) => ({ i, sk: c.randomSecret(), seed: c.randomSecret() }));
  const join = async () => { for (const p of people) assert.equal((await post('key:' + p.i, c.makeKey(room.id, p.i, c.inviteToken(room.token, p.i), p.sk))).status, 200); };
  const draw = async (list = people) => { for (const p of list) { const m = c.makeShuffle(room.id, await state(), p.i, p.sk, p.seed); assert.equal((await post(m.field, m.value)).status, 200); } };
  const leave = (p) => post('open:' + p.i, { sk: p.sk, seed: p.seed });
  const share = async (p) => post('share:' + p.i, c.makeShare(room.id, await state(), p.i, p.sk));
  const finish = async () => { await join(); await draw(); for (const p of people) { assert.equal((await leave(p)).status, 200); assert.equal((await share(p)).status, 200); } };
  return { ...room, clock, info, raw, state, post, people, join, draw, leave, share, finish };
}
function replay(id, fields) {
  let s = { config: fields.config };
  for (const f of c.fieldOrder(NAMES.length)) if (fields[f]) { c.check(id, s, f, fields[f]); s = { ...s, [f]: fields[f] }; }
  assert.deepEqual(Object.keys(s).sort(), Object.keys(fields).sort());
  return s;
}

test('yönetici katılınca sonuçlar teslim saatine kadar gizli kalır, sonra kendiliğinden açılır', async () => {
  const r = await setup();
  await r.finish();
  let s = replay(r.id, await r.state());
  const own = r.people.map((p) => c.myResult(s, p.i, p.sk)); // herkes kendi zarfını açabilir
  assert.equal(new Set(own).size, NAMES.length);
  assert.throws(() => c.adminResults(s, r.token)); // yönetici linkiyle okunacak kopya yok
  for (const p of r.people) assert.equal(s['share:' + p.i].admin, null);
  // Saatten önce hiçbir istek biçimi anahtarı göstermez.
  for (const t of [DRAW + 1, OPEN - 1]) for (const q of ['', '&have=config,info', '&have=open:0', '&have=']) {
    r.clock.t = t;
    const text = await r.raw(q);
    assert.ok(!text.includes('open:') && r.people.every((p) => !text.includes(p.sk) && !text.includes(p.seed)));
  }
  r.clock.t = OPEN;
  s = replay(r.id, await r.state());
  assert.ok(c.allOpened(s));
  assert.deepEqual(c.audit(s), own);
  assert.deepEqual(c.openResults(s), own);
});

test('teslim saati ilk çekişten sonra değişmez; yönetici sonuçları erken açamaz', async () => {
  const r = await setup();
  assert.equal((await r.post('info', r.info({ openAt: OPEN + HOUR, rev: 1 }))).status, 200); // çekilişten önce serbest
  assert.equal((await r.post('info', r.info({ openAt: DRAW + 10, rev: 2 }))).status, 400); // çekilişe çok yakın
  assert.equal((await r.post('info', r.info({ openAt: undefined, rev: 2 }))).status, 400);
  await r.join();
  await r.draw(r.people.slice(0, 1));
  for (const openAt of [OPEN, OPEN + 2 * HOUR]) assert.equal((await r.post('info', r.info({ openAt, rev: 2 }))).status, 400);
  assert.equal((await r.post('info', r.info({ openAt: OPEN + HOUR, budget: '500 TL', rev: 2 }))).status, 200); // diğer bilgiler değişebilir
  await r.draw(r.people.slice(1));
  for (const p of r.people) { await r.leave(p); await r.share(p); }
  assert.equal((await r.post('release', c.makeRelease(r.id, r.token))).status, 400);
});

test('saat değişikliği ile ilk karıştırma aynı anda gelirse saat değişmez', async () => {
  const store = memoryStore(), put = store.put;
  const r = await setup({ store });
  await r.join();
  const [p] = r.people, m = c.makeShuffle(r.id, await r.state(), p.i, p.sk, p.seed);
  store.put = async (...a) => { store.put = put; assert.equal((await r.post(m.field, m.value)).status, 200); return put(...a); };
  assert.equal((await r.post('info', r.info({ openAt: DRAW + HOUR, rev: 1 }))).status, 400);
  assert.equal((await r.state()).info.openAt, OPEN);
});

test('anahtar bırakılmadan zarf tamamlanmaz; yanlış ya da erken anahtar kabul edilmez', async () => {
  const r = await setup();
  await r.join();
  assert.equal((await r.leave(r.people[0])).status, 400); // herkes çekmeden bırakılmaz
  await r.draw();
  assert.equal((await r.share(r.people[0])).status, 400);
  assert.equal((await r.post('open:0', { sk: r.people[1].sk, seed: r.people[1].seed })).status, 400);
  assert.equal((await r.leave(r.people[0])).status, 200);
  assert.equal((await r.post('open:0', { sk: r.people[0].sk, seed: c.randomSecret() })).status, 409); // sonradan değişmez
  const value = c.makeShare(r.id, await r.state(), 0, r.people[0].sk);
  assert.equal((await r.post('share:0', { ...value, admin: '0'.repeat(128) })).status, 400); // yöneticiye kopya eklenemez
  assert.equal((await r.post('share:0', value)).status, 200);
});

test('katılan yönetici oda kimliğine bağlıdır; eski tür çekilişe yeni kurallar karışmaz', () => {
  const room = c.newRoom({ names: NAMES, couples: [], host: 0 });
  c.checkConfig(room.id, room.config);
  const { host, ...rest } = room.config;
  assert.throws(() => c.checkConfig(room.id, rest));
  assert.throws(() => c.checkConfig(room.id, { ...room.config, host: 1 }));
  for (const bad of [9, -1, '0', null]) { const x = { ...room.config, host: bad }; assert.throws(() => c.checkConfig(c.roomId(x), x)); }
  const old = c.newRoom({ names: NAMES, couples: [] }), info = (v) => c.makeInfo(old.id, old.token, { drawAt: DRAW, budget: 'X', giftDate: 'X', rev: 0, ...v });
  assert.ok(!('host' in old.config));
  c.check(old.id, { config: old.config }, 'info', info());
  assert.throws(() => c.check(old.id, { config: old.config }, 'info', info({ openAt: OPEN })));
});

test('küçük grup uyarısı: kendi sonucundan diğerleri çıkarılabilen gruplar', () => {
  assert.ok(c.guessable(3) && c.guessable(4, [[0, 1]]));
  assert.ok(!c.guessable(4) && !c.guessable(5, [[0, 1]]) && !c.guessable(6, [[0, 1], [2, 3], [4, 5]]));
});
