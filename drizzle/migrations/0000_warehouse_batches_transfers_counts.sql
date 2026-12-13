
-- Units
CREATE TABLE public.units (
  code text PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.units TO authenticated;
GRANT ALL ON public.units TO service_role;
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read units" ON public.units FOR SELECT TO authenticated USING (true);
CREATE POLICY "Manager adds units" ON public.units FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'mudur')));
CREATE POLICY "Manager edits units" ON public.units FOR UPDATE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'mudur'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'mudur')));
CREATE POLICY "Manager deletes units" ON public.units FOR DELETE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'mudur')));

INSERT INTO public.units (code, name) VALUES ('kg','Kilogram'),('L','Litre'),('Litre','Litre'),('Paket','Paket'),('adet','Adet')
ON CONFLICT DO NOTHING;
INSERT INTO public.units (code, name) SELECT DISTINCT unit, unit FROM public.products ON CONFLICT DO NOTHING;

ALTER TABLE public.products
  ADD CONSTRAINT products_unit_fkey FOREIGN KEY (unit) REFERENCES public.units(code) ON UPDATE CASCADE;
CREATE INDEX products_unit_idx ON public.products (unit);

-- Warehouses
CREATE TABLE public.warehouses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX warehouses_one_default ON public.warehouses (is_default) WHERE is_default;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.warehouses TO authenticated;
GRANT ALL ON public.warehouses TO service_role;
ALTER TABLE public.warehouses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read warehouses" ON public.warehouses FOR SELECT TO authenticated USING (true);
CREATE POLICY "Manager adds warehouses" ON public.warehouses FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'mudur')));
CREATE POLICY "Manager edits warehouses" ON public.warehouses FOR UPDATE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'mudur'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'mudur')));
CREATE POLICY "Manager deletes warehouses" ON public.warehouses FOR DELETE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'mudur')));

INSERT INTO public.warehouses (name, is_default) VALUES ('Ana Depo', true), ('Mutfak Deposu', false);

-- Shelves
CREATE TABLE public.shelves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  zone text NOT NULL CHECK (zone IN ('kuru','soguk','cikolata')),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (warehouse_id, name)
);
CREATE INDEX shelves_warehouse_zone_idx ON public.shelves (warehouse_id, zone);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shelves TO authenticated;
GRANT ALL ON public.shelves TO service_role;
ALTER TABLE public.shelves ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read shelves" ON public.shelves FOR SELECT TO authenticated USING (true);
CREATE POLICY "Manager adds shelves" ON public.shelves FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'mudur')));
CREATE POLICY "Manager edits shelves" ON public.shelves FOR UPDATE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'mudur'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'mudur')));
CREATE POLICY "Manager deletes shelves" ON public.shelves FOR DELETE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'mudur')));

INSERT INTO public.shelves (warehouse_id, zone, name)
SELECT w.id, z.zone, z.name FROM public.warehouses w
CROSS JOIN (VALUES ('kuru','Kuru Gıda Rafı'),('soguk','Soğuk Hava Deposu'),('cikolata','Çikolata & Sos Bölümü')) AS z(zone, name);

-- Products: default shelf + archive
ALTER TABLE public.products
  ADD COLUMN shelf_id uuid REFERENCES public.shelves(id) ON DELETE SET NULL,
  ADD COLUMN archived_at timestamptz;
CREATE INDEX products_shelf_id_idx ON public.products (shelf_id);

-- Batches
CREATE TABLE public.batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_code text NOT NULL REFERENCES public.products(code) ON UPDATE CASCADE ON DELETE CASCADE,
  shelf_id uuid NOT NULL REFERENCES public.shelves(id) ON DELETE RESTRICT,
  lot_no text,
  quantity numeric NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  expiry date,
  received_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX batches_product_expiry_idx ON public.batches (product_code, expiry);
CREATE INDEX batches_shelf_product_idx ON public.batches (shelf_id, product_code);
GRANT SELECT ON public.batches TO authenticated;
GRANT ALL ON public.batches TO service_role;
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read batches" ON public.batches FOR SELECT TO authenticated USING (true);

-- Shelf stocks
CREATE TABLE public.shelf_stocks (
  shelf_id uuid NOT NULL REFERENCES public.shelves(id) ON DELETE RESTRICT,
  product_code text NOT NULL REFERENCES public.products(code) ON UPDATE CASCADE ON DELETE CASCADE,
  quantity numeric NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shelf_id, product_code)
);
CREATE INDEX shelf_stocks_product_idx ON public.shelf_stocks (product_code);
GRANT SELECT ON public.shelf_stocks TO authenticated;
GRANT ALL ON public.shelf_stocks TO service_role;
ALTER TABLE public.shelf_stocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read shelf stocks" ON public.shelf_stocks FOR SELECT TO authenticated USING (true);

-- Transfers
CREATE TABLE public.transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_code text NOT NULL REFERENCES public.products(code) ON UPDATE CASCADE,
  from_shelf_id uuid NOT NULL REFERENCES public.shelves(id),
  to_shelf_id uuid NOT NULL REFERENCES public.shelves(id),
  quantity numeric NOT NULL CHECK (quantity > 0),
  note text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (from_shelf_id <> to_shelf_id)
);
CREATE INDEX transfers_product_idx ON public.transfers (product_code, created_at DESC);
CREATE INDEX transfers_from_idx ON public.transfers (from_shelf_id);
CREATE INDEX transfers_to_idx ON public.transfers (to_shelf_id);
GRANT SELECT ON public.transfers TO authenticated;
GRANT ALL ON public.transfers TO service_role;
ALTER TABLE public.transfers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read transfers" ON public.transfers FOR SELECT TO authenticated USING (true);

-- Inventory counts
CREATE TABLE public.inventory_counts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id),
  status text NOT NULL DEFAULT 'acik' CHECK (status IN ('acik','tamamlandi')),
  note text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX inventory_counts_warehouse_idx ON public.inventory_counts (warehouse_id, created_at DESC);
GRANT SELECT ON public.inventory_counts TO authenticated;
GRANT ALL ON public.inventory_counts TO service_role;
ALTER TABLE public.inventory_counts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read counts" ON public.inventory_counts FOR SELECT TO authenticated USING (true);

CREATE TABLE public.inventory_count_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  count_id uuid NOT NULL REFERENCES public.inventory_counts(id) ON DELETE CASCADE,
  product_code text NOT NULL REFERENCES public.products(code) ON UPDATE CASCADE,
  shelf_id uuid NOT NULL REFERENCES public.shelves(id),
  expected numeric NOT NULL DEFAULT 0,
  counted numeric CHECK (counted >= 0),
  UNIQUE (count_id, product_code, shelf_id)
);
CREATE INDEX inventory_count_items_product_idx ON public.inventory_count_items (product_code);
CREATE INDEX inventory_count_items_shelf_idx ON public.inventory_count_items (shelf_id);
GRANT SELECT ON public.inventory_count_items TO authenticated;
GRANT INSERT (count_id, product_code, shelf_id, counted), UPDATE (counted) ON public.inventory_count_items TO authenticated;
GRANT ALL ON public.inventory_count_items TO service_role;
ALTER TABLE public.inventory_count_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read count items" ON public.inventory_count_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "Counters add items to open counts" ON public.inventory_count_items FOR INSERT TO authenticated
  WITH CHECK (((SELECT public.has_role((SELECT auth.uid()), 'mudur')) OR (SELECT public.has_role((SELECT auth.uid()), 'depo_sorumlusu')))
    AND count_id IN (SELECT id FROM public.inventory_counts WHERE status = 'acik'));
CREATE POLICY "Counters edit open counts" ON public.inventory_count_items FOR UPDATE TO authenticated
  USING (((SELECT public.has_role((SELECT auth.uid()), 'mudur')) OR (SELECT public.has_role((SELECT auth.uid()), 'depo_sorumlusu')))
    AND count_id IN (SELECT id FROM public.inventory_counts WHERE status = 'acik'))
  WITH CHECK (((SELECT public.has_role((SELECT auth.uid()), 'mudur')) OR (SELECT public.has_role((SELECT auth.uid()), 'depo_sorumlusu')))
    AND count_id IN (SELECT id FROM public.inventory_counts WHERE status = 'acik'));

-- Stock movements
CREATE TABLE public.stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_code text NOT NULL REFERENCES public.products(code) ON UPDATE CASCADE,
  batch_id uuid REFERENCES public.batches(id) ON DELETE SET NULL,
  shelf_id uuid NOT NULL REFERENCES public.shelves(id),
  quantity numeric NOT NULL,
  movement_type text NOT NULL CHECK (movement_type IN ('acilis','giris','cikis','transfer_cikis','transfer_giris','sayim','duzeltme')),
  transfer_id uuid REFERENCES public.transfers(id),
  count_id uuid REFERENCES public.inventory_counts(id),
  note text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stock_movements_product_idx ON public.stock_movements (product_code, created_at DESC);
CREATE INDEX stock_movements_batch_idx ON public.stock_movements (batch_id);
CREATE INDEX stock_movements_shelf_idx ON public.stock_movements (shelf_id);
CREATE INDEX stock_movements_transfer_idx ON public.stock_movements (transfer_id);
CREATE INDEX stock_movements_count_idx ON public.stock_movements (count_id);
CREATE INDEX stock_movements_created_week_idx ON public.stock_movements (created_at DESC);
GRANT SELECT ON public.stock_movements TO authenticated;
GRANT ALL ON public.stock_movements TO service_role;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read movements" ON public.stock_movements FOR SELECT TO authenticated USING (true);

-- Shelf stock maintenance from batches
CREATE OR REPLACE FUNCTION public._refresh_shelf_stock(_shelf uuid, _code text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s numeric;
BEGIN
  SELECT COALESCE(SUM(quantity), 0) INTO s FROM public.batches WHERE shelf_id = _shelf AND product_code = _code;
  IF s > 0 AND EXISTS (SELECT 1 FROM public.products WHERE code = _code) THEN
    INSERT INTO public.shelf_stocks (shelf_id, product_code, quantity, updated_at) VALUES (_shelf, _code, s, now())
    ON CONFLICT (shelf_id, product_code) DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = now();
  ELSE
    DELETE FROM public.shelf_stocks WHERE shelf_id = _shelf AND product_code = _code;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public._batches_refresh_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP IN ('UPDATE','DELETE') THEN PERFORM public._refresh_shelf_stock(OLD.shelf_id, OLD.product_code); END IF;
  IF TG_OP IN ('INSERT','UPDATE') THEN PERFORM public._refresh_shelf_stock(NEW.shelf_id, NEW.product_code); END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER batches_refresh_shelf_stock AFTER INSERT OR UPDATE OR DELETE ON public.batches
FOR EACH ROW EXECUTE FUNCTION public._batches_refresh_trigger();

-- Default shelf lookup in Ana Depo
CREATE OR REPLACE FUNCTION public._default_shelf(_zone text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id FROM public.shelves s JOIN public.warehouses w ON w.id = s.warehouse_id
  WHERE w.is_default AND s.zone = _zone ORDER BY s.created_at LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public._zone_for_category(_category text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE _category
    WHEN 'Süt Ürünü' THEN 'soguk' WHEN 'Yumurta' THEN 'soguk' WHEN 'Peynir' THEN 'soguk' WHEN 'Soğuk Zincir' THEN 'soguk'
    WHEN 'Çikolata' THEN 'cikolata' WHEN 'Kakao' THEN 'cikolata' WHEN 'Sos' THEN 'cikolata' WHEN 'Çikolata & Sos' THEN 'cikolata'
    WHEN 'Un' THEN 'kuru' WHEN 'Şeker' THEN 'kuru' WHEN 'Maya' THEN 'kuru' WHEN 'Nişasta' THEN 'kuru' WHEN 'Kuru Gıda' THEN 'kuru'
    ELSE NULL END
$$;

-- Backfill existing products into Ana Depo
UPDATE public.products SET shelf_id = public._default_shelf(shelf);
INSERT INTO public.batches (product_code, shelf_id, quantity, expiry)
SELECT code, shelf_id, stock, expiry FROM public.products WHERE stock > 0 AND shelf_id IS NOT NULL;
INSERT INTO public.stock_movements (product_code, batch_id, shelf_id, quantity, movement_type, note, created_by)
SELECT b.product_code, b.id, b.shelf_id, b.quantity, 'acilis', 'Mevcut stok aktarımı', NULL FROM public.batches b;

-- Internal stock helpers
CREATE OR REPLACE FUNCTION public._sync_product_stock(_code text)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s numeric;
BEGIN
  SELECT COALESCE(SUM(quantity), 0) INTO s FROM public.batches WHERE product_code = _code;
  PERFORM set_config('app.stock_sync', 'on', true);
  UPDATE public.products SET stock = s, updated_at = now() WHERE code = _code;
  PERFORM set_config('app.stock_sync', 'off', true);
  RETURN s;
END $$;

CREATE OR REPLACE FUNCTION public._add_stock(_code text, _shelf uuid, _qty numeric, _expiry date, _type text,
  _transfer uuid DEFAULT NULL, _count uuid DEFAULT NULL, _note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b uuid;
BEGIN
  IF _qty <= 0 THEN RETURN NULL; END IF;
  SELECT id INTO b FROM public.batches
  WHERE product_code = _code AND shelf_id = _shelf AND expiry IS NOT DISTINCT FROM _expiry AND lot_no IS NULL
  ORDER BY created_at LIMIT 1 FOR UPDATE;
  IF b IS NULL THEN
    INSERT INTO public.batches (product_code, shelf_id, quantity, expiry) VALUES (_code, _shelf, _qty, _expiry) RETURNING id INTO b;
  ELSE
    UPDATE public.batches SET quantity = quantity + _qty WHERE id = b;
  END IF;
  INSERT INTO public.stock_movements (product_code, batch_id, shelf_id, quantity, movement_type, transfer_id, count_id, note)
  VALUES (_code, b, _shelf, _qty, _type, _transfer, _count, _note);
  RETURN b;
END $$;

CREATE OR REPLACE FUNCTION public._remove_stock(_code text, _shelf uuid, _qty numeric, _type text, _allow_expired boolean,
  _transfer uuid DEFAULT NULL, _count uuid DEFAULT NULL, _note text DEFAULT NULL, _dest_shelf uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE remaining numeric := _qty; r record; take numeric; avail numeric;
BEGIN
  SELECT COALESCE(SUM(quantity), 0) INTO avail FROM public.batches
  WHERE product_code = _code AND (_shelf IS NULL OR shelf_id = _shelf);
  IF avail < _qty THEN RAISE EXCEPTION 'Yetersiz stok! Mevcut miktardan fazla çıkış yapılamaz.'; END IF;
  FOR r IN SELECT * FROM public.batches
    WHERE product_code = _code AND (_shelf IS NULL OR shelf_id = _shelf) AND quantity > 0
    ORDER BY expiry NULLS LAST, created_at FOR UPDATE
  LOOP
    EXIT WHEN remaining <= 0;
    IF NOT _allow_expired AND r.expiry IS NOT NULL AND r.expiry < CURRENT_DATE THEN
      RAISE EXCEPTION 'SKT''si geçmiş ürünün çıkışı yapılamaz!';
    END IF;
    take := LEAST(r.quantity, remaining);
    UPDATE public.batches SET quantity = quantity - take WHERE id = r.id;
    INSERT INTO public.stock_movements (product_code, batch_id, shelf_id, quantity, movement_type, transfer_id, count_id, note)
    VALUES (_code, r.id, r.shelf_id, -take, _type, _transfer, _count, _note);
    IF _dest_shelf IS NOT NULL THEN
      PERFORM public._add_stock(_code, _dest_shelf, take, r.expiry, 'transfer_giris', _transfer, NULL, _note);
    END IF;
    remaining := remaining - take;
  END LOOP;
END $$;

-- Keep products.shelf_id aligned with products.shelf
CREATE OR REPLACE FUNCTION public._products_set_shelf_id()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.shelf IS DISTINCT FROM OLD.shelf OR NEW.shelf_id IS NULL THEN
    NEW.shelf_id := public._default_shelf(NEW.shelf);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER products_set_shelf_id BEFORE INSERT OR UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public._products_set_shelf_id();

-- Direct product edits (form) become batches + movements
CREATE OR REPLACE FUNCTION public._products_stock_sync()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE diff numeric;
BEGIN
  IF COALESCE(current_setting('app.stock_sync', true), 'off') = 'on' THEN RETURN NULL; END IF;
  IF NEW.shelf_id IS NULL THEN RETURN NULL; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.stock > 0 THEN PERFORM public._add_stock(NEW.code, NEW.shelf_id, NEW.stock, NEW.expiry, 'acilis'); END IF;
  ELSE
    IF OLD.shelf_id IS NOT NULL AND NEW.shelf_id IS DISTINCT FROM OLD.shelf_id THEN
      UPDATE public.batches SET shelf_id = NEW.shelf_id WHERE product_code = NEW.code AND shelf_id = OLD.shelf_id;
    END IF;
    IF NEW.expiry IS DISTINCT FROM OLD.expiry THEN
      UPDATE public.batches SET expiry = NEW.expiry WHERE product_code = NEW.code AND expiry IS NOT DISTINCT FROM OLD.expiry;
    END IF;
    diff := NEW.stock - (SELECT COALESCE(SUM(quantity), 0) FROM public.batches WHERE product_code = NEW.code);
    IF diff > 0 THEN PERFORM public._add_stock(NEW.code, NEW.shelf_id, diff, NEW.expiry, 'duzeltme');
    ELSIF diff < 0 THEN PERFORM public._remove_stock(NEW.code, NULL, -diff, 'duzeltme', true);
    END IF;
  END IF;
  PERFORM public._sync_product_stock(NEW.code);
  RETURN NULL;
END $$;
CREATE TRIGGER products_stock_sync AFTER INSERT OR UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public._products_stock_sync();

-- Public RPC: quick stock change (same rules/messages as before)
CREATE OR REPLACE FUNCTION public.adjust_stock(_code text, _delta numeric)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.products%ROWTYPE;
BEGIN
  IF _delta > 0 AND NOT (public.has_role(auth.uid(), 'mudur') OR public.has_role(auth.uid(), 'depo_sorumlusu')) THEN
    RAISE EXCEPTION 'Stok ekleme yetkiniz yok';
  END IF;
  IF _delta < 0 AND NOT (public.has_role(auth.uid(), 'mudur') OR public.has_role(auth.uid(), 'pastane_sefi')) THEN
    RAISE EXCEPTION 'Stok düşme yetkiniz yok';
  END IF;
  SELECT * INTO p FROM public.products WHERE code = _code AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ürün bulunamadı.'; END IF;
  IF _delta < 0 AND p.expiry IS NOT NULL AND p.expiry < CURRENT_DATE THEN
    RAISE EXCEPTION 'SKT''si geçmiş ürünün çıkışı yapılamaz!';
  END IF;
  IF _delta < 0 AND p.stock + _delta < 0 THEN
    RAISE EXCEPTION 'Yetersiz stok! Mevcut miktardan fazla çıkış yapılamaz.';
  END IF;
  IF _delta > 0 THEN
    PERFORM public._add_stock(_code, COALESCE(p.shelf_id, public._default_shelf(p.shelf)), _delta, p.expiry, 'giris');
  ELSIF _delta < 0 THEN
    PERFORM public._remove_stock(_code, NULL, -_delta, 'cikis', false);
  END IF;
  RETURN public._sync_product_stock(_code);
END $$;

-- Public RPC: transfer between shelves / warehouses
CREATE OR REPLACE FUNCTION public.transfer_stock(_code text, _from_shelf uuid, _to_shelf uuid, _qty numeric, _note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.products%ROWTYPE; dest_zone text; req text; t uuid;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'mudur') OR public.has_role(auth.uid(), 'depo_sorumlusu')) THEN
    RAISE EXCEPTION 'Transfer yetkiniz yok';
  END IF;
  IF _qty IS NULL OR _qty <= 0 THEN RAISE EXCEPTION 'Geçerli bir miktar girin (0''dan büyük).'; END IF;
  IF _from_shelf = _to_shelf THEN RAISE EXCEPTION 'Kaynak ve hedef raf aynı olamaz.'; END IF;
  SELECT * INTO p FROM public.products WHERE code = _code AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ürün bulunamadı.'; END IF;
  SELECT zone INTO dest_zone FROM public.shelves WHERE id = _to_shelf;
  IF dest_zone IS NULL THEN RAISE EXCEPTION 'Hedef raf bulunamadı.'; END IF;
  req := public._zone_for_category(p.category);
  IF req IS NOT NULL AND req <> dest_zone THEN
    RAISE EXCEPTION 'Depo uyumsuzluğu! Bu ürün seçilen depoda saklanamaz.';
  END IF;
  INSERT INTO public.transfers (product_code, from_shelf_id, to_shelf_id, quantity, note)
  VALUES (_code, _from_shelf, _to_shelf, _qty, _note) RETURNING id INTO t;
  PERFORM public._remove_stock(_code, _from_shelf, _qty, 'transfer_cikis', true, t, NULL, _note, _to_shelf);
  PERFORM public._sync_product_stock(_code);
  RETURN t;
END $$;

-- Public RPC: inventory counts
CREATE OR REPLACE FUNCTION public.start_inventory_count(_warehouse uuid, _note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c uuid;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'mudur') OR public.has_role(auth.uid(), 'depo_sorumlusu')) THEN
    RAISE EXCEPTION 'Sayım yetkiniz yok';
  END IF;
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
  IF NOT (public.has_role(auth.uid(), 'mudur') OR public.has_role(auth.uid(), 'depo_sorumlusu')) THEN
    RAISE EXCEPTION 'Sayım yetkiniz yok';
  END IF;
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

-- Function privileges
REVOKE EXECUTE ON FUNCTION public._refresh_shelf_stock(uuid, text) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._batches_refresh_trigger() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._default_shelf(text) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._sync_product_stock(text) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._add_stock(text, uuid, numeric, date, text, uuid, uuid, text) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._remove_stock(text, uuid, numeric, text, boolean, uuid, uuid, text, uuid) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._products_set_shelf_id() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._products_stock_sync() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.adjust_stock(text, numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.adjust_stock(text, numeric) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.transfer_stock(text, uuid, uuid, numeric, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.transfer_stock(text, uuid, uuid, numeric, text) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.start_inventory_count(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.start_inventory_count(uuid, text) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.complete_inventory_count(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.complete_inventory_count(uuid) TO authenticated, service_role;
