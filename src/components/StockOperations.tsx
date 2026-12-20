import { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, ClipboardCheck, History, LockKeyhole } from "lucide-react";
import * as db from "@/lib/warehouse";
import { canCorrectMovement, countSubmissionError, getPieceQuantityError, parseQuantity, type Permissions, type Product, type StaffUser } from "@/lib/inventory";
import { CONNECTION_ERROR, isInsufficientStock, REFRESH_ERROR, stockErrorMessage, withStockTimeout } from "@/lib/stock-feedback";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const TYPE_LABEL: Record<string, string> = {
  giris: "Giriş", cikis: "Çıkış", acilis: "Açılış", duzeltme: "Düzeltme", sayim: "Sayım", sayim_duzeltme: "Sayım düzeltmesi",
  transfer_giris: "Transfer girişi", transfer_cikis: "Transfer çıkışı", transfer_iade: "Transfer iadesi",
};

export interface OperationsSummary {
  pending: db.PendingTransfer[];
  count: db.OpenCount | null;
}

export function StockOperations({ perm, userId, warehouseId, warehouses, shelves, products, users, onChanged, onSummaryChange, run }: {
  perm: Permissions; userId: string; warehouseId: string; warehouses: db.Warehouse[]; shelves: db.Shelf[];
  products: Product[]; users: StaffUser[]; onChanged: () => Promise<void>;
  onSummaryChange: (summary: OperationsSummary | null) => void;
  run: (fn: () => Promise<void>) => Promise<boolean>;
}) {
  const [moves, setMoves] = useState<db.Movement[]>([]);
  const [count, setCount] = useState<db.OpenCount | null>(null);
  const [pending, setPending] = useState<db.PendingTransfer[]>([]);
  const [loading, setLoading] = useState(true);
  const nameOf = (code: string) => products.find((p) => p.code === code)?.name ?? code;
  const unitOf = (code: string) => products.find((p) => p.code === code)?.unit ?? "";
  const refresh = useCallback(async () => {
    setLoading(true);
    onSummaryChange(null);
    try {
      const [m, c, pt] = await withStockTimeout(Promise.all([
        db.loadMovements(),
        perm.count ? db.loadOpenCount(warehouseId) : Promise.resolve(null),
        perm.transfer ? db.loadPendingTransfers() : Promise.resolve([]),
      ]));
      setPending(pt);
      setMoves(m.filter((x) => perm.seeAllHistory || x.created_by === userId));
      setCount((old) => c && c.status === "acik" && old?.id === c.id ? {
        ...c, items: c.items.map((i) => {
          const draft = old.items.find((x) => x.id === i.id);
          return draft ? { ...i, counted: draft.counted, adjustment_reason: draft.adjustment_reason } : i;
        }),
      } : c);
      onSummaryChange({ pending: pt, count: c });
    } finally {
      setLoading(false);
    }
  }, [warehouseId, perm.count, perm.transfer, perm.seeAllHistory, userId, onSummaryChange]);
  useEffect(() => { void run(refresh); }, [refresh, products]); // eslint-disable-line react-hooks/exhaustive-deps
  const after = async () => { await onChanged(); };

  const [tCode, setTCode] = useState(""); const [tFrom, setTFrom] = useState(""); const [tToWh, setTToWh] = useState(warehouseId);
  const [tTo, setTTo] = useState(""); const [tQty, setTQty] = useState("");
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferError, setTransferError] = useState("");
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
  const runTransfer = async (action: () => Promise<void>, onSaved?: () => void) => {
    if (transferBusy) return;
    setTransferBusy(true); setTransferError("");
    try {
      await withStockTimeout(action());
      onSaved?.();
      void withStockTimeout(Promise.all([refresh(), after()])).catch(() => setTransferError(REFRESH_ERROR));
    } catch (e) {
      setTransferError(stockErrorMessage(e));
      if (isInsufficientStock(e)) {
        void withStockTimeout(after()).catch(() => setTransferError(`${stockErrorMessage(e)} Güncel stok yüklenemedi; internetinizi kontrol edin.`));
      }
    } finally { setTransferBusy(false); }
  };
  const doTransfer = () => void runTransfer(async () => {
    const qty = parseQuantity(tQty);
    if (!tProduct || !fromId || !toId) throw new Error("Ürün, kaynak raf ve hedef raf seçin.");
    if (sameSpot) throw new Error("Kaynak ve hedef aynı olamaz! Farklı bir depo veya raf seçin.");
    if (qty === null) throw new Error("Geçerli bir miktar girin (0'dan büyük).");
    const quantityError = getPieceQuantityError(tProduct.unit, qty);
    if (quantityError) throw new Error(quantityError);
    await db.transferStock(tProduct.code, fromId, toId, qty);
  }, () => setTQty(""));
  const resolve = (id: string, accept: boolean) => {
    if (!window.confirm(accept ? "Transfer teslim alınsın mı? Stok hedef depoya eklenecek." : "Transfer reddedilsin mi? Stok kaynak depoya geri dönecek.")) return;
    void runTransfer(() => db.resolveTransfer(id, accept));
  };
  const incoming = pending.filter((t) => shelfOf(t.to_shelf_id)?.warehouse_id === warehouseId);
  const outgoing = pending.filter((t) => shelfOf(t.from_shelf_id)?.warehouse_id === warehouseId);
  const visiblePending = [...incoming, ...outgoing.filter((t) => !incoming.includes(t))];

  const [hProduct, setHProduct] = useState("all");
  const [hType, setHType] = useState("all");
  const [hUser, setHUser] = useState("all");
  const [hWarehouse, setHWarehouse] = useState(warehouseId);
  const [hFrom, setHFrom] = useState("");
  const [hTo, setHTo] = useState("");
  useEffect(() => { setHWarehouse(warehouseId); }, [warehouseId]);
  const filteredMoves = moves.filter((m) => {
    if (hWarehouse !== "all" && m.warehouse_id !== hWarehouse) return false;
    if (hProduct !== "all" && m.product_code !== hProduct) return false;
    if (hType !== "all" && m.movement_type !== hType) return false;
    if (perm.seeAllHistory && hUser !== "all" && m.created_by !== hUser) return false;
    const time = new Date(m.created_at).getTime();
    if (hFrom && time < new Date(`${hFrom}T00:00:00`).getTime()) return false;
    if (hTo && time > new Date(`${hTo}T23:59:59.999`).getTime()) return false;
    return true;
  });
  const resetHistoryFilters = () => { setHProduct("all"); setHType("all"); setHUser("all"); setHWarehouse(warehouseId); setHFrom(""); setHTo(""); };

  const [correction, setCorrection] = useState<db.Movement | null>(null);
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionError, setCorrectionError] = useState("");
  const [correctionBusy, setCorrectionBusy] = useState(false);
  const corrected = new Set(moves.map((m) => m.correction_of).filter(Boolean));
  const eligible = (m: db.Movement) => canCorrectMovement(perm.addStock && perm.removeStock, m)
    && warehouses.some((w) => w.id === m.warehouse_id) && !corrected.has(m.id);
  const openCorrection = (m: db.Movement) => {
    if (!eligible(m)) return;
    setCorrection(m); setCorrectionReason(""); setCorrectionError("");
  };
  const saveCorrection = async () => {
    if (!correction || correctionBusy) return;
    if (!correctionReason.trim()) { setCorrectionError("Düzeltme açıklaması zorunludur."); return; }
    setCorrectionBusy(true); setCorrectionError("");
    try {
      await withStockTimeout(db.correctMovement(correction.id, correctionReason));
      setCorrection(null);
      await run(async () => { await withStockTimeout(Promise.all([refresh(), after()])); });
    } catch (e) {
      setCorrectionError(stockErrorMessage(e));
      if (isInsufficientStock(e)) void withStockTimeout(after()).catch(() => setCorrectionError(REFRESH_ERROR));
    } finally { setCorrectionBusy(false); }
  };

  const input = "w-full min-w-0 max-w-full rounded-lg border border-input bg-card px-2 py-1.5 text-sm text-foreground disabled:cursor-not-allowed disabled:opacity-60";
  const btn = "inline-flex min-w-0 items-center justify-center rounded-lg bg-primary px-3 py-1.5 text-sm font-bold text-primary-foreground hover:brightness-110 disabled:opacity-50";
  const card = "overflow-hidden rounded-2xl border border-border bg-card";
  const head = "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 border-b border-border px-4 py-3 sm:flex sm:px-5";
  const who = (id: string | null) => users.find((u) => u.id === id)?.name ?? (id === userId ? "Siz" : "—");

  const updateCountItem = (itemId: string, patch: Partial<Pick<db.CountItem, "counted" | "adjustment_reason">>) => {
    setCount((c) => c && { ...c, items: c.items.map((x) => x.id === itemId ? { ...x, ...patch } : x) });
  };
  const updateCounted = (itemId: string, raw: string) => {
    const value = raw.trim();
    const n = value === "" ? null : Number(value.replace(",", "."));
    if (n === null || (Number.isFinite(n) && n >= 0)) updateCountItem(itemId, { counted: n });
  };
  const difference = (item: db.CountItem) => item.counted === null ? null : item.counted - item.expected;
  const countedInput = (item: db.CountItem, readOnly: boolean) => (
    <input type="number" min="0" step="any" inputMode="decimal" aria-label={`${nameOf(item.product_code)} sayılan`}
      value={item.counted ?? ""} disabled={readOnly} className={`${input} sm:w-24`}
      onChange={(e) => updateCounted(item.id, e.target.value)} />
  );
  const reasonInput = (item: db.CountItem, readOnly: boolean) => {
    const diff = difference(item);
    return (
      <input aria-label={`${nameOf(item.product_code)} düzeltme nedeni`} value={item.adjustment_reason ?? ""} disabled={readOnly}
        required={diff !== null && diff !== 0} placeholder={diff !== null && diff !== 0 ? "Zorunlu — farkın nedenini yazın" : "Fark yoksa gerekmez"}
        className={input} onChange={(e) => updateCountItem(item.id, { adjustment_reason: e.target.value })} />
    );
  };
  const [countBusy, setCountBusy] = useState(false);
  const submitCount = () => {
    if (!count || countBusy) return;
    const draft = count;
    setCountBusy(true);
    void run(async () => {
      try {
        const latest = await withStockTimeout(db.loadOpenCount(warehouseId));
        if (!latest || latest.id !== draft.id || latest.status !== "acik") throw new Error("Açık sayım bulunamadı.");
        const entries = latest.items.map((i) => {
          const old = draft.items.find((x) => x.id === i.id);
          return old ? { ...i, counted: old.counted, adjustment_reason: old.adjustment_reason } : i;
        });
        setCount({ ...latest, items: entries });
        const reasonError = countSubmissionError(entries.map((i) => ({ expected: i.expected, counted: i.counted, adjustmentReason: i.adjustment_reason })));
        if (reasonError) throw new Error(reasonError);
        await withStockTimeout(Promise.all(entries.map((i) => db.setCountEntry(i.id, i.counted, i.adjustment_reason))));
        await withStockTimeout(db.submitCount(draft.id));
        await refresh();
      } catch (e) {
        // Gönderme anında stok değişmişse yeni bekleneni al; kullanıcı girişlerini koru.
        await refresh().catch(() => undefined);
        throw e;
      } finally { setCountBusy(false); }
    });
  };

  return (
    <>
      <Dialog open={!!correction} onOpenChange={(open) => { if (!open && !correctionBusy) setCorrection(null); }}>
        <DialogContent className="max-h-[90vh] w-[calc(100%_-_2rem)] min-w-0 overflow-y-auto p-4 sm:p-6">
          <DialogHeader><DialogTitle>Düzeltme kaydı oluştur</DialogTitle>
            <DialogDescription>Eski kayıt değişmez. Aynı parti ve rafta ters yönde yeni bir hareket oluşturulur.</DialogDescription></DialogHeader>
          {correction && <p className="min-w-0 break-words rounded-lg bg-muted p-3 text-sm">{nameOf(correction.product_code)} · {whName(correction.warehouse_id)} · {correction.shelf_name}<br />Yeni hareket: <b>{-correction.quantity} {unitOf(correction.product_code)}</b></p>}
          <label className="grid min-w-0 gap-1 text-sm font-semibold">Düzeltme açıklaması
            <textarea className={input} rows={3} value={correctionReason} disabled={correctionBusy} onChange={(e) => setCorrectionReason(e.target.value)} /></label>
          {correctionError && <p role="alert" className="text-sm font-bold text-destructive">{correctionError}</p>}
          {correctionError === CONNECTION_ERROR && <p className="text-xs text-muted-foreground">Yanıt alınamadığı için işlem kaydedilmiş olabilir. Tekrar denemeden önce hareket geçmişini kontrol edin.</p>}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
            <button className="min-w-0 rounded-lg border border-border px-3 py-2 text-sm font-semibold" disabled={correctionBusy} onClick={() => setCorrection(null)}>Vazgeç</button>
            <button className={btn} disabled={correctionBusy} onClick={() => void saveCorrection()}>{correctionBusy ? "Kaydediliyor..." : "Düzeltme kaydı oluştur"}</button>
          </div>
        </DialogContent>
      </Dialog>
      {perm.transfer && (
        <section id="transferler" className={`${card} scroll-mt-4`}>
          <div className={head}><ArrowLeftRight className="size-5 shrink-0 text-primary" /><h2 className="min-w-0 font-display text-xl font-bold text-foreground">Depo / Raf Transferi</h2></div>
          <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-6">
            <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">Ürün
              <select className={input} value={tCode} onChange={(e) => { setTCode(e.target.value); setTFrom(""); setTTo(""); }}>
                <option value="">Seçin</option>
                {products.filter((p) => p.stock > 0).map((p) => <option key={p.code} value={p.code}>{p.name} ({p.stock} {p.unit})</option>)}
              </select></label>
            <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">Kaynak raf ({whName(warehouseId)})
              <select className={input} value={fromId} onChange={(e) => setTFrom(e.target.value)}>
                <option value="">Seçin</option>
                {srcShelves.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select></label>
            <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">Hedef depo
              <select className={input} value={tToWh} onChange={(e) => { setTToWh(e.target.value); setTTo(""); }}>
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select></label>
            <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">Hedef raf
              <select className={input} value={toId} onChange={(e) => setTTo(e.target.value)}>
                <option value="">Seçin</option>
                {dstShelves.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select></label>
            <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">Miktar{tProduct ? ` (${tProduct.unit})` : ""}
              <input type="number" min="0" step={tProduct?.unit.trim().toLowerCase() === "adet" ? "1" : "any"} inputMode="decimal" className={input} value={tQty} onChange={(e) => setTQty(e.target.value)} /></label>
            <button className={`${btn} w-full self-end sm:w-auto`} onClick={doTransfer} disabled={!tCode || sameSpot || transferBusy}>{transferBusy ? "Kaydediliyor..." : "Transfer Et"}</button>
          </div>
          {transferError && <p role="alert" className="px-4 pb-4 text-sm font-bold text-destructive sm:px-5">{transferError}</p>}
          {transferError === CONNECTION_ERROR && <p className="px-4 pb-4 text-xs text-muted-foreground sm:px-5">Yanıt alınamadığı için işlem kaydedilmiş olabilir. Tekrar denemeden önce hareket geçmişini kontrol edin.</p>}
          <p className="px-4 pb-4 text-xs text-muted-foreground sm:px-5">
            {sameSpot ? <span className="font-semibold text-destructive">Kaynak ve hedef aynı olamaz! Farklı bir depo veya raf seçin.</span>
              : tToWh === warehouseId ? "Aynı depo içinde transfer hemen gerçekleşir." : "Depolar arası transfer \"Yolda\" başlar; hedef depoda teslim alınınca stoğa eklenir."}
            {" "}SKT'si en yakın parti önce aktarılır; SKT'si geçmiş parti transfer edilemez.</p>
          {loading && visiblePending.length === 0 ? (
            <p role="status" className="border-t border-border px-4 py-4 text-sm text-muted-foreground sm:px-5">Transferler yükleniyor…</p>
          ) : visiblePending.length === 0 ? (
            <p className="border-t border-border px-4 py-4 text-sm text-muted-foreground sm:px-5">Bu depoda yoldaki transfer bulunmuyor.</p>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {visiblePending.map((t) => (
                <li key={t.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 px-4 py-3 text-sm sm:flex sm:flex-wrap sm:gap-3 sm:px-5">
                  <span className="w-fit rounded-full bg-warning/20 px-2 py-0.5 text-xs font-bold text-foreground">Yolda</span>
                  <span className="min-w-0 flex-1 break-words"><b className="text-foreground">{nameOf(t.product_code)}</b> · {t.quantity} {unitOf(t.product_code)}
                    <span className="block break-words text-xs text-muted-foreground">{shelfLabel(t.from_shelf_id)} → {shelfLabel(t.to_shelf_id)} · {new Date(t.created_at).toLocaleString("tr-TR")}</span></span>
                  {incoming.includes(t) ? (
                    <div className="col-span-2 grid grid-cols-2 gap-2 sm:col-auto sm:ml-auto sm:flex">
                      <button disabled={transferBusy} className={`${btn} w-full sm:w-auto`} onClick={() => resolve(t.id, true)}>Teslim Al</button>
                      <button disabled={transferBusy} className="w-full rounded-lg border border-destructive px-3 py-1.5 text-sm font-bold text-destructive hover:bg-destructive/10 disabled:opacity-50 sm:w-auto" onClick={() => resolve(t.id, false)}>Reddet</button>
                    </div>
                  ) : <span className="col-span-2 text-xs text-muted-foreground sm:col-auto sm:ml-auto">Hedef depoda onay bekliyor</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {perm.count && (
        <section id="sayim" className={`${card} scroll-mt-4`}>
          <div className={head}><ClipboardCheck className="size-5 shrink-0 text-primary" /><h2 className="min-w-0 font-display text-xl font-bold text-foreground">Sayım</h2>
            {count && <span className="col-span-2 w-fit rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-foreground sm:col-auto sm:ml-auto">{count.status === "onay_bekliyor" ? "Onay Bekliyor" : "Açık sayım"} · {new Date(count.created_at).toLocaleString("tr-TR")}</span>}
          </div>
          {loading && !count ? (
            <p role="status" className="p-4 text-sm text-muted-foreground sm:p-5">Sayım bilgileri yükleniyor…</p>
          ) : !count ? (
            <div className="grid gap-3 p-4 sm:flex sm:items-center sm:justify-between sm:p-5">
              <p className="min-w-0 text-sm text-muted-foreground">Bu depoda açık veya onay bekleyen sayım yok.</p>
              <button className={`${btn} w-full sm:w-auto`} onClick={() => void run(async () => { await db.startCount(warehouseId); await refresh(); })}>Sayım Başlat</button>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-border md:hidden">
                {count.items.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">Sayılacak stok yok.</li>}
                {count.items.map((i) => {
                  const diff = difference(i);
                  const readOnly = count.status === "onay_bekliyor" || countBusy;
                  return (
                    <li key={i.id} className="grid min-w-0 gap-3 px-4 py-4">
                      <div className="min-w-0">
                        <p className="break-words font-semibold text-foreground">{nameOf(i.product_code)}</p>
                        <p className="text-xs text-muted-foreground">{shelfOf(i.shelf_id)?.name ?? "—"}</p>
                      </div>
                      <dl className="grid grid-cols-2 gap-2 text-sm">
                        <div className="min-w-0 rounded-lg bg-muted px-3 py-2"><dt className="text-xs text-muted-foreground">Beklenen</dt><dd className="font-semibold text-foreground">{i.expected} {unitOf(i.product_code)}</dd></div>
                        <div className="min-w-0 rounded-lg bg-muted px-3 py-2"><dt className="text-xs text-muted-foreground">Fark</dt><dd className={`font-bold ${diff === null || diff === 0 ? "text-muted-foreground" : "text-destructive"}`}>{diff === null ? "—" : diff > 0 ? `+${diff}` : diff} {diff !== null && diff !== 0 ? unitOf(i.product_code) : ""}</dd></div>
                      </dl>
                      <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">Sayılan{unitOf(i.product_code) && ` (${unitOf(i.product_code)})`}{countedInput(i, readOnly)}</label>
                      <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">Düzeltme Nedeni{reasonInput(i, readOnly)}</label>
                    </li>
                  );
                })}
              </ul>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-sm">
                  <thead className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>{["Ürün", "Raf", "Beklenen", "Sayılan", "Fark", "Düzeltme Nedeni"].map((h) => <th key={h} className="px-4 py-2 font-semibold">{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {count.items.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">Sayılacak stok yok.</td></tr>}
                    {count.items.map((i) => {
                      const diff = difference(i);
                      const readOnly = count.status === "onay_bekliyor" || countBusy;
                      return (
                        <tr key={i.id} className="border-t border-border align-top">
                          <td className="px-4 py-2 font-semibold text-foreground">{nameOf(i.product_code)}</td>
                          <td className="px-4 py-2 text-muted-foreground">{shelfOf(i.shelf_id)?.name ?? "—"}</td>
                          <td className="px-4 py-2 text-muted-foreground">{i.expected} {unitOf(i.product_code)}</td>
                          <td className="px-4 py-2">{countedInput(i, readOnly)}</td>
                          <td className={`px-4 py-2 font-bold ${diff === null || diff === 0 ? "text-muted-foreground" : "text-destructive"}`}>{diff === null ? "—" : diff > 0 ? `+${diff}` : diff} {diff !== null && diff !== 0 ? unitOf(i.product_code) : ""}</td>
                          <td className="min-w-56 px-4 py-2">{reasonInput(i, readOnly)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="grid gap-3 border-t border-border px-4 py-3 sm:flex sm:flex-wrap sm:items-center sm:justify-end sm:px-5">
                {count.status === "acik" ? (
                  <><p className="min-w-0 text-xs text-muted-foreground sm:mr-auto">Beklenen miktar gönderme anındaki güncel raf stoğudur. Farkı olan her ürün için neden yazın. Onaya göndermek stoğu değiştirmez.</p>
                    <button className={`${btn} w-full sm:w-auto`} disabled={countBusy} onClick={submitCount}>{countBusy ? "Kaydediliyor..." : "Sayımı Onaya Gönder"}</button></>
                ) : perm.approveCount ? (
                  <><p className="min-w-0 text-xs text-muted-foreground sm:mr-auto">Onaylandığında farklar sayım düzeltmesi olarak işlenir.</p>
                    <button className={`${btn} w-full sm:w-auto`} onClick={() => { if (window.confirm("Sayım onaylansın mı? Farklar stoğa işlenecek.")) void run(async () => { await db.approveCount(count.id); await refresh(); await onChanged(); }); }}>Sayımı Onayla</button></>
                ) : <p className="text-sm font-semibold text-muted-foreground">Müdür onayı bekleniyor; gerçek depo stoğu henüz değiştirilmedi.</p>}
              </div>
            </>
          )}
        </section>
      )}

      <section id="hareket-gecmisi" className={`${card} scroll-mt-4`}>
        <div className={head}><History className="size-5 shrink-0 text-primary" /><h2 className="min-w-0 font-display text-xl font-bold text-foreground">{perm.seeAllHistory ? "Stok Hareket Geçmişi" : "İşlemlerim"}</h2>
          <span className="col-span-2 flex w-fit items-center gap-1 text-xs font-semibold text-muted-foreground sm:col-auto sm:ml-auto"><LockKeyhole className="size-3.5 shrink-0" />Değiştirilemez kayıtlar</span>
        </div>
        <div className="grid gap-3 border-b border-border p-4 sm:grid-cols-2 lg:grid-cols-5">
          <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">Ürün
            <select aria-label="Geçmiş ürün filtresi" className={input} value={hProduct} onChange={(e) => setHProduct(e.target.value)}>
              <option value="all">Tüm ürünler</option>{products.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
            </select></label>
          <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">İşlem türü
            <select aria-label="Geçmiş işlem türü filtresi" className={input} value={hType} onChange={(e) => setHType(e.target.value)}>
              <option value="all">Tüm işlemler</option>{Object.entries(TYPE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
          <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">Depo
            <select aria-label="Geçmiş depo filtresi" className={input} value={hWarehouse} onChange={(e) => setHWarehouse(e.target.value)}>
              <option value="all">Tüm depolar</option>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select></label>
          <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">Başlangıç
            <input aria-label="Geçmiş başlangıç tarihi" type="date" className={input} value={hFrom} onChange={(e) => setHFrom(e.target.value)} /></label>
          {perm.seeAllHistory && <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">Kullanıcı
            <select aria-label="Geçmiş kullanıcı filtresi" className={input} value={hUser} onChange={(e) => setHUser(e.target.value)}>
              <option value="all">Tüm kullanıcılar</option>
              {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select></label>}
          <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">Bitiş
            <input aria-label="Geçmiş bitiş tarihi" type="date" className={input} value={hTo} onChange={(e) => setHTo(e.target.value)} /></label>
          <button className="w-full justify-self-start text-left text-xs font-semibold text-primary hover:underline sm:col-span-2 sm:w-auto lg:col-span-5" onClick={resetHistoryFilters}>Filtreleri Temizle</button>
        </div>
        {loading && moves.length === 0 ? <p role="status" className="p-4 text-sm text-muted-foreground sm:p-5">İşlem geçmişi yükleniyor…</p>
          : filteredMoves.length === 0 ? <p className="p-4 text-sm text-muted-foreground sm:p-5">{moves.length === 0 ? "Henüz kayıtlı işlem yok." : "Filtrelere uygun işlem bulunamadı."}</p> : (
          <ul className="max-h-96 divide-y divide-border overflow-y-auto">
            {filteredMoves.map((m) => (
              <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 px-4 py-3 text-sm sm:gap-3 sm:px-5">
                <div className="min-w-0 break-words">
                  {eligible(m) ? <button className="text-left font-semibold text-foreground hover:text-primary" onClick={() => openCorrection(m)} aria-label={`${nameOf(m.product_code)} ${TYPE_LABEL[m.movement_type]} kaydını aç`}>{nameOf(m.product_code)} · <span className="font-medium text-muted-foreground">{TYPE_LABEL[m.movement_type] ?? m.movement_type}</span></button>
                    : <p className="font-semibold text-foreground">{nameOf(m.product_code)} · <span className="font-medium text-muted-foreground">{TYPE_LABEL[m.movement_type] ?? m.movement_type}</span></p>}
                  <p className="text-xs text-muted-foreground">{whName(m.warehouse_id)} · {m.shelf_name} · {new Date(m.created_at).toLocaleString("tr-TR")} · {who(m.created_by)}</p>
                  {m.note && <p className="mt-1 text-xs text-foreground"><span className="font-semibold">Açıklama:</span> {m.note}</p>}
                  {eligible(m) && <button className="mt-1 text-left text-xs font-semibold text-primary hover:underline" onClick={() => openCorrection(m)}>Düzeltme kaydı oluştur</button>}
                  {corrected.has(m.id) && <p className="mt-1 text-xs text-muted-foreground">Düzeltme kaydı oluşturuldu; orijinal kayıt korunuyor.</p>}
                  {m.correction_of && <p className="mt-1 break-all text-xs text-muted-foreground">Düzeltilen hareket: {m.correction_of}</p>}
                </div>
                <span className={`whitespace-nowrap text-right text-xs font-bold sm:text-sm ${m.quantity < 0 ? "text-destructive" : "text-success"}`}>{m.quantity > 0 ? `+${m.quantity}` : m.quantity} {unitOf(m.product_code)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
