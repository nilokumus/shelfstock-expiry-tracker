import { supabase } from "@/integrations/supabase/client";
import type { Product, Role, ShelfId, StaffUser } from "@/lib/inventory";

export type DbRole = "mudur" | "depo_sorumlusu" | "pastane_sefi" | "stajyer";
export const ROLE_FROM_DB: Record<DbRole, Role> = {
  mudur: "Müdür", depo_sorumlusu: "Depo Sorumlusu", pastane_sefi: "Pastane Şefi", stajyer: "Stajyer",
};
export const ROLE_TO_DB: Record<Role, DbRole> = {
  "Müdür": "mudur", "Depo Sorumlusu": "depo_sorumlusu", "Pastane Şefi": "pastane_sefi", "Stajyer": "stajyer",
};

const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message); };

export async function loadStaff(): Promise<StaffUser[]> {
  const [{ data: profiles, error: e1 }, { data: roles, error: e2 }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email").order("created_at"),
    supabase.from("user_roles").select("user_id, role"),
  ]);
  fail(e1); fail(e2);
  const { data: access, error: e3 } = await supabase.from("user_warehouses").select("user_id, warehouse_id");
  fail(e3);
  const whOf = new Map<string, string[]>();
  for (const a of access ?? []) whOf.set(a.user_id, [...(whOf.get(a.user_id) ?? []), a.warehouse_id]);
  const roleOf = new Map((roles ?? []).map((r) => [r.user_id, ROLE_FROM_DB[r.role as DbRole]]));
  return (profiles ?? []).map((p) => ({ id: p.id, name: p.full_name || p.email, email: p.email, role: roleOf.get(p.id) ?? "Stajyer", warehouses: whOf.get(p.id) ?? [] }));
}

export interface Warehouse { id: string; name: string }
export interface Shelf { id: string; warehouse_id: string; zone: string; name: string }

/** RLS yalnızca kullanıcının yetkili olduğu depoları döndürür (Müdür: hepsi). */
export async function loadWarehouses(): Promise<Warehouse[]> {
  const { data, error } = await supabase.from("warehouses").select("id, name").order("is_default", { ascending: false }).order("name");
  fail(error);
  return data ?? [];
}

export async function loadShelves(): Promise<Shelf[]> {
  const { data, error } = await supabase.from("shelves").select("id, warehouse_id, zone, name");
  fail(error);
  return data ?? [];
}

export async function loadProducts(warehouseId: string): Promise<Product[]> {
  const [{ data: rows, error: e1 }, { data: prices }, { data: stocks, error: e2 }] = await Promise.all([
    supabase.from("products").select("*").is("archived_at", null).order("created_at").order("code"),
    supabase.from("product_prices").select("code, price"),
    supabase.from("shelf_stocks").select("product_code, quantity, shelves!inner(warehouse_id)").eq("shelves.warehouse_id", warehouseId),
  ]);
  fail(e1); fail(e2);
  const priceOf = new Map((prices ?? []).map((p) => [p.code, Number(p.price)]));
  const stockOf = new Map<string, number>();
  for (const s of stocks ?? []) stockOf.set(s.product_code, (stockOf.get(s.product_code) ?? 0) + Number(s.quantity));
  return (rows ?? []).map((r) => ({
    code: r.code, name: r.name, category: r.category, shelf: r.shelf as ShelfId, unit: r.unit,
    stock: stockOf.get(r.code) ?? 0, totalStock: Number(r.stock), threshold: Number(r.threshold), expiry: r.expiry ?? "", price: priceOf.get(r.code) ?? 0,
  }));
}

export interface Batch { id: string; product_code: string; shelf_id: string; lot_no: string | null; quantity: number; expiry: string | null }
/** RLS yalnızca yetkili depolardaki partileri döndürür. */
export async function loadBatches(): Promise<Batch[]> {
  const { data, error } = await supabase.from("batches").select("id, product_code, shelf_id, lot_no, quantity, expiry").gt("quantity", 0).order("expiry", { nullsFirst: false });
  fail(error);
  return (data ?? []).map((b) => ({ ...b, quantity: Number(b.quantity) }));
}

export async function adjustStock(code: string, warehouseId: string, delta: number): Promise<number> {
  const { data, error } = await supabase.rpc("adjust_stock_in", { _code: code, _warehouse: warehouseId, _delta: delta });
  fail(error);
  return Number(data);
}

/** Düzenlemede form stoğu seçili depoya aittir; diğer depoların stoğu korunur. */
export async function saveProduct(p: Product, original: Product | null, withPrice: boolean, warehouseId: string) {
  const row = { code: p.code, name: p.name, category: p.category, shelf: p.shelf, unit: p.unit, threshold: p.threshold, expiry: p.expiry || null };
  if (original) {
    const others = (original.totalStock ?? original.stock) - original.stock;
    fail((await supabase.from("products").update({ ...row, stock: Math.max(0, others + p.stock) }).eq("code", original.code)).error);
  } else {
    fail((await supabase.from("products").insert({ ...row, stock: 0 })).error);
  }
  if (withPrice) fail((await supabase.from("product_prices").upsert({ code: p.code, price: p.price })).error);
  if (!original && p.stock > 0) await adjustStock(p.code, warehouseId, p.stock);
}

export async function stockIn(code: string, shelfId: string, qty: number, expiry: string | null, note: string): Promise<number> {
  const { data, error } = await supabase.rpc("stock_in", { _code: code, _shelf: shelfId, _qty: qty, _note: note, ...(expiry ? { _expiry: expiry } : {}) });
  fail(error);
  return Number(data);
}
export async function stockOut(code: string, warehouseId: string, qty: number, note: string): Promise<number> {
  const { data, error } = await supabase.rpc("stock_out", { _code: code, _warehouse: warehouseId, _qty: qty, _note: note });
  fail(error);
  return Number(data);
}

export async function transferStock(code: string, fromShelf: string, toShelf: string, qty: number) {
  fail((await supabase.rpc("transfer_stock", { _code: code, _from_shelf: fromShelf, _to_shelf: toShelf, _qty: qty })).error);
}

export interface Movement { id: string; product_code: string; quantity: number; movement_type: string; created_at: string; created_by: string | null; warehouse_id: string; shelf_id: string; shelf_name: string; note: string | null; correction_of: string | null }
export async function loadMovements(): Promise<Movement[]> {
  const { data, error } = await supabase.from("stock_movements")
    .select("id, product_code, shelf_id, quantity, movement_type, created_at, created_by, note, correction_of, shelves(warehouse_id, name)")
    .order("created_at", { ascending: false }).limit(500);
  fail(error);
  return (data ?? []).map((m) => ({
    ...m, quantity: Number(m.quantity),
    warehouse_id: (m.shelves as { warehouse_id: string; name: string } | null)?.warehouse_id ?? "",
    shelf_name: (m.shelves as { warehouse_id: string; name: string } | null)?.name ?? "—",
  }));
}

export interface CountItem { id: string; product_code: string; shelf_id: string; expected: number; counted: number | null; adjustment_reason: string | null }
export interface OpenCount { id: string; created_at: string; status: string; items: CountItem[] }
export async function loadOpenCount(warehouseId: string): Promise<OpenCount | null> {
  const { data, error } = await supabase.from("inventory_counts").select("id, created_at, status")
    .eq("warehouse_id", warehouseId).in("status", ["acik", "onay_bekliyor"]).order("created_at", { ascending: false }).limit(1).maybeSingle();
  fail(error);
  if (!data) return null;
  if (data.status === "acik") fail((await supabase.rpc("refresh_inventory_count", { _count: data.id })).error);
  const { data: items, error: e2 } = await supabase.from("inventory_count_items").select("id, product_code, shelf_id, expected, counted, adjustment_reason").eq("count_id", data.id);
  fail(e2);
  return { ...data, items: (items ?? []).map((i) => ({ ...i, expected: Number(i.expected), counted: i.counted === null ? null : Number(i.counted) })) };
}
export async function startCount(warehouseId: string) {
  fail((await supabase.rpc("start_inventory_count", { _warehouse: warehouseId })).error);
}
export async function setCounted(itemId: string, counted: number | null) {
  const { data, error } = await supabase.from("inventory_count_items").update({ counted }).eq("id", itemId).select("id");
  fail(error);
  if (!data?.length) throw new Error("Sayım girme yetkiniz yok.");
}
export async function setCountReason(itemId: string, reason: string) {
  const { data, error } = await supabase.from("inventory_count_items").update({ adjustment_reason: reason || null }).eq("id", itemId).select("id");
  fail(error);
  if (!data?.length) throw new Error("Sayım nedeni girme yetkiniz yok veya sayım onay bekliyor.");
}
/** Onaya göndermeden önce satırın son miktarını ve nedenini tek kayıtta kalıcılaştırır. */
export async function setCountEntry(itemId: string, counted: number | null, reason: string | null) {
  const { data, error } = await supabase.from("inventory_count_items")
    .update({ counted, adjustment_reason: reason?.trim() || null }).eq("id", itemId).select("id");
  fail(error);
  if (!data?.length) throw new Error("Sayım satırı kaydedilemedi; sayım açık olmalı ve yetkiniz bulunmalı.");
}
export async function submitCount(countId: string) {
  fail((await supabase.rpc("submit_inventory_count", { _count: countId })).error);
}
export async function approveCount(countId: string) {
  fail((await supabase.rpc("complete_inventory_count", { _count: countId })).error);
}

export async function correctMovement(movementId: string, reason: string) {
  fail((await supabase.rpc("correct_stock_movement", { _movement: movementId, _reason: reason.trim() })).error);
}

export async function setStaffWarehouse(userId: string, warehouseId: string, allowed: boolean) {
  if (allowed) fail((await supabase.from("user_warehouses").insert({ user_id: userId, warehouse_id: warehouseId })).error);
  else fail((await supabase.from("user_warehouses").delete().eq("user_id", userId).eq("warehouse_id", warehouseId)).error);
}

export async function deleteProduct(code: string) {
  fail((await supabase.from("products").update({ archived_at: new Date().toISOString() }).eq("code", code)).error);
}

export async function deleteAllProducts() {
  fail((await supabase.from("products").update({ archived_at: new Date().toISOString() }).is("archived_at", null)).error);
}

export async function setStaffRole(userId: string, role: Role) {
  const { data, error } = await supabase.from("user_roles").update({ role: ROLE_TO_DB[role] }).eq("user_id", userId).select("user_id");
  fail(error);
  if (!data?.length) throw new Error("Rütbe değiştirme yetkiniz yok.");
}

export interface PendingTransfer { id: string; product_code: string; quantity: number; from_shelf_id: string; to_shelf_id: string; created_at: string }
/** Yoldaki transferler (RLS: Müdür/Depo Sorumlusu hepsini görür). */
export async function loadPendingTransfers(): Promise<PendingTransfer[]> {
  const { data, error } = await supabase.from("transfers").select("id, product_code, quantity, from_shelf_id, to_shelf_id, created_at").eq("status", "yolda").order("created_at");
  fail(error);
  return (data ?? []).map((t) => ({ ...t, quantity: Number(t.quantity) }));
}
export async function resolveTransfer(id: string, accept: boolean) {
  fail((await supabase.rpc("resolve_transfer", { _transfer: id, _accept: accept })).error);
}
