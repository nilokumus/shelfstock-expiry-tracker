import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CATEGORIES, CATEGORY_SHELF, SHELVES, UNITS, getShelfMismatchError, type Product, type ShelfId } from "@/lib/inventory";
import { showInventoryAlert } from "@/lib/inventory-alerts";

type Cat = (typeof CATEGORIES)[number];
const empty = { code: "", name: "", category: "Un" as string, shelf: "kuru" as ShelfId, unit: "kg" as string, stock: "", threshold: "", expiry: "", price: "" };

export function ProductDialog({ open, onOpenChange, initial, existingCodes, onSave, showPrice }: {
  showPrice: boolean;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial: Product | null;
  existingCodes: string[];
  onSave: (p: Product) => void;
}) {
  const [f, setF] = useState(empty);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!open) return;
    setErr("");
    setF(initial ? { code: initial.code, name: initial.name, category: initial.category, shelf: initial.shelf, unit: initial.unit, stock: String(initial.stock), threshold: String(initial.threshold), expiry: initial.expiry, price: String(initial.price) } : empty);
  }, [open, initial]);

  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const setCategory = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const category = e.target.value;
    setF((s) => ({ ...s, category, shelf: CATEGORY_SHELF[category] ?? s.shelf }));
  };
  const setShelf = (e: React.ChangeEvent<HTMLSelectElement>) => setF((s) => ({ ...s, shelf: e.target.value as ShelfId }));
  const categories: string[] = CATEGORIES.includes(f.category as Cat) ? [...CATEGORIES] : [f.category, ...CATEGORIES];
  const units: string[] = (UNITS as readonly string[]).includes(f.unit) ? [...UNITS] : [f.unit, ...UNITS];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = f.code.trim().toUpperCase();
    const nums = [f.stock, f.threshold, showPrice ? f.price : String(initial?.price ?? 0)].map(Number);
    if (!code || !f.name.trim() || f.stock === "" || f.threshold === "" || (showPrice && f.price === "")) return setErr("Lütfen zorunlu alanları doldurun.");
    if (nums.some((n) => !Number.isFinite(n) || n < 0)) return setErr("Stok, eşik ve fiyat 0 veya daha büyük olmalı.");
    if (code !== initial?.code && existingCodes.includes(code)) return setErr("Bu ürün kodu zaten kullanılıyor.");
    const shelfError = getShelfMismatchError(f.category, f.shelf);
    if (shelfError) { setErr(""); showInventoryAlert(shelfError); return; }
    onSave({ code, name: f.name.trim(), category: f.category, shelf: f.shelf, unit: f.unit, stock: nums[0] ?? 0, threshold: nums[1] ?? 0, price: nums[2] ?? 0, expiry: f.expiry });
  };

  const input = "w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-background sm:max-w-lg">
        <DialogHeader><DialogTitle className="font-display text-xl text-foreground">{initial ? "Ürünü Düzenle" : "Yeni Ürün Ekle"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          <Field label="Ürün Kodu"><input className={input} placeholder="PST-UN-001" value={f.code} onChange={set("code")} /></Field>
          <Field label="Ürün Adı"><input className={input} placeholder="Pastacılık Unu" value={f.name} onChange={set("name")} /></Field>
          <Field label="Kategori"><select className={input} value={f.category} onChange={setCategory}>{categories.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Depo / Raf"><select className={input} value={f.shelf} onChange={setShelf}>{SHELVES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <Field label="Birim"><select className={input} value={f.unit} onChange={set("unit")}>{units.map((u) => <option key={u}>{u}</option>)}</select></Field>
          <Field label="Mevcut Stok"><input type="number" min="0" step="any" className={input} value={f.stock} onChange={set("stock")} /></Field>
          <Field label="Kritik Eşik"><input type="number" min="0" step="any" className={input} value={f.threshold} onChange={set("threshold")} /></Field>
          <Field label="Son Kullanma Tarihi (opsiyonel)"><input type="date" className={input} value={f.expiry} onChange={set("expiry")} /></Field>
          {showPrice && <Field label="Birim Fiyat (₺)"><input type="number" min="0" step="any" className={input} value={f.price} onChange={set("price")} /></Field>}
          {err && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm font-bold text-destructive sm:col-span-2">{err}</p>}
          <DialogFooter className="sm:col-span-2">
            <button type="button" onClick={() => onOpenChange(false)} className="rounded-lg border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground hover:bg-secondary">Vazgeç</button>
            <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:brightness-110">Kaydet</button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="grid gap-1 text-sm font-medium text-foreground">{label}{children}</label>;
}
