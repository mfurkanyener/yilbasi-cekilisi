// Canlı sitede uydurma isimlerle baştan sona deneme çekilişi yapar.
// Kullanım: SETUP_CODE=... node scripts/live-check.js <site>
import assert from 'node:assert/strict';
import * as c from '../src/core.js';

const url = process.argv[2].replace(/\/$/, '') + '/api/room';
const send = async (body) => { const r = await fetch(url, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(15000) }); return { status: r.status, ...(await r.json()) }; };
const { id, config, token } = c.newRoom({ names: ['Deneme A', 'Deneme B', 'Deneme C', 'Deneme D', 'Deneme E'], couples: [[0, 1]] });
const load = async () => (await fetch(`${url}?id=${id}`, { signal: AbortSignal.timeout(15000) })).json();
const state = async () => (await load()).fields;
const post = (field, value) => send({ id, field, value });
const info = (drawAt, rev) => c.makeInfo(id, token, { drawAt, budget: 'X', giftDate: 'X', rev });
const create = (code) => send({ create: { id, config, info: info(Date.now() + 3600e3, 0), code } });

assert.equal((await create('yanlis')).status, 403);
assert.equal((await create(process.env.SETUP_CODE)).status, 200);
const people = config.names.map((_, i) => ({ i, sk: c.randomSecret() }));
const joined = await Promise.all(people.map((p) => post('key:' + p.i, c.makeKey(id, p.i, c.inviteToken(token, p.i), p.sk))));
assert.deepEqual(joined.map((x) => x.status), [200, 200, 200, 200, 200]);
const early = c.makeShuffle(id, await state(), 0, people[0].sk, c.randomSecret());
assert.equal((await post(early.field, early.value)).status, 425);
console.log('saat kilidi tuttu');
assert.equal((await post('info', info(Date.now() - 1000, 1))).status, 200);

let clashes = 0;
await Promise.all(people.map(async (p) => { // beş kişi aynı anda basar
  for (let t = 0; t < 12; t++) {
    p.seed = c.randomSecret();
    const m = c.makeShuffle(id, await state(), p.i, p.sk, p.seed);
    const r = await post(m.field, m.value);
    if (r.status === 200) return;
    assert.equal(r.status, 409, r.error);
    clashes++;
  }
  throw new Error('çekilemedi');
}));
console.log(`beş kişi aynı anda çekti (${clashes} çakışma çözüldü)`);
let s = await state();
await Promise.all(people.map(async (p) => assert.equal((await post('share:' + p.i, c.makeShare(id, s, p.i, p.sk))).status, 200)));
s = await state();
const mine = people.map((p) => c.myResult(s, p.i, p.sk));
assert.deepEqual(c.adminResults(s, token), mine);
assert.equal((await post('open:0', { sk: people[0].sk, seed: people[0].seed })).status, 400); // yönetici açmadan olmaz
assert.equal((await post('release', c.makeRelease(id, token))).status, 200);
await Promise.all(people.map((p) => post('open:' + p.i, { sk: p.sk, seed: p.seed })));
assert.deepEqual(c.audit(await state()), mine);
const d = await load();
console.log('zarflar, yönetici ekranı ve denetim aynı sonucu verdi; sunucu saat farkı', d.now - Date.now(), 'ms');
