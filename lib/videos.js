// Listedeki isimleri çekilişteki kişilerle eşleştirir. Belirsizlik varsa hata verir, tahmin etmez.
const words = (s) => s.toLocaleLowerCase('tr').normalize('NFC').split(/\s+/).filter(Boolean);

export function matchVideos({ names, couples }, list) {
  const plan = Object.entries(list).map(([who, file]) => {
    const hit = names.flatMap((n, i) => (words(who).length && words(who).every((w) => words(n).includes(w)) ? [i] : []));
    if (hit.length !== 1) throw new Error(`Listedeki "${who}" çekilişte ${hit.length ? 'birden fazla kişiye uyuyor' : 'yok'}. Çekiliştekiler: ${names.join(', ')}`);
    return { i: hit[0], name: names[hit[0]], file };
  });
  if (new Set(plan.map((p) => p.i)).size !== plan.length) throw new Error('Listede aynı kişi iki kez var.');
  if (new Set(plan.map((p) => p.file)).size !== plan.length) throw new Error('Listede aynı video iki kişiye verilmiş.');
  // Çiftlerde izleme sırası çekiliş ayarından gelir; listedeki sıra farklıysa sessizce geçilmez.
  const pos = (i) => plan.findIndex((p) => p.i === i);
  for (const [a, b] of couples) {
    if ((pos(a) < 0) !== (pos(b) < 0)) throw new Error(`${names[a]} ve ${names[b]} videoları birlikte eklenmeli.`);
    if (pos(a) > pos(b)) throw new Error(`Sitede önce ${names[a]}, sonra ${names[b]} izlenir ama listede sıra ters.`);
  }
  return plan;
}
