import { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, ClipboardCheck, History } from "lucide-react";
import * as db from "@/lib/warehouse";
import { parseQuantity, type Permissions, type Product, type StaffUser } from "@/lib/inventory";

const TYPE_LABEL: Record<string, string> = {
  giris: "Giriş", cikis: "Çıkış", acilis: "Açılış", duzeltme: "Düzeltme", sayim: "Sayım",
  transfer_giris: "Transfer girişi", transfer_cikis: "Transfer çıkışı",
};

export function StockOperations({ perm, userId, warehouseId, warehouses, shelves, products, users, onChanged, run }: {
  perm: Permissions; userId: string; warehouseId: string; warehouses: db.Warehouse[]; shelves: db.Shelf[];
  products: Product[]; users: StaffUser[]; onChanged: () => void; run: (fn: () => Promise<void>) => Promise<boolean>;
}) {
  const [moves, setMoves] = useState<db.Movement[]>([]);
  const [count, setCount] = useState<db.OpenCount | null>(null);
  const nameOf = (code: string) => products.find((p) => p.code === code)?.name ?? code;
  const refresh = useCallback(async () => {
    const [m, c] = await Promise.all([db.loadMovements(), perm.count ? db.loadOpenCount(warehouseId) : Promise.resolve(null)]);
    setMoves(m.filter((x) => x.warehouse_id === warehouseId && (perm.seeAllHistory || x.created_by === userId)));
    setCount(c);
  }, [warehouseId, perm.count, perm.seeAllHistory, userId]);
  useEffect(() => { void run(refresh); }, [refresh, products]); // eslint-disable-line react-hooks/exhaustive-deps
  const after = async () => { onChanged(); };

  const [tCode, setTCode] = useState(""); const [tTo, setTTo] = useState(""); const [tQty, setTQty] = useState("");
  const targets = warehouses.filter((w) => w.id !== warehouseId);
  const doTransfer = () => void run(async () => {
    const p = products.find((x) => x.code === tCode); const qty = parseQuantity(tQty); const to = tTo || targets[0]?.id;
    if (!p || !to) throw new Error("Ürün ve hedef depo seçin.");
    if (qty === null) throw new Error("Geçerli bir miktar girin (0'dan büyük).");
    const from = shelves.find((s) => s.warehouse_id === warehouseId && s.zone === p.shelf);
    const dest = shelves.find((s) => s.warehouse_id === to && s.zone === p.shelf);
    if (!from || !dest) throw new Error("Depo uyumsuzluğu! Bu ürün seçilen depoda saklanamaz.");
    await db.transferStock(p.code, from.id, dest.id, qty);
    setTQty(""); await after();
  });

  const input = "rounded-lg border border-input bg-card px-2 py-1.5 text-sm text-foreground";
  const btn = "rounded-lg bg-primary px-3 py-1.5 text-sm font-bold text-primary-foreground hover:brightness-110 disabled:opacity-50";
  const card = "overflow-hidden rounded-2xl border border-border bg-card";
  const head = "flex items-center gap-2 border-b border-border px-5 py-3";
  const who = (id: string | null) => users.find((u) => u.id === id)?.name ?? (id === userId ? "Siz" : "—");

  return (
    <>
      {perm.transfer && targets.length > 0 && (
        <section className={card}>
          <div className={head}><ArrowLeftRight className="size-5 text-primary" /><h2 className="font-display text-xl font-bold text-foreground">Depolar Arası Transfer</h2></div>
          <div className="flex flex-wrap items-end gap-3 p-5">
            <label className="grid gap-1 text-xs font-semibold text-muted-foreground">Ürün
              <select className={input} value={tCode} onChange={(e) => setTCode(e.target.value)}>
                <option value="">Seçin</option>
                {products.filter((p) => p.stock > 0).map((p) => <option key={p.code} value={p.code}>{p.name} ({p.stock} {p.unit})</option>)}
              </select></label>
            <label className="grid gap-1 text-xs font-semibold text-muted-foreground">Hedef depo
              <select className={input} value={tTo || targets[0]?.id} onChange={(e) => setTTo(e.target.value)}>
                {targets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select></label>
            <label className="grid gap-1 text-xs font-semibold text-muted-foreground">Miktar
              <input type="number" min="0" step="any" className={`${input} w-24`} value={tQty} onChange={(e) => setTQty(e.target.value)} /></label>
            <button className={btn} onClick={doTransfer} disabled={!tCode}>Transfer Et</button>
          </div>
        </section>
      )}

      {perm.count && (
        <section className={card}>
          <div className={head}><ClipboardCheck className="size-5 text-primary" /><h2 className="font-display text-xl font-bold text-foreground">Sayım</h2>
            {count && <span className="ml-auto text-sm text-muted-foreground">Açık sayım · {new Date(count.created_at).toLocaleString("tr-TR")}</span>}
          </div>
          {!count ? (
            <div className="flex items-center justify-between gap-3 p-5">
              <p className="text-sm text-muted-foreground">Bu depoda açık sayım yok.</p>
              <button className={btn} onClick={() => void run(async () => { await db.startCount(warehouseId); await refresh(); })}>Sayım Başlat</button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>{["Ürün", "Beklenen", "Sayılan", "Fark"].map((h) => <th key={h} className="px-4 py-2 font-semibold">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {count.items.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">Sayılacak stok yok.</td></tr>}
                  {count.items.map((i) => {
                    const diff = i.counted === null ? null : i.counted - i.expected;
                    return (
                      <tr key={i.id} className="border-t border-border">
                        <td className="px-4 py-2 font-semibold text-foreground">{nameOf(i.product_code)}</td>
                        <td className="px-4 py-2 text-muted-foreground">{i.expected}</td>
                        <td className="px-4 py-2">
                          <input type="number" min="0" step="any" aria-label={`${nameOf(i.product_code)} sayılan`} defaultValue={i.counted ?? ""} className={`${input} w-24`}
                            onBlur={(e) => { const v = e.target.value.trim(); const n = v === "" ? null : Number(v.replace(",", "."));
                              if (n !== null && (!Number.isFinite(n) || n < 0)) return;
                              if (n !== i.counted) void run(async () => { await db.setCounted(i.id, n); setCount((c) => c && { ...c, items: c.items.map((x) => (x.id === i.id ? { ...x, counted: n } : x)) }); }); }} />
                        </td>
                        <td className={`px-4 py-2 font-bold ${diff === null || diff === 0 ? "text-muted-foreground" : "text-destructive"}`}>{diff === null ? "—" : diff > 0 ? `+${diff}` : diff}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="flex items-center justify-end gap-3 border-t border-border px-5 py-3">
                {perm.approveCount
                  ? <button className={btn} onClick={() => { if (window.confirm("Sayım onaylansın mı? Farklar stoğa işlenecek.")) void run(async () => { await db.approveCount(count.id); await refresh(); onChanged(); }); }}>Sayımı Onayla</button>
                  : <p className="text-sm text-muted-foreground">Sayım farkları Müdür onayından sonra stoğa işlenir.</p>}
              </div>
            </div>
          )}
        </section>
      )}

      <section className={card}>
        <div className={head}><History className="size-5 text-primary" /><h2 className="font-display text-xl font-bold text-foreground">{perm.seeAllHistory ? "Stok Hareket Geçmişi" : "İşlemlerim"}</h2></div>
        {moves.length === 0 ? <p className="p-5 text-sm text-muted-foreground">Bu depoda henüz kayıtlı işlem yok.</p> : (
          <ul className="max-h-80 divide-y divide-border overflow-y-auto">
            {moves.map((m) => (
              <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-5 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-foreground">{nameOf(m.product_code)} · <span className="font-medium text-muted-foreground">{TYPE_LABEL[m.movement_type] ?? m.movement_type}</span></p>
                  <p className="text-xs text-muted-foreground">{new Date(m.created_at).toLocaleString("tr-TR")}{perm.seeAllHistory && ` · ${who(m.created_by)}`}</p>
                </div>
                <span className={`font-bold ${m.quantity < 0 ? "text-destructive" : "text-success"}`}>{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
