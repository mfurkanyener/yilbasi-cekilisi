import { timingSafeEqual, createHash } from 'node:crypto';
import { check, checkConfig, hosted, inviteRev, keyField, provenShuffle, verify } from '../src/core.js';

// Açık kurulumda bir adresten saatte, bütün siteden günde açılabilecek çekiliş; saatte denenebilecek şifre.
const PER_HOUR = 5, PER_DAY = 200, CODES_PER_HOUR = 20;
const MAX_AHEAD = 2 * 365 * 86400e3; // çekiliş ve teslim en çok 2 yıl sonraya kurulabilir
const size = (v) => JSON.stringify(v ?? null).length;

const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const fail = (error, status = 400) => json({ error }, status);
const validId = (id) => /^[0-9a-f]{24}$/.test(id ?? '');
const digest = (s) => createHash('sha256').update(String(s)).digest();

export function createHandler({ store, setupCode, openCreate = false, now = Date.now }) {
  const load = async (id) => {
    const keys = await store.keys(id);
    return keys.length ? store.get(id, keys) : null;
  };

  // Aşırı büyük ya da küçük sayılar tarih olarak gösterilemez ve ekranı bozar.
  const badDate = (v) => [v.drawAt, v.openAt ?? v.drawAt].some((t) => t < 0 || t > now() + MAX_AHEAD);
  const DATE_ERROR = 'Tarih en çok 2 yıl sonrası olabilir';

  async function GET(request) {
    const q = new URL(request.url).searchParams;
    if (q.has('setup')) return json({ create: openCreate ? 'open' : 'code' });
    const id = q.get('id');
    if (!validId(id)) return fail('Geçersiz link', 404);
    const have = new Set((q.get('have') ?? '').split(','));
    const keys = await store.keys(id);
    if (!keys.includes('config')) return fail('Bu çekiliş bulunamadı', 404);
    let missing = keys.filter((k) => k === 'info' || !have.has(k));
    // Yöneticinin de katıldığı çekilişte bırakılan anahtarlar teslim saatine kadar hiçbir istekte gönderilmez.
    if (missing.some((k) => k.startsWith('open:'))) {
      const base = await store.get(id, ['config', 'info']);
      if (hosted(base) && !(now() >= base.info.openAt)) missing = missing.filter((k) => !k.startsWith('open:'));
    }
    return json({ now: now(), fields: missing.length ? await store.get(id, missing) : {} });
  }

  async function create({ id, config, info, code, prev, prevSig }, who) {
    if (!validId(id)) return fail('Geçersiz oda');
    if (size(config) > 3000 || size(info) > 1000) return fail('Veri çok büyük', 413);
    // Sayaç şifreye bakılmadan artar; yoksa sınırı aşan biri doğru şifreyi bulana dek denerdi.
    if (code && (await store.hit(`sifre:${who}`, 3600)) > CODES_PER_HOUR) return fail('Çok fazla deneme oldu. Bir saat sonra tekrar dene.', 429);
    const trusted = Boolean(setupCode) && timingSafeEqual(digest(code), digest(setupCode));
    let allowed = trusted || openCreate;
    if (!allowed && validId(prev)) {
      const old = await load(prev);
      allowed = Boolean(old) && verify(old.config.admin, prevSig, 'new-room', prev, id);
    }
    if (!allowed) return fail('Yeni çekiliş açma yetkin yok', 403);
    checkConfig(id, config);
    check(id, { config }, 'info', info);
    if (badDate(info)) return fail(DATE_ERROR);
    if (!trusted) {
      if ((await store.hit(`kisi:${who}`, 3600)) > PER_HOUR) return fail('Bu bağlantıdan çok fazla çekiliş açıldı. Bir saat sonra tekrar dene.', 429);
      if ((await store.hit('site', 86400)) > PER_DAY) return fail('Site bugünlük sınırına ulaştı. Yarın tekrar dene.', 429);
    }
    if (!(await store.add(id, 'config', config))) return fail('Bu oda zaten var', 409);
    await store.put(id, 'info', info);
    return json({ ok: true });
  }

  async function POST(request) {
    try {
      const text = await request.text();
      if (text.length > 400_000) return fail('Veri çok büyük', 413);
      const body = JSON.parse(text);
      if (body.create) {
        // Vercel bu başlığı kendisi yazar, ziyaretçi değiştiremez. Adresin kendisi saklanmaz.
        const ip = request.headers.get('x-real-ip') ?? 'yerel';
        return await create(body.create, digest(ip).toString('hex').slice(0, 24));
      }

      const { id, field, value } = body;
      if (!validId(id) || typeof field !== 'string') return fail('Geçersiz istek');
      const state = await load(id);
      if (!state?.config || !state.info) return fail('Bu çekiliş bulunamadı', 404);
      if (size(value) > (field.startsWith('shuf:') ? 200_000 : 3000)) return fail('Veri çok büyük', 413);
      if (field !== 'info' && state[field]) return fail('Bu adım zaten kayıtlı', 409);
      check(id, state, field, value);

      if (field === 'info') {
        if (badDate(value)) return fail(DATE_ERROR);
        if (value.rev !== state.info.rev + 1) return fail('Bilgiler bu arada değişmiş, tekrar dene', 409);
        if (state['shuf:0'] && value.drawAt !== state.info.drawAt) return fail('Çekiliş başladı, saat artık değiştirilemez');
        if (state['shuf:0'] && value.openAt !== state.info.openAt) return fail('Çekiliş başladı, teslim saati artık değiştirilemez');
        // Saat değişikliği ile ilk karıştırma aynı anda gelirse yalnızca biri geçer.
        const moved = value.drawAt !== state.info.drawAt || value.openAt !== state.info.openAt;
        return (await store.put(id, field, value, moved ? ['shuf:0'] : [])) ? json({ ok: true }) : fail('Çekiliş başladı, saat artık değiştirilemez');
      }
      if (field.startsWith('shuf:') && now() < state.info.drawAt) return fail('Çekiliş saati henüz gelmedi', 425);
      if (field.startsWith('shuf:')) {
        if (!value.proof) return fail('Site güncellendi. Sayfayı yenileyip tekrar dene.');
        if (!provenShuffle(id, state, Number(field.slice(5)), value)) return fail('Karıştırma kanıtı geçersiz');
      }
      const people = state.config.names.map((_, i) => i);
      const [kind, num] = field.split(':');
      // Zarflar ancak bütün anahtarlar bırakılınca açılır; böylece teslim saatinde eksik kimse kalmaz.
      if (kind === 'share' && hosted(state) && !state['open:' + num]) return fail('Önce anahtar bırakılmalı');
      if (kind === 'key' && field !== keyField(state, Number(num))) return fail('Bu davet yenilendi, yöneticiden yeni linkini iste');
      // Yenileme ile ilk karıştırma aynı anda gelirse yalnızca biri yazılır; deste hep geçerli anahtarlarla kurulur.
      const absent = kind === 'inv' ? ['shuf:0'] : field === 'shuf:0' ? people.map((i) => `inv:${i}:${inviteRev(state, i) + 1}`) : [];
      return (await store.add(id, field, value, absent)) ? json({ ok: true }) : fail('Bu adım zaten kayıtlı', 409);
    } catch (e) {
      return fail(e instanceof Error ? e.message : 'Beklenmeyen hata');
    }
  }
  return { GET, POST };
}
