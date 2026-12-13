CREATE TABLE public.user_warehouses (
  user_id uuid NOT NULL,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, warehouse_id)
);
CREATE INDEX user_warehouses_warehouse_idx ON public.user_warehouses (warehouse_id);
GRANT SELECT, INSERT, DELETE ON public.user_warehouses TO authenticated;
GRANT ALL ON public.user_warehouses TO service_role;
ALTER TABLE public.user_warehouses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own or manager reads warehouse access" ON public.user_warehouses FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'mudur')));
CREATE POLICY "Manager grants warehouse access" ON public.user_warehouses FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'mudur')));
CREATE POLICY "Manager revokes warehouse access" ON public.user_warehouses FOR DELETE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'mudur')));

CREATE OR REPLACE FUNCTION public.user_warehouse_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.warehouses WHERE public.has_role(auth.uid(), 'mudur')
  UNION SELECT warehouse_id FROM public.user_warehouses WHERE user_id = auth.uid()
$$;
REVOKE EXECUTE ON FUNCTION public.user_warehouse_ids() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.user_warehouse_ids() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_stock_lead()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'mudur') OR public.has_role(auth.uid(), 'depo_sorumlusu')
$$;
REVOKE EXECUTE ON FUNCTION public.is_stock_lead() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_stock_lead() TO authenticated, service_role;

-- Warehouse-scoped reads
DROP POLICY "Staff read warehouses" ON public.warehouses;
CREATE POLICY "Authorized staff read warehouses" ON public.warehouses FOR SELECT TO authenticated
  USING (id IN (select public.user_warehouse_ids()));
DROP POLICY "Staff read shelves" ON public.shelves;
CREATE POLICY "Authorized staff read shelves" ON public.shelves FOR SELECT TO authenticated
  USING (warehouse_id IN (select public.user_warehouse_ids()));
DROP POLICY "Staff read shelf stocks" ON public.shelf_stocks;
CREATE POLICY "Authorized staff read shelf stocks" ON public.shelf_stocks FOR SELECT TO authenticated
  USING (shelf_id IN (SELECT s.id FROM public.shelves s WHERE s.warehouse_id IN (select public.user_warehouse_ids())));
DROP POLICY "Staff read batches" ON public.batches;
CREATE POLICY "Authorized staff read batches" ON public.batches FOR SELECT TO authenticated
  USING (shelf_id IN (SELECT s.id FROM public.shelves s WHERE s.warehouse_id IN (select public.user_warehouse_ids())));

-- History: leads see all, others only their own
DROP POLICY "Staff read movements" ON public.stock_movements;
CREATE POLICY "Leads all, others own movements" ON public.stock_movements FOR SELECT TO authenticated
  USING ((select public.is_stock_lead()) OR created_by = (select auth.uid()));
DROP POLICY "Staff read transfers" ON public.transfers;
CREATE POLICY "Leads all, others own transfers" ON public.transfers FOR SELECT TO authenticated
  USING ((select public.is_stock_lead()) OR created_by = (select auth.uid()));
DROP POLICY "Staff read counts" ON public.inventory_counts;
CREATE POLICY "Leads all, others own counts" ON public.inventory_counts FOR SELECT TO authenticated
  USING ((select public.is_stock_lead()) OR created_by = (select auth.uid()));
DROP POLICY "Staff read count items" ON public.inventory_count_items;
CREATE POLICY "Leads read count items" ON public.inventory_count_items FOR SELECT TO authenticated
  USING ((select public.is_stock_lead()));
CREATE INDEX IF NOT EXISTS stock_movements_created_by_idx ON public.stock_movements (created_by, created_at DESC);
CREATE INDEX IF NOT EXISTS transfers_created_by_idx ON public.transfers (created_by);
CREATE INDEX IF NOT EXISTS inventory_counts_created_by_idx ON public.inventory_counts (created_by);

-- Products: manager only adds
DROP POLICY "Manager and warehouse add products" ON public.products;
CREATE POLICY "Manager adds products" ON public.products FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'mudur')));

-- Warehouse-aware stock change
CREATE OR REPLACE FUNCTION public.adjust_stock_in(_code text, _warehouse uuid, _delta numeric)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.products%ROWTYPE; shelf uuid; avail numeric; remaining numeric; r record; take numeric;
BEGIN
  IF _delta > 0 AND NOT public.is_stock_lead() THEN RAISE EXCEPTION 'Stok ekleme yetkiniz yok'; END IF;
  IF _delta < 0 AND NOT (public.is_stock_lead() OR public.has_role(auth.uid(), 'pastane_sefi')) THEN
    RAISE EXCEPTION 'Stok düşme yetkiniz yok';
  END IF;
  IF _warehouse NOT IN (SELECT public.user_warehouse_ids()) THEN RAISE EXCEPTION 'Bu depoya yetkiniz yok.'; END IF;
  SELECT * INTO p FROM public.products WHERE code = _code AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ürün bulunamadı.'; END IF;
  IF _delta > 0 THEN
    SELECT id INTO shelf FROM public.shelves WHERE warehouse_id = _warehouse AND zone = p.shelf ORDER BY created_at LIMIT 1;
    IF shelf IS NULL THEN RAISE EXCEPTION 'Depo uyumsuzluğu! Bu ürün seçilen depoda saklanamaz.'; END IF;
    PERFORM public._add_stock(_code, shelf, _delta, p.expiry, 'giris');
  ELSIF _delta < 0 THEN
    SELECT COALESCE(SUM(b.quantity),0) INTO avail FROM public.batches b JOIN public.shelves s ON s.id=b.shelf_id
      WHERE b.product_code=_code AND s.warehouse_id=_warehouse;
    IF avail < -_delta THEN RAISE EXCEPTION 'Yetersiz stok! Mevcut miktardan fazla çıkış yapılamaz.'; END IF;
    remaining := -_delta;
    FOR r IN SELECT b.shelf_id, SUM(b.quantity) q, MIN(b.expiry) e FROM public.batches b JOIN public.shelves s ON s.id=b.shelf_id
      WHERE b.product_code=_code AND s.warehouse_id=_warehouse AND b.quantity>0 GROUP BY b.shelf_id ORDER BY MIN(b.expiry) NULLS LAST
    LOOP
      EXIT WHEN remaining <= 0;
      take := LEAST(r.q, remaining);
      PERFORM public._remove_stock(_code, r.shelf_id, take, 'cikis', false);
      remaining := remaining - take;
    END LOOP;
  END IF;
  PERFORM public._sync_product_stock(_code);
  RETURN (SELECT COALESCE(SUM(b.quantity),0) FROM public.batches b JOIN public.shelves s ON s.id=b.shelf_id
    WHERE b.product_code=_code AND s.warehouse_id=_warehouse);
END $$;
REVOKE EXECUTE ON FUNCTION public.adjust_stock_in(text, uuid, numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.adjust_stock_in(text, uuid, numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.adjust_stock(_code text, _delta numeric)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.products%ROWTYPE;
BEGIN
  IF _delta > 0 AND NOT public.is_stock_lead() THEN RAISE EXCEPTION 'Stok ekleme yetkiniz yok'; END IF;
  IF _delta < 0 AND NOT (public.is_stock_lead() OR public.has_role(auth.uid(), 'pastane_sefi')) THEN
    RAISE EXCEPTION 'Stok düşme yetkiniz yok';
  END IF;
  SELECT * INTO p FROM public.products WHERE code = _code AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ürün bulunamadı.'; END IF;
  IF _delta < 0 AND p.expiry IS NOT NULL AND p.expiry < CURRENT_DATE THEN RAISE EXCEPTION 'SKT''si geçmiş ürünün çıkışı yapılamaz!'; END IF;
  IF _delta < 0 AND p.stock + _delta < 0 THEN RAISE EXCEPTION 'Yetersiz stok! Mevcut miktardan fazla çıkış yapılamaz.'; END IF;
  IF _delta > 0 THEN PERFORM public._add_stock(_code, COALESCE(p.shelf_id, public._default_shelf(p.shelf)), _delta, p.expiry, 'giris');
  ELSIF _delta < 0 THEN PERFORM public._remove_stock(_code, NULL, -_delta, 'cikis', false);
  END IF;
  RETURN public._sync_product_stock(_code);
END $$;

CREATE OR REPLACE FUNCTION public.transfer_stock(_code text, _from_shelf uuid, _to_shelf uuid, _qty numeric, _note text DEFAULT NULL::text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.products%ROWTYPE; dest_zone text; req text; t uuid;
BEGIN
  IF NOT public.is_stock_lead() THEN RAISE EXCEPTION 'Transfer yetkiniz yok'; END IF;
  IF EXISTS (SELECT 1 FROM public.shelves WHERE id IN (_from_shelf, _to_shelf) AND warehouse_id NOT IN (SELECT public.user_warehouse_ids())) THEN
    RAISE EXCEPTION 'Bu depoya yetkiniz yok.';
  END IF;
  IF _qty IS NULL OR _qty <= 0 THEN RAISE EXCEPTION 'Geçerli bir miktar girin (0''dan büyük).'; END IF;
  IF _from_shelf = _to_shelf THEN RAISE EXCEPTION 'Kaynak ve hedef raf aynı olamaz.'; END IF;
  SELECT * INTO p FROM public.products WHERE code = _code AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ürün bulunamadı.'; END IF;
  SELECT zone INTO dest_zone FROM public.shelves WHERE id = _to_shelf;
  IF dest_zone IS NULL THEN RAISE EXCEPTION 'Hedef raf bulunamadı.'; END IF;
  req := public._zone_for_category(p.category);
  IF req IS NOT NULL AND req <> dest_zone THEN RAISE EXCEPTION 'Depo uyumsuzluğu! Bu ürün seçilen depoda saklanamaz.'; END IF;
  INSERT INTO public.transfers (product_code, from_shelf_id, to_shelf_id, quantity, note)
  VALUES (_code, _from_shelf, _to_shelf, _qty, _note) RETURNING id INTO t;
  PERFORM public._remove_stock(_code, _from_shelf, _qty, 'transfer_cikis', true, t, NULL, _note, _to_shelf);
  PERFORM public._sync_product_stock(_code);
  RETURN t;
END $$;

CREATE OR REPLACE FUNCTION public.start_inventory_count(_warehouse uuid, _note text DEFAULT NULL::text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c uuid;
BEGIN
  IF NOT public.is_stock_lead() THEN RAISE EXCEPTION 'Sayım yetkiniz yok'; END IF;
  IF _warehouse NOT IN (SELECT public.user_warehouse_ids()) THEN RAISE EXCEPTION 'Bu depoya yetkiniz yok.'; END IF;
  INSERT INTO public.inventory_counts (warehouse_id, note) VALUES (_warehouse, _note) RETURNING id INTO c;
  INSERT INTO public.inventory_count_items (count_id, product_code, shelf_id, expected)
  SELECT c, ss.product_code, ss.shelf_id, ss.quantity
  FROM public.shelf_stocks ss JOIN public.shelves s ON s.id = ss.shelf_id
  JOIN public.products p ON p.code = ss.product_code
  WHERE s.warehouse_id = _warehouse AND p.archived_at IS NULL;
  RETURN c;
END $$;

CREATE OR REPLACE FUNCTION public.complete_inventory_count(_count uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; cur numeric; diff numeric;
BEGIN
  IF NOT public.has_role(auth.uid(), 'mudur') THEN RAISE EXCEPTION 'Sayımı yalnızca Müdür onaylayabilir.'; END IF;
  PERFORM 1 FROM public.inventory_counts WHERE id = _count AND status = 'acik' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Açık sayım bulunamadı.'; END IF;
  FOR r IN SELECT i.*, p.expiry AS p_expiry FROM public.inventory_count_items i
    JOIN public.products p ON p.code = i.product_code WHERE i.count_id = _count AND i.counted IS NOT NULL
  LOOP
    SELECT COALESCE(SUM(quantity), 0) INTO cur FROM public.batches WHERE shelf_id = r.shelf_id AND product_code = r.product_code;
    diff := r.counted - cur;
    IF diff > 0 THEN PERFORM public._add_stock(r.product_code, r.shelf_id, diff, r.p_expiry, 'sayim', NULL, _count);
    ELSIF diff < 0 THEN PERFORM public._remove_stock(r.product_code, r.shelf_id, -diff, 'sayim', true, NULL, _count);
    END IF;
    PERFORM public._sync_product_stock(r.product_code);
  END LOOP;
  UPDATE public.inventory_counts SET status = 'tamamlandi', completed_at = now() WHERE id = _count;
END $$;

-- Signup: profile, Stajyer role, default warehouse
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''), COALESCE(NEW.email, ''))
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'stajyer') ON CONFLICT (user_id) DO NOTHING;
  INSERT INTO public.user_warehouses (user_id, warehouse_id)
  SELECT NEW.id, id FROM public.warehouses WHERE is_default ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();