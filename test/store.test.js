import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { redisStore } from '../lib/store.js';

// Upstash REST arayüzünün kullandığımız komutlarını taklit eder.
test('redis katmanı: bir kez yazma, okuma, güncelleme', async (t) => {
  const h = new Map(); let expires = 0;
  const counts = new Map();
  const run = ([cmd, name, ...a]) => {
    switch (cmd.toLowerCase()) {
      case 'hkeys': return [...h.keys()];
      case 'hmget': return a.map((f) => h.get(f) ?? null);
      case 'hsetnx': return h.has(a[0]) ? 0 : (h.set(a[0], a[1]), 1);
      case 'hset': h.set(a[0], a[1]); return 0;
      case 'expire': expires++; return 1;
      case 'set': if (!counts.has(name)) counts.set(name, Number(a[0])); return 'OK';
      case 'incr': counts.set(name, counts.get(name) + 1); return counts.get(name);
      case 'eval': { // [1, oda, alan, değer, ...olmaması gerekenler]
        const [, , field, value, ...absent] = a;
        assert.match(name, /HEXISTS[\s\S]*HSET/);
        return absent.some((f) => h.has(f)) || (name.includes('HSETNX') && h.has(field)) ? 0 : (h.set(field, value), 1);
      }
    }
    throw new Error(cmd);
  };
  const b64 = (v) => (Array.isArray(v) ? v.map(b64) : typeof v === 'string' ? Buffer.from(v).toString('base64') : v);
  const srv = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const reply = (cmd) => ({ result: req.headers['upstash-encoding'] === 'base64' ? b64(run(cmd)) : run(cmd) });
    const data = JSON.parse(body);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(Array.isArray(data[0]) ? data.map(reply) : reply(data)));
  }).listen(0);
  t.after(() => srv.close());
  await new Promise((r) => srv.once('listening', r));
  const store = redisStore(`http://127.0.0.1:${srv.address().port}`, 'test');
  assert.deepEqual(await store.keys('a'), []);
  assert.equal(await store.add('a', 'config', { ad: 'Ece' }), true);
  assert.equal(await store.add('a', 'config', { ad: 'x' }), false);
  assert.equal(await store.put('a', 'saat', 1, ['shuf:0']), true);
  assert.equal(await store.put('a', 'saat', 2, ['config']), false);
  assert.deepEqual(await store.get('a', ['saat']), { saat: 1 });
  h.delete('saat');
  assert.equal(expires, 1);
  assert.equal(await store.add('a', 'x', 1, ['config']), false);
  assert.equal(await store.add('a', 'y', 1, ['yok']), true);
  assert.deepEqual([await store.hit('k', 60), await store.hit('k', 60), await store.hit('m', 60)], [1, 2, 1]);
  await store.put('a', 'info', { rev: 1 });
  await store.put('a', 'info', { rev: 2 });
  assert.deepEqual(await store.get('a', ['config', 'info']), { config: { ad: 'Ece' }, info: { rev: 2 } });
});
