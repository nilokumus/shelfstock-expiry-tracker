import { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, ClipboardCheck, History, LockKeyhole } from "lucide-react";
import * as db from "@/lib/warehouse";
import { countSubmissionError, parseQuantity, type Permissions, type Product, type StaffUser } from "@/lib/inventory";

const TYPE_LABEL: Record<string, string> = {
  giris: "Giriş", cikis: "Çıkış", acilis: "Açılış", duzeltme: "Düzeltme", sayim: "Sayım", sayim_duzeltme: "Sayım düzeltmesi",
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
  const unitOf = (code: string) => products.find((p) => p.code === code)?.unit ?? "";
  const refresh = useCallback(async () => {
    const [m, c, pt] = await Promise.all([db.loadMovements(), perm.count ? db.loadOpenCount(warehouseId) : Promise.resolve(null), perm.transfer ? db.loadPendingTransfers() : Promise.resolve([])]);
    setPending(pt);
    setMoves(m.filter((x) => perm.seeAllHistory || x.created_by === userId));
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

  const [hProduct, setHProduct] = useState("all");
  const [hType, setHType] = useState("all");
  const [hWarehouse, setHWarehouse] = useState(warehouseId);
  const [hFrom, setHFrom] = useState("");
  const [hTo, setHTo] = useState("");
  useEffect(() => { setHWarehouse(warehouseId); }, [warehouseId]);
  const filteredMoves = moves.filter((m) => {
    if (hWarehouse !== "all" && m.warehouse_id !== hWarehouse) return false;
    if (hProduct !== "all" && m.product_code !== hProduct) return false;
    if (hType !== "all" && m.movement_type !== hType) return false;
    const time = new Date(m.created_at).getTime();
    if (hFrom && time < new Date(`${hFrom}T00:00:00`).getTime()) return false;
    if (hTo && time > new Date(`${hTo}T23:59:59.999`).getTime()) return false;
    return true;
  });
  const resetHistoryFilters = () => { setHProduct("all"); setHType("all"); setHWarehouse(warehouseId); setHFrom(""); setHTo(""); };

  const input = "rounded-lg border border-input bg-card px-2 py-1.5 text-sm text-foreground disabled:cursor-not-allowed disabled:opacity-60";
  const btn = "rounded-lg bg-primary px-3 py-1.5 text-sm font-bold text-primary-foreground hover:brightness-110 disabled:opacity-50";
  const card = "overflow-hidden rounded-2xl border border-border bg-card";
  const head = "flex items-center gap-2 border-b border-border px-5 py-3";
  const who = (id: string | null) => users.find((u) => u.id === id)?.name ?? (id === userId ? "Siz" : "—");

  const submitCount = () => void run(async () => {
    if (!count) return;
    const reasonError = countSubmissionError(count.items.map((i) => ({ expected: i.expected, counted: i.counted, adjustmentReason: i.adjustment_reason })));
    if (reasonError) throw new Error(reasonError);
    await db.submitCount(count.id);
    await refresh();
  });
  const saveReason = (item: db.CountItem, value: string) => {
    if (value === (item.adjustment_reason ?? "")) return;
    void run(async () => {
      await db.setCountReason(item.id, value);
      setCount((c) => c && { ...c, items: c.items.map((x) => x.id === item.id ? { ...x, adjustment_reason: value } : x) });
    });
  };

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
                  <span className="min-w-0 flex-1"><b className="text-foreground">{nameOf(t.product_code)}</b> · {t.quantity} {unitOf(t.product_code)}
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
            {count && <span className="ml-auto rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-foreground">{count.status === "onay_bekliyor" ? "Onay Bekliyor" : "Açık sayım"} · {new Date(count.created_at).toLocaleString("tr-TR")}</span>}
          </div>
          {!count ? (
            <div className="flex items-center justify-between gap-3 p-5">
              <p className="text-sm text-muted-foreground">Bu depoda açık veya onay bekleyen sayım yok.</p>
              <button className={btn} onClick={() => void run(async () => { await db.startCount(warehouseId); await refresh(); })}>Sayım Başlat</button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>{["Ürün", "Raf", "Beklenen", "Sayılan", "Fark", "Düzeltme Nedeni"].map((h) => <th key={h} className="px-4 py-2 font-semibold">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {count.items.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">Sayılacak stok yok.</td></tr>}
                  {count.items.map((i) => {
                    const diff = i.counted === null ? null : i.counted - i.expected;
                    const readOnly = count.status === "onay_bekliyor";
                    return (
                      <tr key={i.id} className="border-t border-border align-top">
                        <td className="px-4 py-2 font-semibold text-foreground">{nameOf(i.product_code)}</td>
                        <td className="px-4 py-2 text-muted-foreground">{shelfOf(i.shelf_id)?.name ?? "—"}</td>
                        <td className="px-4 py-2 text-muted-foreground">{i.expected} {unitOf(i.product_code)}</td>
                        <td className="px-4 py-2">
                          <input type="number" min="0" step="any" aria-label={`${nameOf(i.product_code)} sayılan`} defaultValue={i.counted ?? ""} disabled={readOnly} className={`${input} w-24`}
                            onBlur={(e) => { const v = e.target.value.trim(); const n = v === "" ? null : Number(v.replace(",", "."));
                              if (n !== null && (!Number.isFinite(n) || n < 0)) return;
                              if (n !== i.counted) void run(async () => { await db.setCounted(i.id, n); setCount((c) => c && { ...c, items: c.items.map((x) => (x.id === i.id ? { ...x, counted: n } : x)) }); }); }} />
                        </td>
                        <td className={`px-4 py-2 font-bold ${diff === null || diff === 0 ? "text-muted-foreground" : "text-destructive"}`}>{diff === null ? "—" : diff > 0 ? `+${diff}` : diff} {diff !== null && diff !== 0 ? unitOf(i.product_code) : ""}</td>
                        <td className="min-w-56 px-4 py-2">
                          <input aria-label={`${nameOf(i.product_code)} düzeltme nedeni`} defaultValue={i.adjustment_reason ?? ""} disabled={readOnly}
                            required={diff !== null && diff !== 0} placeholder={diff !== null && diff !== 0 ? "Zorunlu — farkın nedenini yazın" : "Fark yoksa gerekmez"}
                            className={`${input} w-full`} onBlur={(e) => saveReason(i, e.target.value.trim())} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border px-5 py-3">
                {count.status === "acik" ? (
                  <><p className="mr-auto text-xs text-muted-foreground">Farkı olan her ürün için neden yazın. Onaya göndermek stoğu değiştirmez.</p>
                    <button className={btn} onClick={submitCount}>Sayımı Onaya Gönder</button></>
                ) : perm.approveCount ? (
                  <><p className="mr-auto text-xs text-muted-foreground">Onaylandığında farklar sayım düzeltmesi olarak işlenir.</p>
                    <button className={btn} onClick={() => { if (window.confirm("Sayım onaylansın mı? Farklar stoğa işlenecek.")) void run(async () => { await db.approveCount(count.id); await refresh(); onChanged(); }); }}>Sayımı Onayla</button></>
                ) : <p className="text-sm font-semibold text-muted-foreground">Müdür onayı bekleniyor; gerçek depo stoğu henüz değiştirilmedi.</p>}
              </div>
            </div>
          )}
        </section>
      )}

      <section className={card}>
        <div className={head}><History className="size-5 text-primary" /><h2 className="font-display text-xl font-bold text-foreground">{perm.seeAllHistory ? "Stok Hareket Geçmişi" : "İşlemlerim"}</h2>
          <span className="ml-auto flex items-center gap-1 text-xs font-semibold text-muted-foreground"><LockKeyhole className="size-3.5" />Değiştirilemez kayıtlar</span>
        </div>
        <div className="grid gap-3 border-b border-border p-4 sm:grid-cols-2 lg:grid-cols-5">
          <label className="grid gap-1 text-xs font-semibold text-muted-foreground">Ürün
            <select aria-label="Geçmiş ürün filtresi" className={input} value={hProduct} onChange={(e) => setHProduct(e.target.value)}>
              <option value="all">Tüm ürünler</option>{products.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
            </select></label>
          <label className="grid gap-1 text-xs font-semibold text-muted-foreground">İşlem türü
            <select aria-label="Geçmiş işlem türü filtresi" className={input} value={hType} onChange={(e) => setHType(e.target.value)}>
              <option value="all">Tüm işlemler</option>{Object.entries(TYPE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
          <label className="grid gap-1 text-xs font-semibold text-muted-foreground">Depo
            <select aria-label="Geçmiş depo filtresi" className={input} value={hWarehouse} onChange={(e) => setHWarehouse(e.target.value)}>
              <option value="all">Tüm depolar</option>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select></label>
          <label className="grid gap-1 text-xs font-semibold text-muted-foreground">Başlangıç
            <input aria-label="Geçmiş başlangıç tarihi" type="date" className={input} value={hFrom} onChange={(e) => setHFrom(e.target.value)} /></label>
          <label className="grid gap-1 text-xs font-semibold text-muted-foreground">Bitiş
            <input aria-label="Geçmiş bitiş tarihi" type="date" className={input} value={hTo} onChange={(e) => setHTo(e.target.value)} /></label>
          <button className="justify-self-start text-xs font-semibold text-primary hover:underline sm:col-span-2 lg:col-span-5" onClick={resetHistoryFilters}>Filtreleri Temizle</button>
        </div>
        {filteredMoves.length === 0 ? <p className="p-5 text-sm text-muted-foreground">{moves.length === 0 ? "Henüz kayıtlı işlem yok." : "Filtrelere uygun işlem bulunamadı."}</p> : (
          <ul className="max-h-96 divide-y divide-border overflow-y-auto">
            {filteredMoves.map((m) => (
              <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-5 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">{nameOf(m.product_code)} · <span className="font-medium text-muted-foreground">{TYPE_LABEL[m.movement_type] ?? m.movement_type}</span></p>
                  <p className="text-xs text-muted-foreground">{whName(m.warehouse_id)} · {m.shelf_name} · {new Date(m.created_at).toLocaleString("tr-TR")} · {who(m.created_by)}</p>
                  {m.note && <p className="mt-1 text-xs text-foreground"><span className="font-semibold">Açıklama:</span> {m.note}</p>}
                </div>
                <span className={`font-bold ${m.quantity < 0 ? "text-destructive" : "text-success"}`}>{m.quantity > 0 ? `+${m.quantity}` : m.quantity} {unitOf(m.product_code)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
