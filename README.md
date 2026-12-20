# Pastane Depo Yönetim Sistemi

**Grup:** Dört Dilim
**Ders:** CENG 409 Sistem Analizi ve Tasarımı — Dönem Projesi (2026-2027)
**Ekip:** Sinem Şanlı · Havin Ebru Savaş · Ayşenil Okumuş · Furkan Küçük

🔗 **Canlı uygulama:** https://shelfstock-expiry-tracker.lovable.app

Bir pastanenin Ana Depo ve Mutfak deposundaki malzemeleri; parti, raf ve son kullanma tarihiyle takip eden, birçok cihazda açılan bir depo ve stok yönetim uygulaması.

---

## Çözdüğümüz problem

Pastanede her gün taze üretim yapılıyor; krema, süt ve maya gibi ürünler çabuk bozuluyor ve malzeme iki depo arasında taşınıyor. Bu yüzden kimin ne aldığı karışıyor, tarihi geçen ürün fark edilmiyor, sayımda fark çıkıyor ve malzeme üretimin ortasında bitebiliyor. Uygulamamız bu karışıklığı tek bir sistemde topluyor.

## Kapsam

**Kapsam içinde**
- Giriş ve 4 rol (stajyer, pastane şefi, depo sorumlusu, müdür); depo bazlı yetki
- Ürün arama ve ürün kartı (raf ve partiler)
- Stok girişi ve çıkışı (parti, raf ve son kullanma tarihi ile; çıkışta önce tarihi en yakın parti düşer)
- Ana Depo ↔ Mutfak transferi (“Yolda” takibi, teslim alma ve reddetme)
- Kritik stok ve son kullanma tarihi uyarıları
- Müdür onaylı sayım
- Silinemez işlem geçmişi ve açıklamalı düzeltme kaydı

**Kapsam dışında:** barkod okutma, tedarikçiden satın alma, muhasebe/ERP bağlantısı, mağazada uygulama yayını, çevrimdışı çalışma, gerçek işletme verisi (örnek pastane verisi kullanıldı).

## Roller ve yetkiler

| Rol | Yetki |
|---|---|
| Stajyer | Ürünleri arar ve görüntüler; stok değiştiremez |
| Pastane şefi | Yalnızca üretim için stok çıkışı yapar |
| Depo sorumlusu | Stok girişi, çıkışı, transfer ve sayım yapar |
| Müdür | Sayımı onaylar, rol ve depo yetkisi verir, fiyatları görür |

Yetkiler yalnızca ekranda değil, veritabanında da (RLS) uygulanır.

## Test hesapları

Her rol için bir demo hesap vardır:

- `mudur@pastane.demo` (müdür)
- `depo@pastane.demo` (depo sorumlusu)
- `sef@pastane.demo` (pastane şefi)
- `stajyer@pastane.demo` (stajyer)

> Şifreler güvenlik gereği bu dosyada yer almaz; öğretim elemanına ayrıca iletilir.

## Geliştirme yolu (Alternatif 1)

1. Gereksinimleri ve senaryoları belirledik (16 senaryo: normal, alternatif, kötü durum).
2. Analizimizi yapay zekâya anlattık; Lovable’a verilen prompt metinlerini yapay zekâlar (Claude, Gemini, ChatGPT) yazdı, biz kontrol ettik.
3. Arayüzü **Lovable** ile geliştirdik.
4. Veritabanı, kullanıcı girişi ve güvenlik kuralları için **Supabase** (Lovable Cloud) kullandık.
5. Her adımı canlı linkte elle test ettik.
6. Kod her değişiklikte otomatik olarak bu **GitHub** deposuna gönderildi.
7. Uygulama Vercel yerine eşdeğer olan **Lovable yayın servisi** ile yayınlandı.
8. Canlı linki farklı cihazlarda ve 4 rolle test ettik.

## Teknolojiler

- **Arayüz:** React + TypeScript (Vite), Lovable ile geliştirildi
- **Veritabanı ve kimlik doğrulama:** Supabase (Lovable Cloud) — PostgreSQL, Auth, RLS
- **Kod deposu:** GitHub
- **Yayın:** Lovable yayın servisi

## Veri modeli

Toplam 14 tablo vardır ve hepsinde RLS (satır düzeyi güvenlik) açıktır. Ana tablolar:

- `warehouses` (depolar) → 1 depoda çok raf
- `shelves` (raflar) → 1 rafta çok parti
- `products` (ürünler) → 1 ürünün çok partisi
- `batches` (partiler: miktar ve son kullanma tarihi)
- `stock_movements` (silinemez hareket geçmişi), `transfers`, `inventory_counts`, `inventory_count_items`, `user_roles`, `user_warehouses`, `profiles`, `units`, `shelf_stocks`, `product_prices` (yalnızca müdür)

Veritabanının koruduğu kurallar: stok eksiye düşmez, aynı anda son ürünü yalnızca bir kişi alabilir, son kullanma tarihi geçmiş parti çıkarılamaz ve depoya alınamaz, adet ürünlerde kesirli miktar girilemez, işlem geçmişi değiştirilemez, ürün silinmez arşivlenir.

## Güvenlik

- Uygulamada yalnızca yayınlanabilir (publishable) anahtar bulunur; tam yetkili gizli anahtar kodda ve bu depoda yoktur.
- 14 tablonun hepsinde RLS ve rol kuralları vardır.
- Yapay zekâya gerçek şifre ya da kişisel veri verilmedi; yalnızca demo hesaplar ve örnek veri kullanıldı.
- Yapay zekânın silme (DELETE, DROP) içeren planları onaylanmadı.

## Testler

Canlı linkte, farklı cihazlarda ve 4 rolle **24 test** yapıldı (hocanın istediği en az 8). Her testin beklenen ve gerçekleşen sonucu proje raporunda yer alır. Örnekler:

- Stokta 55 kg varken 999 kg çıkış → “Yetersiz stok!” uyarısı, stok değişmedi
- İki cihazdan aynı anda son çikolatayı isteme → yalnızca biri kaydedildi
- Mutfak’a gelen transferi reddetme → ürün Ana Depo’ya döndü, “Transfer iadesi” kaydı oluştu
- Stajyerin stok değiştirmeye çalışması → engellendi

İlk testlerde bulunan 8 hata düzeltildi ve 20.12.2026’da canlıda yeniden test edildi; hepsi geçti.

## Ekip

| Öğrenci No | Ad Soyad |
|---|---|
| 23255045 | Sinem Şanlı |
| 24255002 | Havin Ebru Savaş |
| 24255048 | Ayşenil Okumuş |
| 24255012 | Furkan Küçük |
