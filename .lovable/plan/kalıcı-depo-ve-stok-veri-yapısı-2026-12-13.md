# Kalıcı depo ve stok veri yapısı

## Kapsam
- Mevcut tasarımı, 3D raf haritasını, oturum açmayı, rol yetkilerini ve stok ekleme/düşme akışlarını koru.
- Mevcut `products`, `product_prices`, `profiles` ve `user_roles` kayıtlarını silmeden yeni yapıyı eklemeli olarak kur.
- Varsayılan **Ana Depo** ve **Mutfak Deposu** ile her depoda mevcut 3D görünümle uyumlu `kuru`, `soguk`, `cikolata` raflarını oluştur.

## Veritabanı
- Birimler için `units`; depolar için `warehouses`; depo bazlı raflar için `shelves` tablolarını ekle.
- Ürünlere normalize birim bağlantısı, varsayılan raf bağlantısı ve arşiv durumu ekle; mevcut metin alanlarını geriye uyumluluk için koru.
- Partiler için `batches` (miktar ve SKT), raf bazında toplamlar için `shelf_stocks`, denetlenebilir işlem geçmişi için `stock_movements` tablolarını ekle.
- Transferler için `transfers`, sayım oturumları ve kalemleri için `inventory_counts` / `inventory_count_items` tablolarını ekle.
- Mevcut stokları Ana Depo’daki uygun raflara açılış partisi, raf stoğu ve açılış hareketi olarak taşı; ürün, fiyat, kullanıcı ve rol verilerini değiştirme.

## Yetki ve tutarlılık
- Yeni ve mevcut bütün uygulama tablolarında RLS’i doğrula; her yeni tabloya gerekli GRANT yetkilerini aynı geçişte ekle.
- Personel operasyon verilerini okuyabilsin; fiyatlar yalnızca Müdür’e açık kalsın. Stok, transfer ve sayım yazma yetkileri mevcut rol kurallarıyla sınırlı olsun.
- Stok bakiyelerini, parti miktarlarını ve hareket kayıtlarını tek işlemde güncelleyen güvenli veritabanı işlevleri kullan; negatif stok ve SKT’si geçmiş ürün çıkışı engellerini koru.
- Gizli anahtar veya yeni kimlik bilgisi ekleme; istemci yalnızca mevcut genel bağlantı yapılandırmasını kullansın.

## Uyumluluk ve doğrulama
- `src/lib/warehouse.ts` içindeki mevcut ürün kaydetme, stok değiştirme ve silme çağrılarını yeni güvenli işlevlere bağla; ekran bileşenlerini ve 3D görünümü değiştirme.
- Ürün silmeyi geçmişi koruyan arşivleme olarak sürdür; listeden kaldırma davranışı aynı kalsın.
- Türleri yeniden üret, mevcut testleri ve yeni stok/rol kuralı testlerini çalıştır, derleme günlüğünü ve veritabanı güvenlik denetimini kontrol et.
- Önizlemede gerçek oturumla ürün listesini, stok ekleme/düşmeyi ve 3D raf görünümünü doğrula.
