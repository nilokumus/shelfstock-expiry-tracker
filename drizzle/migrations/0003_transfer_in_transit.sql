ALTER TABLE public.transfers ADD COLUMN status text NOT NULL DEFAULT 'tamamlandi',
  ADD COLUMN items jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN resolved_by uuid, ADD COLUMN resolved_at timestamptz;

CREATE OR REPLACE FUNCTION public.transfer_stock(_code text, _from_shelf uuid, _to_shelf uuid, _qty numeric, _note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE fw uuid; tw uuid; t uuid; usable numeric; expired numeric; remaining numeric; r record; take numeric; its jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.is_stock_lead() THEN RAISE EXCEPTION 'Transfer yetkiniz yok'; END IF;
  IF _qty IS NULL OR _qty <= 0 THEN RAISE EXCEPTION 'Geçerli bir miktar girin (0''dan büyük).'; END IF;
  IF _from_shelf = _to_shelf THEN RAISE EXCEPTION 'Kaynak ve hedef aynı olamaz! Farklı bir depo veya raf seçin.'; END IF;
  SELECT warehouse_id INTO fw FROM public.shelves WHERE id=_from_shelf;
  SELECT warehouse_id INTO tw FROM public.shelves WHERE id=_to_shelf;
  IF fw IS NULL OR tw IS NULL THEN RAISE EXCEPTION 'Raf bulunamadı.'; END IF;
  IF fw NOT IN (SELECT public.user_warehouse_ids()) THEN RAISE EXCEPTION 'Kaynak depoya yetkiniz yok.'; END IF;
  PERFORM 1 FROM public.products WHERE code=_code AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ürün bulunamadı.'; END IF;
  SELECT COALESCE(SUM(quantity) FILTER (WHERE expiry IS NULL OR expiry >= CURRENT_DATE),0),
         COALESCE(SUM(quantity) FILTER (WHERE expiry < CURRENT_DATE),0)
    INTO usable, expired FROM public.batches WHERE product_code=_code AND shelf_id=_from_shelf;
  IF _qty > usable THEN
    IF expired > 0 AND _qty <= usable + expired THEN
      RAISE EXCEPTION 'SKT''si geçmiş partinin transferi yapılamaz! Transfer edilebilir stok: %', usable;
    END IF;
    RAISE EXCEPTION 'Yetersiz stok! Mevcut miktardan fazla transfer yapılamaz.';
  END IF;
  INSERT INTO public.transfers (product_code, from_shelf_id, to_shelf_id, quantity, note, status)
  VALUES (_code, _from_shelf, _to_shelf, _qty, _note, CASE WHEN fw=tw THEN 'tamamlandi' ELSE 'yolda' END) RETURNING id INTO t;
  remaining := _qty;
  FOR r IN SELECT * FROM public.batches WHERE product_code=_code AND shelf_id=_from_shelf AND quantity>0
      AND (expiry IS NULL OR expiry >= CURRENT_DATE) ORDER BY expiry NULLS LAST, created_at FOR UPDATE
  LOOP
    EXIT WHEN remaining <= 0;
    take := LEAST(r.quantity, remaining);
    UPDATE public.batches SET quantity = quantity - take WHERE id = r.id;
    INSERT INTO public.stock_movements (product_code, batch_id, shelf_id, quantity, movement_type, transfer_id, note)
    VALUES (_code, r.id, _from_shelf, -take, 'transfer_cikis', t, _note);
    IF fw = tw THEN PERFORM public._add_stock(_code, _to_shelf, take, r.expiry, 'transfer_giris', t, NULL, _note);
    ELSE its := its || jsonb_build_object('qty', take, 'expiry', r.expiry); END IF;
    remaining := remaining - take;
  END LOOP;
  UPDATE public.transfers SET items = its WHERE id = t;
  RETURN t;
END $$;

CREATE OR REPLACE FUNCTION public.resolve_transfer(_transfer uuid, _accept boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE tr record; tw uuid; i jsonb;
BEGIN
  IF NOT public.is_stock_lead() THEN RAISE EXCEPTION 'Transferi yalnızca Depo Sorumlusu veya Müdür teslim alabilir/reddedebilir.'; END IF;
  SELECT * INTO tr FROM public.transfers WHERE id=_transfer FOR UPDATE;
  IF tr IS NULL THEN RAISE EXCEPTION 'Transfer bulunamadı.'; END IF;
  IF tr.status <> 'yolda' THEN RAISE EXCEPTION 'Bu transfer zaten sonuçlandırılmış.'; END IF;
  SELECT warehouse_id INTO tw FROM public.shelves WHERE id=tr.to_shelf_id;
  IF tw NOT IN (SELECT public.user_warehouse_ids()) THEN RAISE EXCEPTION 'Hedef depoya yetkiniz yok.'; END IF;
  FOR i IN SELECT * FROM jsonb_array_elements(tr.items) LOOP
    PERFORM public._add_stock(tr.product_code, CASE WHEN _accept THEN tr.to_shelf_id ELSE tr.from_shelf_id END,
      (i->>'qty')::numeric, NULLIF(i->>'expiry','')::date, CASE WHEN _accept THEN 'transfer_giris' ELSE 'transfer_iade' END, tr.id, NULL, tr.note);
  END LOOP;
  UPDATE public.transfers SET status = CASE WHEN _accept THEN 'teslim_alindi' ELSE 'reddedildi' END,
    resolved_by = auth.uid(), resolved_at = now() WHERE id=_transfer;
END $$;
REVOKE EXECUTE ON FUNCTION public.resolve_transfer(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.resolve_transfer(uuid, boolean) TO authenticated;