// "Çekiliş oluştur" sayfası. Anahtarlar bu tarayıcıda üretilir; sunucuya yönetici linki hiç gitmez.
import * as core from './core.js';
import { limitsHtml } from './limits.js';

const MIN = 3, MAX = 6;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const evening = (days) => `${new Date(Date.now() + 3 * 3600e3 + days * 86400e3).toISOString().slice(0, 10)}T20:00`; // Türkiye saatiyle, o günün akşamı

export function createPage(root, { onReady }) {
  let names = Array(MIN + 1).fill(''), couples = [], needCode = false, host = false, busy = false, error = '';
  let rest = { drawAt: evening(1), openAt: evening(7), budget: '', giftDate: '', code: '' };

  const option = (n, i, chosen) => `<option value="${i}" ${i === chosen ? 'selected' : ''}>${esc(n.trim() || `${i + 1}. kişi`)}</option>`;
  const select = (k, side) => `<select data-pair="${k}" data-side="${side}" aria-label="${k + 1}. çift, ${side + 1}. kişi">${names.map((n, i) => option(n, i, couples[k][side])).join('')}</select>`;
  const tight = () => { try { return core.guessable(names.length, couples); } catch { return false; } };
  const tightText = () => (host && tight() ? 'Bu kişi ve çiftlerle, kendi sonucunu bilen biri diğerlerinin hepsini çıkarabilir. Bir kişi eklemen önerilir.' : '');
  function render(focus) {
    root.innerHTML = `<h1>Çekiliş oluştur</h1><p class="lead">Davetin varsa bu sayfayı kapatıp sana gönderilen linki aç.</p>
      <form class="form create" novalidate>
      <fieldset class="wide"><legend>Kimler katılıyor?</legend><label class="check"><input type="checkbox" data-host ${host ? 'checked' : ''}><span>Ben de katılıyorum. Sonuçları teslim saatine kadar ben dahil kimse göremesin.</span></label>${host ? '<p class="note">İlk sıraya kendi adını yaz.</p>' : ''}${names.map((n, i) => `<div class="row"><input data-name="${i}" maxlength="40" autocomplete="off" placeholder="${host && !i ? 'Senin adın' : `${i + 1}. kişinin adı`}" aria-label="${host && !i ? 'Senin adın' : `${i + 1}. kişinin adı`}" value="${esc(n)}">${names.length > MIN && !(host && !i) ? `<button type="button" class="plain" data-do="drop" data-i="${i}" aria-label="${i + 1}. kişiyi çıkar">Çıkar</button>` : ''}</div>`).join('')}
      ${names.length < MAX ? '<button type="button" class="plain" data-do="person">Kişi ekle</button>' : `<p class="note">En çok ${MAX} kişi katılabilir.</p>`}</fieldset>
      <fieldset class="wide"><legend>Birbirine çıkmasın</legend><p class="note">Örneğin aynı evde yaşayan çiftler. Boş bırakabilirsin.</p>${couples.map((_, k) => `<div class="row">${select(k, 0)}${select(k, 1)}<button type="button" class="plain" data-do="unpair" data-i="${k}" aria-label="${k + 1}. çifti çıkar">Çıkar</button></div>`).join('')}
      ${couples.length < 3 ? '<button type="button" class="plain" data-do="pair">Çift ekle</button>' : ''}</fieldset>
      <label class="wide">Çekiliş saati (Türkiye)<input type="datetime-local" name="drawAt" value="${esc(rest.drawAt)}"></label>
      <label ${host ? 'class="wide"' : ''}>Üst limit<input name="budget" maxlength="40" placeholder="500 TL" value="${esc(rest.budget)}"></label>
      ${host ? `<label class="wide">Hediye teslimi (Türkiye)<input type="datetime-local" name="openAt" value="${esc(rest.openAt)}"></label>
      <div class="wide limits"><p class="note">Bütün eşleşmeler teslim saatinde herkese kendiliğinden açılır.</p><p class="tight" role="status">${tightText()}</p><details><summary>Bilinmesi gereken sınırlar</summary>${limitsHtml}</details></div>` : `<label>Hediye teslimi<input name="giftDate" maxlength="40" placeholder="31 Aralık" value="${esc(rest.giftDate)}"></label>`}
      ${needCode ? `<label class="wide">Kurulum şifresi<input name="code" type="password" autocomplete="off" value="${esc(rest.code)}"></label>` : ''}
      <p class="warn wide" role="alert">${esc(error)}</p>
      <button class="go" ${busy ? 'disabled' : ''}>${busy ? 'Oluşturuluyor…' : 'Çekilişi oluştur'}</button></form>`;
    if (focus) root.querySelector(focus)?.focus();
  }
  const read = () => {
    names = [...root.querySelectorAll('[data-name]')].map((x) => x.value);
    root.querySelectorAll('[data-pair]').forEach((x) => { couples[x.dataset.pair][x.dataset.side] = Number(x.value); });
    for (const x of root.querySelectorAll('input[name]')) rest[x.name] = x.value;
  };
  const edits = {
    person() { names.push(''); return `[data-name="${names.length - 1}"]`; },
    drop(i) { names.splice(i, 1); couples = couples.filter((p) => !p.includes(i)).map((p) => p.map((x) => (x > i ? x - 1 : x))); },
    pair() { couples.push([0, 1]); return `[data-pair="${couples.length - 1}"]`; },
    unpair(i) { couples.splice(i, 1); },
  };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]');
    if (!b || busy) return;
    read(); error = '';
    render(edits[b.dataset.do](Number(b.dataset.i)));
  });
  root.addEventListener('change', (e) => {
    if (e.target.matches('[data-host]')) { read(); host = e.target.checked; error = ''; render('[data-host]'); }
    else if (e.target.matches('[data-pair]') && host) { read(); root.querySelector('.tight').textContent = tightText(); }
  });
  // İsim yazılınca çift listelerindeki adlar da güncellenir.
  root.addEventListener('input', (e) => {
    const i = e.target.dataset.name;
    if (i !== undefined) root.querySelectorAll(`[data-pair] option[value="${i}"]`).forEach((o) => { o.textContent = e.target.value.trim() || `${Number(i) + 1}. kişi`; });
  });

  async function submit() {
    const clean = names.map((n) => n.trim().replace(/\s+/g, ' '));
    if (clean.some((n) => !n)) throw new Error('Bütün isimleri yaz ya da boş satırları çıkar.');
    if (new Set(clean.map((n) => n.toLocaleLowerCase('tr'))).size !== clean.length) throw new Error('Aynı isim iki kez var. Soyadı ekleyerek ayır.');
    if (couples.some(([a, b]) => a === b)) throw new Error('Bir çiftte aynı kişi iki kez seçilmiş.');
    const drawAt = Date.parse(rest.drawAt + ':00+03:00');
    if (!Number.isFinite(drawAt)) throw new Error('Çekiliş saatini gir.');
    if (drawAt < Date.now()) throw new Error('Çekiliş saati geçmişte kalmış.');
    if (drawAt > Date.now() + 150 * 86400e3) throw new Error('Çekiliş en çok 150 gün sonraya kurulabilir.');
    const openAt = host ? Date.parse(rest.openAt + ':00+03:00') : undefined;
    if (host && !Number.isFinite(openAt)) throw new Error('Hediye teslim saatini gir.');
    if (host && openAt < drawAt + core.MIN_WAIT) throw new Error('Hediye teslimi çekilişten en az bir saat sonra olmalı.');
    if (host && openAt > Date.now() + 170 * 86400e3) throw new Error('Hediye teslimi en çok 170 gün sonra olabilir.');
    const room = core.newRoom({ names: clean, couples, ...(host && { host: 0 }) });
    try { core.checkConfig(room.id, room.config); } catch { throw new Error('Bu kişi ve çiftlerle kurallara uyan bir eşleşme yok. Bir kişi ekle ya da bir çifti çıkar.'); }
    const info = core.makeInfo(room.id, room.token, { drawAt, budget: rest.budget.trim() || 'X', giftDate: host ? 'X' : rest.giftDate.trim() || 'X', rev: 0, ...(host && { openAt }) });
    const res = await fetch('/api/room', { method: 'POST', body: JSON.stringify({ create: { id: room.id, config: room.config, info, ...(needCode && { code: rest.code }) } }), signal: AbortSignal.timeout(15_000) })
      .catch(() => { throw new Error('Sunucuya ulaşılamadı. İnternetini kontrol edip tekrar dene.'); });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Çekiliş oluşturulamadı.');
    onReady(`${room.id}-y-${room.token}`);
  }
  root.addEventListener('submit', async (e) => {
    e.preventDefault(); e.stopPropagation();
    if (busy) return;
    read(); busy = true; error = ''; render();
    try { await submit(); } catch (x) { error = x.message; busy = false; render(); root.querySelector('.warn').scrollIntoView({ block: 'center' }); }
  });

  render();
  fetch('/api/room?setup').then((r) => r.json()).then((r) => { if (r.create === 'code') { read(); needCode = true; render(); } }).catch(() => {});
}
