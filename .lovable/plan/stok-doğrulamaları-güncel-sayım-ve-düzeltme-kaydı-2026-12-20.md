# Stok doğrulamaları, güncel sayım ve düzeltme kaydı

## Plan
1. Stok girişinde geçmiş SKT'yi; giriş, çıkış ve transferde `adet` için kesirli miktarı hem ekranda hem işlevlerde reddet. Bugünün SKT'si ve diğer birimlerde kesirli miktar geçerli kalır.
2. Açık sayımın beklenen değerlerini güncel raf stoğuyla yenile. Gönderme sırasında ürünleri kilitleyip yeniden hesapla; farkta açıklama zorunlu kalır. Onay bekleyen sayımın bekleneni sabit kalır. Mevcut `complete_inventory_count` yalnızca Müdür onayında farkı işler ve `sayim_duzeltme` hareketini oluşturur; bunu koru.
3. Müdür/Depo Sorumlusu, yetkili depodaki son 24 saatlik giriş/çıkışı seçerek açıklamalı ters kayıt oluşturabilsin. Orijinal parti, raf, miktar ve SKT korunur; eski hareket değiştirilmez. Bir hareketin ikinci kez terslenmesini engelle. Girişin terslenmesinde orijinal partide yeterli kullanılabilir stok yoksa işlemi reddet; başka partiden düşme.
4. Mevcut görünümü, rolleri, RLS politikalarını ve geçmişin değiştirilemezlik tetikleyicisini koru. Hiçbir tablo veya veri silinmez. Yeni bağlantı sütunu eski kaydı değiştirmek yerine yeni düzeltmenin hangi harekete ait olduğunu belirtir.
5. Kuralları küçük testlerle ve ekran kontrolleriyle doğrula. Gerçek stokları test amacıyla değiştirme.

## İncelemede doğrulananlar
- 14 uygulama tablosunda RLS açık.
- `stock_in`, `stock_out`, `transfer_stock` rol ve depo kontrollerini yapıyor; yeni tarih/tam sayı kontrolleri bu kontroller kaldırılmadan eklenecek.
- Bir açık sayım mevcut. `submit_inventory_count` şu anda başlangıçta alınan beklenen miktarı kullanıyor.
- `complete_inventory_count` Müdür kontrolünü, açıklama zorunluluğunu ve düzeltme hareketlerini zaten içeriyor.
- Stok hareketlerinin UPDATE/DELETE işlemlerini engelleyen tetikleyici mevcut.

## Veritabanı komutları
Aşağıdaki komutlar mevcut işlevlere yalnızca belirtilen kontrolleri ekler. Metin işaretlerinden biri bulunamazsa değişiklik hata vererek durur; mevcut işlevler sessizce bozulmaz.

```sql
DO $patch$
DECLARE f text; sig text; marker text :=
  'IF NOT FOUND THEN RAISE EXCEPTION ''Ürün bulunamadı.''; END IF;';
  guard text := $guard$
  IF EXISTS (SELECT 1 FROM public.products WHERE code=_code
    AND lower(btrim(unit))='adet') AND _qty <> trunc(_qty) THEN
    RAISE EXCEPTION 'Adet ürünlerde tam sayı girin';
  END IF;
$guard$;
BEGIN
  FOREACH sig IN ARRAY ARRAY[
    'public.stock_in(text,uuid,numeric,date,text)',
    'public.stock_out(text,uuid,numeric,text)',
    'public.transfer_stock(text,uuid,uuid,numeric,text)'
  ] LOOP
    f := pg_get_functiondef(sig::regprocedure);
    IF strpos(f,marker)=0 THEN RAISE EXCEPTION 'Ürün kontrolü bulunamadı: %',sig; END IF;
    f := replace(f,marker,marker || guard);
    IF sig LIKE 'public.stock_in(%' THEN
      f := replace(f,marker,marker || $expiry$
      IF _expiry < CURRENT_DATE THEN
        RAISE EXCEPTION 'Son kullanma tarihi geçmiş ürün depoya alınamaz.';
      END IF;
$expiry$);
    END IF;
    EXECUTE f;
  END LOOP;
END $patch$;

CREATE OR REPLACE FUNCTION public.refresh_inventory_count(_count uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE c public.inventory_counts%ROWTYPE;
BEGIN
  IF NOT public.is_stock_lead() THEN RAISE EXCEPTION 'Sayım yetkiniz yok.'; END IF;
  SELECT * INTO c FROM public.inventory_counts WHERE id=_count FOR UPDATE;
  IF NOT FOUND OR c.status <> 'acik' THEN RAISE EXCEPTION 'Açık sayım bulunamadı.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.user_warehouse_ids() w WHERE w=c.warehouse_id)
    THEN RAISE EXCEPTION 'Bu depoya yetkiniz yok.'; END IF;
  PERFORM p.code FROM public.products p
    WHERE p.code IN (SELECT product_code FROM public.inventory_count_items WHERE count_id=_count)
    OR p.code IN (SELECT ss.product_code FROM public.shelf_stocks ss
      JOIN public.shelves s ON s.id=ss.shelf_id WHERE s.warehouse_id=c.warehouse_id)
    ORDER BY p.code FOR UPDATE;
  PERFORM id FROM public.inventory_count_items WHERE count_id=_count ORDER BY id FOR UPDATE;
  INSERT INTO public.inventory_count_items(count_id,product_code,shelf_id,expected)
    SELECT _count,ss.product_code,ss.shelf_id,ss.quantity
    FROM public.shelf_stocks ss JOIN public.shelves s ON s.id=ss.shelf_id
    JOIN public.products p ON p.code=ss.product_code
    WHERE s.warehouse_id=c.warehouse_id AND p.archived_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.inventory_count_items i
        WHERE i.count_id=_count AND i.product_code=ss.product_code AND i.shelf_id=ss.shelf_id);
  UPDATE public.inventory_count_items i SET expected=COALESCE((
    SELECT ss.quantity FROM public.shelf_stocks ss
    WHERE ss.shelf_id=i.shelf_id AND ss.product_code=i.product_code),0)
    WHERE i.count_id=_count;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.refresh_inventory_count(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.refresh_inventory_count(uuid) TO authenticated;

DO $patch$
DECLARE f text; marker text := '  IF EXISTS (';
BEGIN
  f := pg_get_functiondef('public.submit_inventory_count(uuid)'::regprocedure);
  IF strpos(f,marker)=0 THEN RAISE EXCEPTION 'Sayım kontrolü bulunamadı'; END IF;
  EXECUTE replace(f,marker,'  PERFORM public.refresh_inventory_count(_count);' || chr(10) || marker);
END $patch$;

-- Yalnızca halen açık sayımların beklenen değerlerini yenile;
-- sayılan miktarları, açıklamaları ve gerçek stoğu değiştirme.
UPDATE public.inventory_count_items i SET expected=COALESCE((
  SELECT ss.quantity FROM public.shelf_stocks ss
  WHERE ss.shelf_id=i.shelf_id AND ss.product_code=i.product_code),0)
WHERE i.count_id IN (SELECT id FROM public.inventory_counts WHERE status='acik');

ALTER TABLE public.stock_movements ADD COLUMN correction_of uuid
  REFERENCES public.stock_movements(id);
CREATE UNIQUE INDEX stock_movements_correction_of_idx
  ON public.stock_movements(correction_of) WHERE correction_of IS NOT NULL;

CREATE OR REPLACE FUNCTION public.correct_stock_movement(_movement uuid,_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE m public.stock_movements%ROWTYPE; b public.batches%ROWTYPE;
  wh uuid; result uuid;
BEGIN
  IF NOT public.is_stock_lead() THEN RAISE EXCEPTION 'Düzeltme kaydı oluşturma yetkiniz yok.'; END IF;
  IF NULLIF(btrim(_reason),'') IS NULL THEN RAISE EXCEPTION 'Düzeltme açıklaması zorunludur.'; END IF;
  SELECT * INTO m FROM public.stock_movements WHERE id=_movement;
  IF NOT FOUND THEN RAISE EXCEPTION 'Hareket bulunamadı.'; END IF;
  PERFORM code FROM public.products WHERE code=m.product_code FOR UPDATE;
  SELECT * INTO m FROM public.stock_movements WHERE id=_movement FOR UPDATE;
  IF m.movement_type NOT IN ('giris','cikis') OR m.quantity=0 THEN
    RAISE EXCEPTION 'Yalnızca giriş veya çıkış kaydı düzeltilebilir.'; END IF;
  IF m.created_at < now()-interval '24 hours' OR m.created_at > now() THEN
    RAISE EXCEPTION 'Yalnızca son 24 saatteki kayıtlar düzeltilebilir.'; END IF;
  SELECT warehouse_id INTO wh FROM public.shelves WHERE id=m.shelf_id;
  IF NOT EXISTS (SELECT 1 FROM public.user_warehouse_ids() w WHERE w=wh) THEN
    RAISE EXCEPTION 'Bu depoya yetkiniz yok.'; END IF;
  IF EXISTS (SELECT 1 FROM public.stock_movements WHERE correction_of=m.id) THEN
    RAISE EXCEPTION 'Bu hareket için zaten düzeltme kaydı oluşturuldu.'; END IF;
  SELECT * INTO b FROM public.batches WHERE id=m.batch_id FOR UPDATE;
  IF NOT FOUND OR b.shelf_id<>m.shelf_id OR b.product_code<>m.product_code THEN
    RAISE EXCEPTION 'Orijinal parti bu rafta bulunamadı.'; END IF;
  IF m.quantity>0 THEN
    IF b.expiry < CURRENT_DATE THEN RAISE EXCEPTION 'SKT''si geçmiş ürünün çıkışı yapılamaz!'; END IF;
    IF b.quantity<m.quantity THEN RAISE EXCEPTION 'Yetersiz stok! Orijinal partide düzeltme için yeterli stok yok.'; END IF;
  END IF;
  UPDATE public.batches SET quantity=quantity-m.quantity WHERE id=b.id;
  INSERT INTO public.stock_movements(product_code,batch_id,shelf_id,quantity,movement_type,note,correction_of,created_by)
    VALUES(m.product_code,b.id,m.shelf_id,-m.quantity,'duzeltme',btrim(_reason),m.id,auth.uid()) RETURNING id INTO result;
  PERFORM public._sync_product_stock(m.product_code);
  RETURN result;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.correct_stock_movement(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.correct_stock_movement(uuid,text) TO authenticated;
```

## Arayüz
- İstenen hata metinleri görünür; girilen bilgiler korunur. Adet için miktar adımı 1 olur.
- Açık sayım yüklenirken raf stoğu yenilenir; gönderme başarısızsa son beklenen değerler tekrar alınırken kullanıcının miktar ve açıklamaları korunur.
- Uygun geçmiş kaydının başlığı tıklanabilir olur; açıklama penceresinde ters miktar gösterilir. Yetkisiz roller seçenek görmez. Kayıt sonrası stok ve geçmiş yenilenir.
- Şifreler, demo hesaplar, tasarım ve 3D raflar bu çalışmanın kapsamı dışındadır.
