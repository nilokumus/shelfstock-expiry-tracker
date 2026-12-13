CREATE OR REPLACE FUNCTION public.stock_in(_code text, _shelf uuid, _qty numeric, _expiry date DEFAULT NULL, _note text DEFAULT NULL)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.products%ROWTYPE; s public.shelves%ROWTYPE; req text;
BEGIN
  IF NOT public.is_stock_lead() THEN RAISE EXCEPTION 'Stok girişi yetkiniz yok'; END IF;
  IF _qty IS NULL OR _qty <= 0 THEN RAISE EXCEPTION 'Geçerli bir miktar girin (0''dan büyük).'; END IF;
  SELECT * INTO s FROM public.shelves WHERE id = _shelf;
  IF NOT FOUND OR s.warehouse_id NOT IN (SELECT public.user_warehouse_ids()) THEN RAISE EXCEPTION 'Bu depoya yetkiniz yok.'; END IF;
  SELECT * INTO p FROM public.products WHERE code = _code AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ürün bulunamadı.'; END IF;
  req := COALESCE(public._zone_for_category(p.category), p.shelf);
  IF req <> s.zone THEN RAISE EXCEPTION 'Depo uyumsuzluğu! Bu ürün seçilen depoda saklanamaz.'; END IF;
  PERFORM public._add_stock(_code, _shelf, _qty, _expiry, 'giris', NULL, NULL, NULLIF(trim(_note), ''));
  PERFORM public._sync_product_stock(_code);
  RETURN (SELECT COALESCE(SUM(b.quantity),0) FROM public.batches b JOIN public.shelves x ON x.id=b.shelf_id WHERE b.product_code=_code AND x.warehouse_id=s.warehouse_id);
END $$;
REVOKE EXECUTE ON FUNCTION public.stock_in(text, uuid, numeric, date, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.stock_in(text, uuid, numeric, date, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.stock_out(_code text, _warehouse uuid, _qty numeric, _note text DEFAULT NULL)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE usable numeric; expired numeric; remaining numeric; r record; take numeric;
BEGIN
  IF NOT (public.is_stock_lead() OR public.has_role(auth.uid(), 'pastane_sefi')) THEN RAISE EXCEPTION 'Stok çıkışı yetkiniz yok'; END IF;
  IF _qty IS NULL OR _qty <= 0 THEN RAISE EXCEPTION 'Geçerli bir miktar girin (0''dan büyük).'; END IF;
  IF _warehouse NOT IN (SELECT public.user_warehouse_ids()) THEN RAISE EXCEPTION 'Bu depoya yetkiniz yok.'; END IF;
  PERFORM 1 FROM public.products WHERE code = _code AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ürün bulunamadı.'; END IF;
  SELECT COALESCE(SUM(b.quantity) FILTER (WHERE b.expiry IS NULL OR b.expiry >= CURRENT_DATE),0),
         COALESCE(SUM(b.quantity) FILTER (WHERE b.expiry < CURRENT_DATE),0)
    INTO usable, expired
    FROM public.batches b JOIN public.shelves s ON s.id=b.shelf_id WHERE b.product_code=_code AND s.warehouse_id=_warehouse;
  IF _qty > usable THEN
    IF expired > 0 AND _qty <= usable + expired THEN
      RAISE EXCEPTION 'SKT''si geçmiş ürünün çıkışı yapılamaz! Kullanılabilir stok: %', usable;
    END IF;
    RAISE EXCEPTION 'Yetersiz stok! Mevcut miktardan fazla çıkış yapılamaz.';
  END IF;
  remaining := _qty;
  FOR r IN SELECT b.* FROM public.batches b JOIN public.shelves s ON s.id=b.shelf_id
    WHERE b.product_code=_code AND s.warehouse_id=_warehouse AND b.quantity>0 AND (b.expiry IS NULL OR b.expiry >= CURRENT_DATE)
    ORDER BY b.expiry NULLS LAST, b.created_at FOR UPDATE OF b
  LOOP
    EXIT WHEN remaining <= 0;
    take := LEAST(r.quantity, remaining);
    UPDATE public.batches SET quantity = quantity - take WHERE id = r.id;
    INSERT INTO public.stock_movements (product_code, batch_id, shelf_id, quantity, movement_type, note)
    VALUES (_code, r.id, r.shelf_id, -take, 'cikis', NULLIF(trim(_note), ''));
    remaining := remaining - take;
  END LOOP;
  PERFORM public._sync_product_stock(_code);
  RETURN (SELECT COALESCE(SUM(b.quantity),0) FROM public.batches b JOIN public.shelves s ON s.id=b.shelf_id WHERE b.product_code=_code AND s.warehouse_id=_warehouse);
END $$;
REVOKE EXECUTE ON FUNCTION public.stock_out(text, uuid, numeric, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.stock_out(text, uuid, numeric, text) TO authenticated;