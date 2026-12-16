import type { Product } from "@/lib/inventory";
import type { Batch, Shelf, Warehouse } from "@/lib/warehouse";
import { ExpiryBadge, ExpirySummaryBadges } from "@/components/StockBadges";

const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString("tr-TR") : "Tarihsiz");

/** Birim, toplam stok, depo/raf dağılımı, SKT'li partiler ve kritik eşik. */
export function ProductStockDetails({ product: p, batches, shelves, warehouses }: {
  product: Product; batches: Batch[]; shelves: Shelf[]; warehouses: Warehouse[];
}) {
  const own = batches.filter((b) => b.product_code === p.code);
  const total = own.reduce((s, b) => s + b.quantity, 0);
  const byShelf = new Map<string, number>();
  for (const b of own) byShelf.set(b.shelf_id, (byShelf.get(b.shelf_id) ?? 0) + b.quantity);
  const shelfOf = (id: string) => shelves.find((s) => s.id === id);
  const whName = (id?: string) => warehouses.find((w) => w.id === id)?.name ?? "—";
  const place = (id: string) => { const s = shelfOf(id); return `${whName(s?.warehouse_id)} · ${s?.name ?? "Raf"}`; };
  const fact = "min-w-0 rounded-lg bg-muted px-3 py-2";
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <dl className="grid gap-2 min-[380px]:grid-cols-3">
        <div className={fact}><dt className="text-xs text-muted-foreground">Birim</dt><dd className="font-bold text-foreground">{p.unit}</dd></div>
        <div className={fact}><dt className="text-xs text-muted-foreground">Toplam stok</dt><dd className="break-words font-bold text-foreground">{total} {p.unit}</dd></div>
        <div className={fact}><dt className="text-xs text-muted-foreground">Kritik eşik</dt><dd className="break-words font-bold text-foreground">{p.threshold} {p.unit}</dd></div>
      </dl>
      <ExpirySummaryBadges batches={own} />
      <div className="min-w-0">
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Depo ve raflar</p>
        {byShelf.size === 0 ? <p className="text-muted-foreground">Yetkili olduğunuz depolarda stok yok.</p> : (
          <ul className="grid gap-1">
            {[...byShelf].map(([id, q]) => (
              <li key={id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"><span className="truncate text-foreground">{place(id)}</span><span className="whitespace-nowrap font-semibold text-foreground">{q} {p.unit}</span></li>
            ))}
          </ul>
        )}
      </div>
      <div className="min-w-0">
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Partiler (son kullanma)</p>
        {own.length === 0 ? <p className="text-muted-foreground">Parti yok.</p> : (
          <ul className="grid gap-2">
            {own.map((b) => (
              <li key={b.id} className="grid min-w-0 gap-1.5 rounded-lg bg-muted/60 px-3 py-2">
                <span className="min-w-0 break-words text-muted-foreground">{b.lot_no ? `${b.lot_no} · ` : ""}{place(b.shelf_id)}</span>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-foreground">{b.quantity} {p.unit} · SKT {fmtDate(b.expiry)}</span>
                  <ExpiryBadge expiry={b.expiry} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
