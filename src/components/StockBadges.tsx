import { getExpiryStatus, type ExpiryStatus, type Status } from "@/lib/inventory";

const badge = "inline-flex w-fit items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold";

function ExpiryStatusBadge({ status }: { status: ExpiryStatus }) {
  const expired = status === "expired";
  return (
    <span className={`${badge} ${expired ? "bg-destructive text-destructive-foreground" : "bg-warning text-foreground"}`}>
      {expired ? "SKT Geçmiş" : "SKT Yaklaşıyor"}
    </span>
  );
}

export function ExpiryBadge({ expiry }: { expiry: string | null }) {
  const status = getExpiryStatus(expiry);
  return status ? <ExpiryStatusBadge status={status} /> : null;
}

/** Ürün özetinde her geçerli SKT uyarı türünü bir kez gösterir. */
export function ExpirySummaryBadges({ batches }: { batches: { quantity: number; expiry: string | null }[] }) {
  const statuses = new Set(batches.filter((b) => b.quantity > 0).map((b) => getExpiryStatus(b.expiry)).filter((s) => s !== null));
  if (statuses.size === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5" aria-label="Son kullanma tarihi uyarıları">
      {statuses.has("expired") && <ExpiryStatusBadge status="expired" />}
      {statuses.has("soon") && <ExpiryStatusBadge status="soon" />}
    </div>
  );
}

export function StatusBadge({ s }: { s: Status }) {
  const cls = s === "Yeterli" ? "bg-success/15 text-success" : s === "Kritik" ? "bg-destructive/12 text-destructive" : "animate-blink bg-destructive text-destructive-foreground";
  const label = s === "Kritik" ? "KRİTİK" : s === "Tükendi" ? "TÜKENDİ" : s;
  return <span className={`${badge} ${cls}`}>{label}</span>;
}
