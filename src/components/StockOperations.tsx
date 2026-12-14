import { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, ClipboardCheck, History } from "lucide-react";
import * as db from "@/lib/warehouse";
import { parseQuantity, type Permissions, type Product, type StaffUser } from "@/lib/inventory";

const TYPE_LABEL: Record<string, string> = {
  giris: "Giriş", cikis: "Çıkış", acilis: "Açılış", duzeltme: "Düzeltme", sayim: "Sayım",
  transfer_giris: "Transfer girişi", transfer_cikis: "Transfer çıkışı", transfer_iade: "Transfer iadesi",
};

export function StockOperations({ perm, userId, warehouseId, warehouses, shelves, products, users, onChanged, run }: {
  perm: Permissions; userId: string; warehouseId: string; warehouses: db.Warehouse[]; shelves: db.Shelf[];
  products: Product[]; users: StaffUser[]; onChanged: () => void; run: (fn: () => Promise<void>) => Promise<boolean>;
}) {
  const [moves, setMoves] = useState<db.Movement[]>([]);
  const [count, setCount] = useState<db.OpenCount | null>(null);
  const [pending, setPending] = useState<db.PendingTransfer[]>([]);
  const nameOf = (code: string) => products.find((p) => p.code === code)?.name ?? code;
  const refresh = useCallback(async () => {
    const [m, c, pt] = await Promise.all([db.loadMovements(), perm.count ? db.loadOpenCount(warehouseId) : Promise.resolve(null), perm.transfer ? db.loadPendingTransfers() : Promise.resolve([])]);
    setPending(pt);
    setMoves(m.filter((x) => x.warehouse_id === warehouseId && (perm.seeAllHistory || x.created_by === userId)));
    setCount(c);
  }, [warehouseId, perm.count, perm.transfer, perm.seeAllHistory, userId]);
  useEffect(() => { void run(refresh); }, [refresh, products]); // eslint-disable-line react-hooks/exhaustive-deps
  const after = async () => { onChanged(); };

  const [tCode, setTCode] = useState(""); const [tFrom, setTFrom] = useState(""); const [tToWh, setTToWh] = useState(warehouseId);
  const [tTo, setTTo] = useState(""); const [tQty, setTQty] = useState("");
  useEffect(() => { setTToWh(warehouseId); setTFrom(""); setTTo(""); }, [warehouseId]);
  const shelfOf = (id: string) => shelves.find((s) => s.id === id);
  const whName = (id: string | undefined) => warehouses.find((w) => w.id === id)?.name ?? "—";
  const shelfLabel = (id: string) => { const s = shelfOf(id); return s ? `${whName(s.warehouse_id)} · ${s.name}` : "—"; };
  const srcShelves = shelves.filter((s) => s.warehouse_id === warehouseId);
  const dstShelves = shelves.filter((s) => s.warehouse_id === tToWh);
  const tProduct = products.find((x) => x.code === tCode);
  const fromId = tFrom || srcShelves.find((s) => s.zone === tProduct?.shelf)?.id || "";
  const toId = tTo || dstShelves.find((s) => s.zone === tProduct?.shelf && s.id !== fromId)?.id || "";
  const sameSpot = !!fromId && fromId === toId;
  const doTransfer = () => void run(async () => {
    const qty = parseQuantity(tQty);
    if (!tProduct || !fromId || !toId) throw new Error("Ürün, kaynak raf ve hedef raf seçin.");
    if (sameSpot) throw new Error("Kaynak ve hedef aynı olamaz! Farklı bir depo veya raf seçin.");
    if (qty === null) throw new Error("Geçerli bir miktar girin (0'dan büyük).");
    await db.transferStock(tProduct.code, fromId, toId, qty);
    setTQty(""); await refresh(); await after();
  });
  const resolve = (id: string, accept: boolean) => {
    if (!window.confirm(accept ? "Transfer teslim alınsın mı? Stok hedef depoya eklenecek." : "Transfer reddedilsin mi? Stok kaynak depoya geri dönecek.")) return;
    void run(async () => { await db.resolveTransfer(id, accept); await refresh(); onChanged(); });
  };
  const incoming = pending.filter((t) => shelfOf(t.to_shelf_id)?.warehouse_id === warehouseId);
  const outgoing = pending.filter((t) => shelfOf(t.from_shelf_id)?.warehouse_id === warehouseId);

  const input = "rounded-lg border border-input bg-card px-2 py-1.5 text-sm text-foreground";
  const btn = "rounded-lg bg-primary px-3 py-1.5 text-sm font-bold text-primary-foreground hover:brightness-110 disabled:opacity-50";
  const card = "overflow-hidden rounded-2xl border border-border bg-card";
  const head = "flex items-center gap-2 border-b border-border px-5 py-3";
  const who = (id: string | null) => users.find((u) => u.id === id)?.name ?? (id === userId ? "Siz" : "—");

  return (
    <>
      {perm.transfer && (
        <section className={card}>
          <div className={head}><ArrowLeftRight className="size-5 text-primary" /><h2 className="font-display text-xl font-bold text-foreground">Depo / Raf Transferi</h2></div>
          <div className="flex flex-wrap items-end gap-3 p-5">
            <label className="grid gap-1 text-xs font-semibold text-muted-foreground">Ürün
              <select className={input} value={tCode} onChange={(e) => { setTCode(e.target.value); setTFrom(""); setTTo(""); }}>
                <option value="">Seçin</option>
                {products.filter((p) => p.stock > 0).map((p) => <option key={p.code} value={p.code}>{p.name} ({p.stock} {p.unit})</option>)}
              </select></label>
            <label className="grid gap-1 text-xs font-semibold text-muted-foreground">Kaynak raf ({whName(warehouseId)})
              <select className={input} value={fromId} onChange={(e) => setTFrom(e.target.value)}>
                <option value="">Seçin</option>
                {srcShelves.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select></label>
            <label className="grid gap-1 text-xs font-semibold text-muted-foreground">Hedef depo
              <select className={input} value={tToWh} onChange={(e) => { setTToWh(e.target.value); setTTo(""); }}>
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select></label>
            <label className="grid gap-1 text-xs font-semibold text-muted-foreground">Hedef raf
              <select className={input} value={toId} onChange={(e) => setTTo(e.target.value)}>
                <option value="">Seçin</option>
                {dstShelves.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select></label>
            <label className="grid gap-1 text-xs font-semibold text-muted-foreground">Miktar{tProduct ? ` (${tProduct.unit})` : ""}
              <input type="number" min="0" step="any" className={`${input} w-24`} value={tQty} onChange={(e) => setTQty(e.target.value)} /></label>
            <button className={btn} onClick={doTransfer} disabled={!tCode || sameSpot}>Transfer Et</button>
          </div>
          <p className="px-5 pb-4 text-xs text-muted-foreground">
            {sameSpot ? <span className="font-semibold text-destructive">Kaynak ve hedef aynı olamaz! Farklı bir depo veya raf seçin.</span>
              : tToWh === warehouseId ? "Aynı depo içinde transfer hemen gerçekleşir." : "Depolar arası transfer \"Yolda\" başlar; hedef depoda teslim alınınca stoğa eklenir."}
            {" "}SKT'si en yakın parti önce aktarılır; SKT'si geçmiş parti transfer edilemez.</p>
          {(incoming.length > 0 || outgoing.length > 0) && (
            <ul className="divide-y divide-border border-t border-border">
              {[...incoming, ...outgoing.filter((t) => !incoming.includes(t))].map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
                  <span className="rounded-full bg-warning/20 px-2 py-0.5 text-xs font-bold text-foreground">Yolda</span>
                  <span className="min-w-0 flex-1"><b className="text-foreground">{nameOf(t.product_code)}</b> · {t.quantity} {products.find((p) => p.code === t.product_code)?.unit}
                    <span className="block text-xs text-muted-foreground">{shelfLabel(t.from_shelf_id)} → {shelfLabel(t.to_shelf_id)} · {new Date(t.created_at).toLocaleString("tr-TR")}</span></span>
                  {incoming.includes(t) ? (<>
                    <button className={btn} onClick={() => resolve(t.id, true)}>Teslim Al</button>
                    <button className="rounded-lg border border-destructive px-3 py-1.5 text-sm font-bold text-destructive hover:bg-destructive/10" onClick={() => resolve(t.id, false)}>Reddet</button>
                  </>) : <span className="text-xs text-muted-foreground">Hedef depoda onay bekliyor</span>}
                </li>
              ))}
            </ul>
          )}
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
