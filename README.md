# Yılbaşı Çekilişi

**Türkçe** | [English](README.en.md)

<p align="center"><a href="https://cekilis.furkanyener.dev"><img src="docs/hazir-site.png" alt="Kurulum yapmadan kullan: cekilis.furkanyener.dev adresini aç" width="100%"></a></p>

> **Hazır siteyi kullanırsan:** Çekiliş açmak için [sitedeki](<https://cekilis.furkanyener.dev>) **Site yöneticisine yaz** düğmesiyle link istersin; her link bir çekiliş açar. İsimler ve çekiliş kaydı o sitede en çok 180 gün saklanır ve **site yöneticisi eşleşmeleri görebilir**. Bunu istemiyorsan aşağıdaki adımlarla kendi siteni kur.

<p align="center"><img src="docs/kapak.jpg" alt="Üç telefon ekranı: çekilişe kalan süre, mühürlü kırmızı zarf ve açılmış zarfta hediye alınacak kişinin adı" width="100%"></p>

Kişiye özel davet linkleriyle, belirlenen saatte açılan çevrim içi hediye çekilişi.

<p align="center">
  <img src="docs/form.jpg" alt="Çekiliş oluşturma formu: katılanlar ve birbirine çıkmayacak çift" width="24%">
  <img src="docs/sayac.jpg" alt="Geri sayım ekranı: katılanların ışıkları yanıyor, bir kişi bekleniyor" width="24%">
  <img src="docs/zarf.jpg" alt="Basılı tutunca açılan mühürlü zarf" width="24%">
  <img src="docs/sonuc.jpg" alt="Açılan zarfta hediye alınacak kişinin adı" width="24%">
</p>

<p align="center"><sub>Ekranlar uygulamanın kendisinden, isimler uydurma.</sub></p>

## Adım adım kullanım

### 1. Bilgisayarında dene
Gereken: [Node.js](https://nodejs.org) 22 ya da üstü ve Git.

```bash
git clone https://github.com/mfurkanyener/yilbasi-cekilisi.git
cd yilbasi-cekilisi
npm install
npm run dev
```

http://localhost:4173 adresini aç ve formu doldur. Bu deneme yalnızca senin bilgisayarında çalışır, durdurunca veriler silinir.

### 2. Kendi siteni yayınla
Gereken: bir [Vercel](https://vercel.com) hesabı.

1. Projeyi Vercel'e bağla:
   ```bash
   npx vercel login
   npx vercel link
   ```
2. Vercel panelinde projeni aç, **Storage** bölümünden **Upstash for Redis** ekle ve projeye bağla. `KV_REST_API_URL` ve `KV_REST_API_TOKEN` ayarlarının **Settings → Environment Variables** altında göründüğünü kontrol et.
3. Çekilişi kimin açabileceğini seç. İkisinden biri yeter:
   ```bash
   npx vercel env add SETUP_CODE --environment production   # uzun, rastgele bir şifre gir; form bunu sorar
   npx vercel env add OPEN_CREATE --environment production   # 1 yaz; herkes şifresiz açabilir
   ```
   Şifresiz kullanım bir bağlantıdan saatte 5, bütün siteden günde 200 çekilişle sınırlıdır.
4. Yayınla:
   ```bash
   npx vercel deploy --prod
   ```

Bu ayarlardan birini sonradan değiştirirsen yeniden yayınlaman gerekir.

### 3. Çekilişi oluştur
1. Sitenin ana sayfasında isimleri (3-6 kişi), birbirine çıkmayacak çiftleri ve saati yaz.
2. **Çekilişi oluştur**'a bas. Açılan sayfa yönetici sayfandır.
3. **Yönetici linkini kopyala** ve güvenli bir yere kaydet. Kaybolursa geri getirilemez, kimseyle paylaşma.

### 4. Davetleri gönder
1. Her kişinin yanındaki **Daveti kopyala**'ya bas ve yalnızca sahibine gönder.
2. Linkleri kendin açıp deneme: ışığı yakan ilk cihaz davetin sahibi olur.
3. Herkes linki Safari ya da Chrome'da açıp **ışığımı yak**'a bassın. Mesajlaşma uygulamasının içindeki tarayıcıyı ve gizli sekmeyi kullanmasınlar; katılım o tarayıcıda saklanır.
4. Yönetici sayfanda herkesin "Katıldı" olmasını bekle.

### 5. Çekilişi yapın
1. Saat gelince herkes kendi telefonundan **Çek**'e bir kez basar. Sıra önemli değil, aynı anda basılabilir.
2. Zarflar gelene kadar sayfalar açık kalsın.
3. Herkes yalnızken mührü basılı tutup zarfını açar. Zarfa aynı linkten sonra da dönülebilir.
4. Hediyeler verildikten sonra yönetici denetimi açabilir ve çekilişin hilesiz olduğu kontrol edilebilir. Önce açma, eşleşmeler görünür hale gelir.

### Sorun çıkarsa

| Ekranda | Yapılacak |
|---|---|
| Bu davet başka bir cihazda açılmış | İlk katıldığı tarayıcıdan girsin. Bulamıyorsa yönetici sayfasında **Yenile**'ye basıp yeni davetini gönder; diğerleri etkilenmez |
| Bu davet yenilendi | Yeni gönderilen linki açsın |
| Saat geldi, herkes gelmedi | Adı yazan kişi linkini açıp ışığını yaksın |
| Zarflar mühürleniyor | Adı yazan kişi sayfayı açıp açık tutsun |
| Çekiliş başladı, biri cihazını kaybetti | Davet artık yenilenemez. **Yeni çekiliş aç** ile herkese yeni link gönder |

## Yönetici de katılsın

Formda **Ben de katılıyorum**'u işaretle ve ilk sıraya kendi adını yaz. Bu seçim sonradan değişmez ve bütün katılımcılara görünür.

- Herkes, yönetici dahil, yalnızca kendi zarfını görür. Yönetici için okunabilir bir kopya hiç üretilmez.
- Yönetici kendi ışığını, yönetici sayfasındaki **Kendi davetini aç** ile yakar.
- Bütün eşleşmeler ve denetim, belirlenen teslim saatinde herkese kendiliğinden açılır.

**Bilinmesi gereken sınırlar**
- **Site sahibi:** Kendiliğinden açılabilmesi için anahtarlar çekiliş bitince sunucuda saklanır ve teslim saatine kadar kimseye gönderilmez. Yine de siteyi kuran ve veritabanına erişebilen kişi teknik olarak daha önce okuyabilir.
- **Teslim saati:** İlk kişi "Çek"e basınca kilitlenir.
- **Kaybolan telefon:** Kime çıktığını yönetici de söyleyemez. Herkes zarfını açınca ismi not almalı.
- **Küçük gruplar:** 3 kişide ya da bir çiftin olduğu 4 kişide, kendi sonucunu bilen biri diğerlerini de çıkarabilir. En az 5 kişi önerilir.
- **Davet linkleri:** Yönetici linkleri bildiği için birinin yerine katılabilir; o kişi "başka bir cihazda açılmış" uyarısını görür.

## Kurallar
Kimse kendine çıkmaz, karşılıklı hediyeleşme olmaz, çiftler birbirine çıkmaz.
Örneğin beş kişi ve bir çiftle 12 geçerli eşleşme kalır; hepsinin olasılığı eşittir.

## Nasıl adil kalıyor
- Tüm geçerli eşleşmeler şifrelenir ve her katılımcı kendi cihazında karıştırır. Tek bir dürüst karıştırma sonucu rastgele yapmaya yeter.
- Bir sonucu yalnızca sahibi ve yönetici okuyabilir. Sunucu yalnızca şifreli kayıt tutar. Yönetici de katılıyorsa kurallar farklıdır: [Yönetici de katılsın](#yönetici-de-katılsın).
- Her karıştırma, sırayı ele vermeyen bir doğruluk kanıtı taşır (Terelius-Wikström). Kanıtı tutmayan deste kaydedilmez; cihazlar da zarf payını göndermeden önce kanıtları denetler.
- Hamleler imzalıdır, bir kez yazılır ve değiştirilemez. Saat kilidini sunucu uygular.
- Hediyelerden sonra yönetici denetimi açar; ondan önce kimse anahtarını paylaşamaz. Herkes anahtarını açarsa çekiliş baştan oynatılıp denetlenir.

Sınırlar: Hatalı gönderilen bir zarf payı çekiliş anında değil, sondaki denetimde yakalanır. Yönetici davet linklerini bildiği ve yenileyebildiği için birinin yerine katılabilir; bu durumda gerçek kişi "başka cihazda açılmış" ya da "davet yenilendi" uyarısını görür. Site kodunu yayınlayan kişiye güvenilir.

## Komutlar
- `npm run dev` yerel sunucu (http://localhost:4173, veriler bellekte)
- `npm test` testler
- `SETUP_CODE=... node scripts/create-room.js <site> <tarih> <cekilis.json>` formu kullanmadan çekiliş açar (`cekilis.ornek.json` dosyasına bak)
- `npm run deneme` Deniz ve Ece'nin telefonlarını yan yana gösteren deneme (http://localhost:4188)

## Müzik ve kişiye özel video

- Müzik `src/music.js` içinde üretilir ("Jingle Bells", telifi dolmuş beste). Tarayıcı sesi ilk dokunuşa kadar engelleyebilir; o zaman ilk dokunuşta başlar.
- Zarf bir kez açılıp kapatılınca, o kişi için video varsa zarfın altında "Size bir hediye var" bölümü çıkar; yoksa hiçbir şey görünmez. Video ekranında zarf ve isim bulunmaz.
- Çiftlerde önce ilk yazılan kişinin videosu izlenir (Deniz, sonra Ece). İkincinin videosu, birincininki sonuna kadar oynayınca kendiliğinden açılır; "Onu izledik, videomu aç" düğmesi yedek yoldur.
- Kimin videosu hangisi: `videolar/liste.json` (`videolar/liste.ornek.json` dosyasını kopyalayıp düzenle, videoları aynı klasöre koy). Hepsini eklemek: `node scripts/video.js` çalıştır ve yönetici sayfasının adresini kopyala, ardından `npx vercel deploy --prod`. Betik macOS'ta denendi. Kişiler isimle eşleşir; bir şey tutmazsa hiçbir dosya değişmez.
- Videolar `public/v` altında durur, git'e girmez. Bu klasör silinip yayınlanırsa videolar siteden de kalkar. Adresi bilen herkes videoyu açabilir; adres davet anahtarından türediği için tahmin edilemez.
- Yeni çekiliş açılırsa ya da bir davet yenilenirse adresler değişir, videoların yeniden eklenmesi gerekir.

## Lisans
MIT. Kriptografi bağımsız bir denetimden geçmedi; arkadaş arası çekilişler için düşünülmüştür.
