ALTER TABLE public.inventory_count_items
  ADD COLUMN adjustment_reason text;

ALTER TABLE public.inventory_counts
  ADD COLUMN approved_by uuid;

ALTER TABLE public.inventory_counts DROP CONSTRAINT inventory_counts_status_check;
ALTER TABLE public.inventory_counts
  ADD CONSTRAINT inventory_counts_status_check CHECK (status IN ('acik', 'onay_bekliyor', 'tamamlandi'));

ALTER TABLE public.stock_movements DROP CONSTRAINT stock_movements_movement_type_check;
ALTER TABLE public.stock_movements
  ADD CONSTRAINT stock_movements_movement_type_check CHECK (movement_type IN ('giris', 'cikis', 'acilis', 'duzeltme', 'sayim', 'sayim_duzeltme', 'transfer_giris', 'transfer_cikis', 'transfer_iade'));

CREATE OR REPLACE FUNCTION public.submit_inventory_count(_count uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE c public.inventory_counts%ROWTYPE;
BEGIN
  IF NOT public.is_stock_lead() THEN RAISE EXCEPTION 'Sayım gönderme yetkiniz yok.'; END IF;
  SELECT * INTO c FROM public.inventory_counts WHERE id = _count AND status = 'acik' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Açık sayım bulunamadı.'; END IF;
  IF c.warehouse_id NOT IN (SELECT public.user_warehouse_ids()) THEN RAISE EXCEPTION 'Bu depoya yetkiniz yok.'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.inventory_count_items
    WHERE count_id = _count AND counted IS NOT NULL AND counted <> expected
      AND NULLIF(btrim(adjustment_reason), '') IS NULL
  ) THEN
    RAISE EXCEPTION 'Farkı olan her ürün için düzeltme nedeni girin.';
  END IF;
  UPDATE public.inventory_counts SET status = 'onay_bekliyor' WHERE id = _count;
END;
$$;
REVOKE ALL ON FUNCTION public.submit_inventory_count(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_inventory_count(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.complete_inventory_count(_count uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE r record; diff numeric;
BEGIN
  IF NOT public.has_role(auth.uid(), 'mudur') THEN RAISE EXCEPTION 'Sayımı yalnızca Müdür onaylayabilir.'; END IF;
  PERFORM 1 FROM public.inventory_counts WHERE id = _count AND status = 'onay_bekliyor' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Onay bekleyen sayım bulunamadı.'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.inventory_count_items
    WHERE count_id = _count AND counted IS NOT NULL AND counted <> expected
      AND NULLIF(btrim(adjustment_reason), '') IS NULL
  ) THEN
    RAISE EXCEPTION 'Farkı olan her ürün için düzeltme nedeni girin.';
  END IF;
  FOR r IN SELECT i.*, p.expiry AS p_expiry FROM public.inventory_count_items i
    JOIN public.products p ON p.code = i.product_code
    WHERE i.count_id = _count AND i.counted IS NOT NULL
  LOOP
    diff := r.counted - r.expected;
    IF diff > 0 THEN
      PERFORM public._add_stock(r.product_code, r.shelf_id, diff, r.p_expiry, 'sayim_duzeltme', NULL, _count, r.adjustment_reason);
    ELSIF diff < 0 THEN
      PERFORM public._remove_stock(r.product_code, r.shelf_id, -diff, 'sayim_duzeltme', true, NULL, _count, r.adjustment_reason);
    END IF;
    PERFORM public._sync_product_stock(r.product_code);
  END LOOP;
  UPDATE public.inventory_counts
  SET status = 'tamamlandi', completed_at = now(), approved_by = auth.uid()
  WHERE id = _count;
END;
$$;
REVOKE ALL ON FUNCTION public.complete_inventory_count(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_inventory_count(uuid) TO authenticated, service_role;

CREATE FUNCTION public.prevent_stock_movement_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'İşlem geçmişi değiştirilemez veya silinemez.';
END;
$$;
REVOKE ALL ON FUNCTION public.prevent_stock_movement_change() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER stock_movements_immutable
BEFORE UPDATE OR DELETE ON public.stock_movements
FOR EACH ROW EXECUTE FUNCTION public.prevent_stock_movement_change();

REVOKE UPDATE, DELETE ON public.stock_movements FROM anon, authenticated;

COMMENT ON COLUMN public.inventory_count_items.adjustment_reason IS 'Sayım farkının zorunlu düzeltme nedeni';
COMMENT ON COLUMN public.inventory_counts.approved_by IS 'Sayımı onaylayan Müdür';