# Sayım onayı ve değiştirilemez işlem geçmişi

## Sayım akışı
- Mevcut sayım ekranındaki otomatik fark hesabını koru; farkı olan her ürün için zorunlu düzeltme nedeni alanı ekle.
- “Sayımı Onaya Gönder” adımıyla sayımı `onay_bekliyor` durumuna al; eksik nedenleri hem ekranda hem veritabanında engelle.
- Onay bekleyen sayımları salt okunur göster; bu aşamada stok değiştirme.
- Yalnızca Müdür onayladığında farkları stoğa işle ve her farkı sayım düzeltme hareketi olarak kaydet.

## Denetim geçmişi
- Stok hareketlerinde kullanıcı, tarih-saat, depo, raf, ürün, tür ve miktar bilgilerini göster.
- Veritabanında hareketlerin güncellenmesini ve silinmesini yetki kontrolleri ve tetikleyiciyle engelle.
- Geçmişe ürün, işlem türü, depo ve başlangıç/bitiş tarihi filtreleri ekle; mevcut rol görünürlüğünü koru.

## Doğrulama
- Fark ve zorunlu neden kurallarına birim testleri ekle.
- Sayımı onaya gönderme, onay öncesi stoğun değişmemesi ve Müdür onayı sonrası hareket oluşumunu kontrol et.
- Hareket güncelleme/silme engelini ve geçmiş filtrelerini doğrula; mevcut tasarım, 3D raflar ve rolleri değiştirme.
