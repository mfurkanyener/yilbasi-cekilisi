import { Redis } from '@upstash/redis';

const TTL = 60 * 60 * 24 * 180;

export function memoryStore() {
  const rooms = new Map(), hits = new Map();
  const room = (id) => rooms.get(id) ?? rooms.set(id, new Map()).get(id);
  return {
    async keys(id) { return [...(rooms.get(id)?.keys() ?? [])]; },
    async get(id, fields) { return Object.fromEntries(fields.map((f) => [f, JSON.parse(rooms.get(id).get(f))])); },
    async add(id, field, value, absent = []) {
      if ([field, ...absent].some((f) => room(id).has(f))) return false;
      room(id).set(field, JSON.stringify(value));
      return true;
    },
    async put(id, field, value, absent = []) {
      if (absent.some((f) => room(id).has(f))) return false;
      room(id).set(field, JSON.stringify(value));
      return true;
    },
    async hit(name, seconds) {
      const old = hits.get(name), now = Date.now();
      const next = old && old.until > now ? { ...old, n: old.n + 1 } : { n: 1, until: now + seconds * 1000 };
      hits.set(name, next);
      return next.n;
    },
  };
}

// Alanı, kendisi ve "absent" alanlarının hiçbiri yokken yazar; kontrol ve yazma tek adımdır.
const ADD_UNLESS = `for i = 3, #ARGV do if redis.call('HEXISTS', KEYS[1], ARGV[i]) == 1 then return 0 end end
return redis.call('HSETNX', KEYS[1], ARGV[1], ARGV[2])`;
const PUT_UNLESS = `for i = 3, #ARGV do if redis.call('HEXISTS', KEYS[1], ARGV[i]) == 1 then return 0 end end
redis.call('HSET', KEYS[1], ARGV[1], ARGV[2])
return 1`;

export function redisStore(url, token) {
  const redis = new Redis({ url, token, automaticDeserialization: false });
  const key = (id) => `cekilis:${id}`;
  return {
    async keys(id) { return redis.hkeys(key(id)); },
    async get(id, fields) {
      const raw = await redis.hmget(key(id), ...fields);
      // Otomatik çözümleme kapalıyken istemci sürümüne göre dizi ya da nesne dönebilir.
      return Object.fromEntries(fields.map((f, i) => [f, JSON.parse(Array.isArray(raw) ? raw[i] : raw[f])]));
    },
    // HSETNX: bir hamle bir kez yazılır, sonradan değiştirilemez.
    async add(id, field, value, absent = []) {
      const text = JSON.stringify(value);
      const ok = absent.length ? Number(await redis.eval(ADD_UNLESS, [key(id)], [field, text, ...absent])) : await redis.hsetnx(key(id), field, text);
      if (ok && field === 'config') await redis.expire(key(id), TTL);
      return Boolean(ok);
    },
    async put(id, field, value, absent = []) {
      const text = JSON.stringify(value);
      if (absent.length) return Number(await redis.eval(PUT_UNLESS, [key(id)], [field, text, ...absent])) === 1;
      await redis.hset(key(id), { [field]: text });
      return true;
    },
    // Süreli sayaç: kötüye kullanım sınırı için.
    async hit(name, seconds) {
      const k = `cekilis-sayac:${name}`;
      await redis.set(k, 0, { ex: seconds, nx: true });
      return Number(await redis.incr(k));
    },
  };
}

let shared;
export function defaultStore() {
  if (shared) return shared;
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) shared = redisStore(url, token);
  else if (process.env.VERCEL) throw new Error('Redis bağlantısı eksik');
  else shared = memoryStore();
  return shared;
}
