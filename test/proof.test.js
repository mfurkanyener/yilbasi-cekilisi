import test from 'node:test';
import assert from 'node:assert/strict';
import { ristretto255 } from '@noble/curves/ed25519.js';
import * as c from '../src/core.js';
import { createHandler } from '../lib/handler.js';
import { memoryStore } from '../lib/store.js';

const P = ristretto255.Point, NAMES = ['Deniz', 'Ece', 'Mert', 'Can', 'Nur'];
async function setup() {
  const h = createHandler({ store: memoryStore(), openCreate: true, now: () => 2000 });
  const room = c.newRoom({ names: NAMES, couples: [[0, 1]] });
  const send = async (body) => { const r = await h.POST(new Request('http://x/', { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, ...(await r.json()) }; };
  const info = (v) => c.makeInfo(room.id, room.token, { drawAt: 1000, budget: 'X', giftDate: 'X', rev: 0, ...v });
  const post = (field, value) => send({ id: room.id, field, value });
  const state = async () => (await (await h.GET(new Request(`http://x/?id=${room.id}`))).json()).fields;
  const people = NAMES.map((_, i) => ({ i, sk: c.randomSecret(), seed: c.randomSecret() }));
  const open = async () => {
    assert.equal((await send({ create: { id: room.id, config: room.config, info: info() } })).status, 200);
    for (const p of people) assert.equal((await post('key:' + p.i, c.makeKey(room.id, p.i, c.inviteToken(room.token, p.i), p.sk))).status, 200);
  };
  return { ...room, send, info, post, state, people, open };
}
// Değiştirilmiş desteyi doğru biçimde yeniden imzalar; geriye yalnızca kanıt engeli kalır.
function resign(id, s, k, p, v, deck) {
  const keys = c.hash('keys', NAMES.map((_, i) => c.keyOf(s, i).pk)), prev = k ? s['shuf:' + (k - 1)].deck : c.baseDeck(s.config);
  return { ...v, deck, sig: c.sign(p.sk, 'shuf', id, k, p.i, keys, c.hash('deck', prev), c.hash('deck', deck)) };
}
const cell = (row, i) => [0, 64].map((o) => P.fromHex(row.slice(i * 128 + o, i * 128 + o + 64)));
const withCell = (row, i, [a, b]) => row.slice(0, i * 128) + a.toHex() + b.toHex() + row.slice((i + 1) * 128);

test('başkalarının sonucunu kendi hücresine toplayan deste kabul edilmez', async () => {
  const r = await setup();
  await r.open();
  for (const k of [0, 1]) {
    const s = await r.state(), p = r.people[k], m = c.makeShuffle(r.id, s, p.i, p.sk, p.seed);
    const all = (row) => NAMES.reduce((t, _, j) => t.map((x, z) => x.add(cell(row, j)[z].multiplyUnsafe(BigInt(8 ** j)))), [P.ZERO, P.ZERO]);
    const decks = {
      toplam: m.value.deck.map((row) => withCell(row, p.i, all(row))),
      kopya: m.value.deck.map((row) => withCell(row, p.i, cell(row, 4))),
      'aynı satır': m.value.deck.map(() => m.value.deck[0]),
      'yer değişimi': [m.value.deck[1], m.value.deck[0], ...m.value.deck.slice(2)],
    };
    for (const [name, deck] of Object.entries(decks)) {
      const v = resign(r.id, s, k, p, m.value, deck);
      assert.doesNotThrow(() => c.check(r.id, s, m.field, v)); // imza ve biçim doğru
      const res = await r.post(m.field, v);
      assert.deepEqual([res.status, res.error], [400, 'Karıştırma kanıtı geçersiz'], name);
    }
    assert.equal((await r.post(m.field, m.value)).status, 200); // dürüst olan geçer
  }
});

test('kanıt eksik, bozuk ya da başka bir adıma aitse kabul edilmez', async () => {
  const r = await setup();
  await r.open();
  const s = await r.state(), [p, q] = r.people, m = c.makeShuffle(r.id, s, p.i, p.sk, p.seed), other = c.makeShuffle(r.id, s, q.i, q.sk, q.seed);
  const { proof, ...bare } = m.value;
  assert.match((await r.post(m.field, bare)).error, /Sayfayı yenileyip/);
  for (let at = 5; at < proof.length; at += 64) {
    const flipped = proof.slice(0, at) + (proof[at] === '0' ? '1' : '0') + proof.slice(at + 1);
    assert.equal(c.provenShuffle(r.id, s, 0, { ...m.value, proof: flipped }), false, `${at}`);
  }
  for (const bad of [other.value.proof, proof + '00', '0'.repeat(proof.length), 'f'.repeat(proof.length), [proof], 7]) assert.equal(c.provenShuffle(r.id, s, 0, { ...m.value, proof: bad }), false);
  assert.equal(c.provenShuffle(r.id, s, 0, m.value), true);
});

test('çekiliş ve teslim en çok 2 yıl sonraya kurulabilir', async () => {
  const r = await setup(), LIMIT = 2000 + 2 * 365 * 86400e3; // denemede sunucu saati 2000
  const create = (room, v) => r.send({ create: { id: room.id, config: room.config, info: c.makeInfo(room.id, room.token, { drawAt: 1000, budget: 'X', giftDate: 'X', rev: 0, ...v }) } });
  for (const drawAt of [9e15, -9e15, -1, LIMIT + 1]) assert.match((await create(r, { drawAt })).error, /en çok 2 yıl/);
  const h = c.newRoom({ names: NAMES, couples: [], host: 0 });
  assert.match((await create(h, { openAt: LIMIT + 1 })).error, /en çok 2 yıl/);
  assert.equal((await create(h, { openAt: LIMIT })).status, 200);
  await r.open();
  assert.match((await r.post('info', r.info({ drawAt: LIMIT + 1, rev: 1 }))).error, /en çok 2 yıl/);
  assert.equal((await r.post('info', r.info({ drawAt: LIMIT, rev: 1 }))).status, 200);
});
