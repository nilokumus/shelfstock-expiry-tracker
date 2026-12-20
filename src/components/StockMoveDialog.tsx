import { useEffect, useState } from "react";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getReceiptExpiryError, getPieceQuantityError, parseMoveQuantity, planFefo, type Product } from "@/lib/inventory";
import * as db from "@/lib/warehouse";
import { CONNECTION_ERROR, isInsufficientStock, REFRESH_ERROR, stockErrorMessage, withStockTimeout } from "@/lib/stock-feedback";

export type MoveMode = "giris" | "cikis";
const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString("tr-TR") : "Tarihsiz");

export function StockMoveDialog({ mode, open, onOpenChange, initialCode, products, shelves, batches, warehouse, onDone }: {
  mode: MoveMode; open: boolean; onOpenChange: (o: boolean) => void; initialCode: string;
  products: Product[]; shelves: db.Shelf[]; batches: db.Batch[]; warehouse: db.Warehouse; onDone: () => Promise<void>;
}) {
  const [step, setStep] = useState<"form" | "onay" | "sonuc">("form");
  const [code, setCode] = useState(""); const [shelfId, setShelfId] = useState(""); const [qty, setQty] = useState("");
  const [expiry, setExpiry] = useState(""); const [note, setNote] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [left, setLeft] = useState(0);
  useEffect(() => { if (open) { setStep("form"); setCode(initialCode); setQty(""); setExpiry(""); setNote(""); setErr(""); setShelfId(""); } }, [open, initialCode]);

  const p = products.find((x) => x.code === code);
  const whShelves = shelves.filter((s) => s.warehouse_id === warehouse.id);
  const shelf = whShelves.find((s) => s.id === shelfId) ?? whShelves.find((s) => s.zone === p?.shelf);
  const whBatches = batches.filter((b) => b.product_code === code && whShelves.some((s) => s.id === b.shelf_id));
  const n = parseMoveQuantity(qty);
  const plan = planFefo(whBatches, n ?? 0);
  const shelfName = (id: string) => whShelves.find((s) => s.id === id)?.name ?? "Raf";
  const unit = p?.unit ?? "";

  const refreshStock = async () => {
    try { await withStockTimeout(onDone()); }
    catch { setErr((message) => `${message} Güncel stok yüklenemedi; internetinizi kontrol edin.`); }
  };
  const toConfirm = () => {
    setErr("");
    if (!p) return setErr("Ürün seçin.");
    if (n === null) return setErr("Geçerli bir miktar girin (0'dan büyük). Sıfır veya negatif miktar kabul edilmez.");
    const quantityError = getPieceQuantityError(p.unit, n);
    if (quantityError) return setErr(quantityError);
    if (mode === "giris") {
      const expiryError = getReceiptExpiryError(expiry);
      if (expiryError) return setErr(expiryError);
      if (!shelf) return setErr("Raf seçin.");
      if (shelf.zone !== p.shelf) return setErr("Depo uyumsuzluğu! Bu ürün seçilen depoda saklanamaz.");
    } else if (plan.error) {
      setErr(plan.error);
      if (isInsufficientStock(new Error(plan.error))) void refreshStock();
      return;
    }
    setStep("onay");
  };
  const save = async () => {
    if (!p || n === null) return;
    setBusy(true); setErr("");
    try {
      const rest = await withStockTimeout(mode === "giris" ? db.stockIn(p.code, shelf!.id, n, expiry || null, note) : db.stockOut(p.code, warehouse.id, n, note));
      setLeft(rest); setStep("sonuc");
      void withStockTimeout(onDone()).catch(() => setErr(REFRESH_ERROR));
    } catch (e) {
      setErr(stockErrorMessage(e)); setStep("form");
      if (isInsufficientStock(e)) void refreshStock();
    } finally { setBusy(false); }
  };

  const input = "w-full min-w-0 max-w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground";
  const label = "grid min-w-0 gap-1 text-sm font-medium text-foreground";
  const primary = "min-w-0 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:brightness-110 disabled:opacity-50";
  const ghost = "min-w-0 rounded-lg border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground hover:bg-secondary";
  const title = mode === "giris" ? "Stok Girişi" : "Stok Çıkışı";

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!busy) onOpenChange(value); }}>
      <DialogContent className="max-h-[90vh] w-[calc(100%_-_2rem)] min-w-0 overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{step === "onay" ? `${title} Onayı` : title}</DialogTitle>
          <DialogDescription>{warehouse.name}</DialogDescription>
        </DialogHeader>

        {step === "form" && (
          <div className="grid gap-3">
            <label className={label}>Ürün
              <select className={input} value={code} onChange={(e) => { setCode(e.target.value); setShelfId(""); }}>
                <option value="">Seçin</option>
                {products.map((x) => <option key={x.code} value={x.code}>{x.name} ({x.code})</option>)}
              </select>
            </label>
            {p && <p className="rounded-lg bg-muted px-3 py-2 text-sm text-foreground">Birim: <b>{unit}</b> · Bu depodaki stok: <b>{p.stock} {unit}</b></p>}
            {mode === "giris" && (
              <label className={label}>Raf
                <select className={input} value={shelf?.id ?? ""} onChange={(e) => setShelfId(e.target.value)}>
                  {whShelves.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            )}
            <label className={label}>Miktar{unit && ` (${unit})`}
              <div className="flex items-center gap-2">
                <input type="number" min="0" step={unit.trim().toLowerCase() === "adet" ? "1" : "any"} inputMode="decimal" className={input} value={qty} onChange={(e) => setQty(e.target.value)} />
                <span className="shrink-0 text-sm font-semibold text-muted-foreground">{unit}</span>
              </div>
            </label>
            {mode === "giris" && <label className={label}>Son kullanma tarihi<input type="date" className={input} value={expiry} onChange={(e) => setExpiry(e.target.value)} /></label>}
            {mode === "cikis" && p && (
              <div className="grid gap-1 rounded-lg border border-border px-3 py-2 text-sm">
                <p className="text-foreground">Kullanılabilir: <b>{plan.usable} {unit}</b></p>
                {plan.expired > 0 && <p className="flex min-w-0 items-start gap-1.5 font-semibold text-destructive"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><span className="min-w-0 break-words">{plan.expired} {unit} SKT'si geçmiş parti var — çıkışı yapılamaz.</span></p>}
                {plan.takes.length > 0 && <p className="text-xs text-muted-foreground">Önce düşülecek: {plan.takes.map((t) => `${t.take} ${unit} (SKT ${fmt(t.expiry)})`).join(", ")}</p>}
              </div>
            )}
            <label className={label}>Açıklama<textarea rows={2} className={input} value={note} onChange={(e) => setNote(e.target.value)} placeholder={mode === "giris" ? "Örn. tedarikçi, fatura no" : "Örn. üretim, fire"} /></label>
            {err && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm font-bold text-destructive">{err}</p>}
            {err === CONNECTION_ERROR && <p className="text-xs text-muted-foreground">Yanıt alınamadığı için işlem kaydedilmiş olabilir. Tekrar denemeden önce hareket geçmişini kontrol edin.</p>}
            <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end"><button className={ghost} onClick={() => onOpenChange(false)}>Vazgeç</button><button className={primary} onClick={toConfirm}>Devam</button></div>
          </div>
        )}

        {step === "onay" && p && n !== null && (
          <div className="grid gap-3">
            <p className="text-sm text-muted-foreground">Lütfen bilgileri kontrol edin. Onayladığınızda işlem kaydedilecek.</p>
            <dl className="grid min-w-0 gap-x-4 gap-y-1.5 rounded-lg bg-muted px-4 py-3 text-sm min-[420px]:grid-cols-[auto_minmax(0,1fr)]">
              <dt className="text-muted-foreground">Ürün</dt><dd className="min-w-0 break-words font-semibold text-foreground">{p.name} ({p.code})</dd>
              <dt className="text-muted-foreground">Depo</dt><dd className="min-w-0 break-words font-semibold text-foreground">{warehouse.name}{mode === "giris" && shelf ? ` · ${shelf.name}` : ""}</dd>
              <dt className="text-muted-foreground">İşlem</dt><dd className="min-w-0 break-words font-semibold text-foreground">{title}</dd>
              <dt className="text-muted-foreground">Miktar</dt><dd className="min-w-0 break-words font-bold text-foreground">{n} {unit}</dd>
              {mode === "giris" && <><dt className="text-muted-foreground">SKT</dt><dd className="min-w-0 break-words text-foreground">{fmt(expiry || null)}</dd></>}
              {mode === "cikis" && <><dt className="text-muted-foreground">Partiler</dt><dd className="min-w-0 break-words text-foreground">{plan.takes.map((t) => `${t.take} ${unit} · ${shelfName(whBatches.find((b) => b.id === t.id)?.shelf_id ?? "")} · SKT ${fmt(t.expiry)}`).join("; ")}</dd></>}
              {note.trim() && <><dt className="text-muted-foreground">Açıklama</dt><dd className="min-w-0 break-words text-foreground">{note}</dd></>}
            </dl>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end"><button className={ghost} onClick={() => setStep("form")} disabled={busy}>Geri</button><button className={primary} onClick={() => void save()} disabled={busy}>{busy ? "Kaydediliyor…" : "Onayla ve Kaydet"}</button></div>
          </div>
        )}

        {step === "sonuc" && p && (
          <div className="grid gap-3 text-center">
            <CheckCircle2 className="mx-auto size-10 text-success" />
            <p className="font-semibold text-foreground">{title} kaydedildi.</p>
            <p role="status" className="rounded-lg bg-muted px-4 py-3 text-foreground">{p.name} — {warehouse.name} güncel kalan stok: <b className="text-lg">{left} {unit}</b></p>
            {err && <p role="alert" className="text-sm font-bold text-destructive">{err}</p>}
            <div className="flex justify-center"><button className={primary} onClick={() => onOpenChange(false)}>Tamam</button></div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
