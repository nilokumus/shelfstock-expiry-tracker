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
  const roleOf = new Map((roles ?? []).map((r) => [r.user_id, ROLE_FROM_DB[r.role as DbRole]]));
  return (profiles ?? []).map((p) => ({ id: p.id, name: p.full_name || p.email, email: p.email, role: roleOf.get(p.id) ?? "Stajyer" }));
}

export async function loadProducts(): Promise<Product[]> {
  const [{ data: rows, error: e1 }, { data: prices }] = await Promise.all([
    supabase.from("products").select("*").is("archived_at", null).order("created_at").order("code"),
    supabase.from("product_prices").select("code, price"),
  ]);
  fail(e1);
  const priceOf = new Map((prices ?? []).map((p) => [p.code, Number(p.price)]));
  return (rows ?? []).map((r) => ({
    code: r.code, name: r.name, category: r.category, shelf: r.shelf as ShelfId, unit: r.unit,
    stock: Number(r.stock), threshold: Number(r.threshold), expiry: r.expiry ?? "", price: priceOf.get(r.code) ?? 0,
  }));
}

export async function adjustStock(code: string, delta: number): Promise<number> {
  const { data, error } = await supabase.rpc("adjust_stock", { _code: code, _delta: delta });
  fail(error);
  return Number(data);
}

export async function saveProduct(p: Product, originalCode: string | null, withPrice: boolean) {
  const row = { code: p.code, name: p.name, category: p.category, shelf: p.shelf, unit: p.unit, stock: p.stock, threshold: p.threshold, expiry: p.expiry || null };
  if (originalCode) fail((await supabase.from("products").update(row).eq("code", originalCode)).error);
  else fail((await supabase.from("products").insert(row)).error);
  if (withPrice) fail((await supabase.from("product_prices").upsert({ code: p.code, price: p.price })).error);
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
