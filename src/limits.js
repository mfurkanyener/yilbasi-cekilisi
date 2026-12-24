// Yöneticinin de katıldığı çekilişin bilinmesi gereken sınırları. Formda ve katılımcı sayfasında aynı metin görünür.
export const HOST_LIMITS = [
  'Yönetici dahil herkes yalnızca kendi zarfını görür. Bütün eşleşmeler teslim saatinde burada kendiliğinden açılır.',
  'Kendiliğinden açılabilmesi için anahtarlar çekiliş bitince sunucuda saklanır ve o saate kadar kimseye gönderilmez. Yine de siteyi kuran ve veritabanına erişebilen kişi teknik olarak daha önce okuyabilir.',
  'Teslim saati ilk kişi “Çek”e basınca kilitlenir. Sonra öne alınamaz, ertelenemez.',
  'Telefonunu kaybedene kime çıktığını yönetici de söyleyemez. Zarfını açınca ismi bir yere not al.',
  'Az kişiyle, kendi sonucunu bilen biri diğerlerini de çıkarabilir. En az 5 kişi önerilir.',
  'Yönetici davet linklerini bilir. Birinin yerine katılırsa o kişi “başka bir cihazda açılmış” uyarısını görür; bu uyarıyı gören hemen gruba haber vermeli.',
];
export const limitsHtml = `<ul class="rules">${HOST_LIMITS.map((x) => `<li>${x}</li>`).join('')}</ul>`;
