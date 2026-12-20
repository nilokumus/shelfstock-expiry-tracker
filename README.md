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
6. Kod her değişiklikte otomatik olarak bu **GitHub** depos
