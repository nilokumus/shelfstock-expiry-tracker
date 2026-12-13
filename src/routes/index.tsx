import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import * as db from "@/lib/warehouse";
import { AlertTriangle, Minus, Plus, Package, Snowflake, Wheat, CakeSlice, ShieldCheck, Wallet, Coins, Check, Pencil, Trash2, Trash, LogOut, Users, Warehouse as WarehouseIcon, Search, Info } from "lucide-react";
import {
  SHELVES, getStatus, getStockChangeError, parseQuantity, can, pickWarehouse, searchProducts, PRODUCT_NOT_FOUND, type StaffUser, totalValue as sumValue, averagePrice, criticalProducts,
  type Product, type Role, type ShelfId, type Status,
} from "@/lib/inventory";
import { ProductDialog } from "@/components/ProductDialog";
import { LoginScreen } from "@/components/LoginScreen";
import { StockOperations } from "@/components/StockOperations";
import { ProductStockDetails } from "@/components/ProductStockDetails";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { showInventoryAlert } from "@/lib/inventory-alerts";

const ROLES: Role[] = ["Müdür", "Depo Sorumlusu", "Pastane Şefi", "Stajyer"];
const SHELF_IDS: ShelfId[] = ["kuru", "soguk", "cikolata"];

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { raf?: ShelfId } => {
    const r = search["raf"];
    return SHELF_IDS.includes(r as ShelfId) ? { raf: r as ShelfId } : {};
  },
  head: () => ({
    meta: [
      { title: "Pastane Depo Yönetim Sistemi" },
      { name: "description", content: "Pastane deposu stok, raf ve kritik stok takibi" },
      { property: "og:title", content: "Pastane Depo Yönetim Sistemi" },
      { property: "og:description", content: "Pastane deposu stok, raf ve kritik stok takibi" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const tl = (n: number) => n.toLocaleString("tr-TR", { style: "currency", currency: "TRY" });
const shelfIcon = { kuru: Wheat, soguk: Snowflake, cikolata: CakeSlice };

function Index() {
  const { raf } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState("");
  const reportError = (message: string) => {
    setError(showInventoryAlert(message) ? "" : message);
  };
  const run = async (fn: () => Promise<void>): Promise<boolean> => {
    setError("");
    try { await fn(); return true; } catch (e) { reportError(e instanceof Error ? e.message : "İşlem başarısız oldu."); return false; }
  };
  const [warehouses, setWarehouses] = useState<db.Warehouse[] | null>(null);
  const [shelves, setShelves] = useState<db.Shelf[]>([]);
  const [warehouseId, setWarehouseIdState] = useState<string | null>(null);
  const setWarehouseId = (id: string | null) => {
    setWarehouseIdState(id);
    if (id) sessionStorage.setItem("depo", id); else sessionStorage.removeItem("depo");
  };
  const reload = useCallback(async () => {
    const [us, whs, sh] = await Promise.all([db.loadStaff(), db.loadWarehouses(), db.loadShelves()]);
    setUsers(us); setShelves(sh); setWarehouses(whs);
    setWarehouseIdState((cur) => pickWarehouse(whs.map((w) => w.id), cur ?? sessionStorage.getItem("depo")));
  }, []);
  const [batches, setBatches] = useState<db.Batch[]>([]);
  const [query, setQuery] = useState("");
  const [detail, setDetail] = useState<Product | null>(null);
  const reloadProducts = useCallback(async () => {
    if (!warehouseId) return;
    const [ps, bs] = await Promise.all([db.loadProducts(warehouseId), db.loadBatches()]);
    setProducts(ps); setBatches(bs);
  }, [warehouseId]);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setUserId(data.session?.user.id ?? null); setAuthReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") setUserId(session?.user.id ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!userId) { setProducts([]); setUsers([]); setWarehouses(null); setWarehouseIdState(null); return; }
    void run(reload);
  }, [userId, reload]);
  useEffect(() => { setProducts([]); void run(reloadProducts); }, [reloadProducts]);
  const [ordered, setOrdered] = useState<Set<string>>(new Set());

  const user = users.find((u) => u.id === userId);
  const perm = can(user?.role ?? "Stajyer");
  const finance = perm.seeFinance;
  const anyRowAction = perm.addStock || perm.removeStock || perm.editProduct || perm.deleteProduct;
  const [dialog, setDialog] = useState<{ open: boolean; edit: Product | null }>({ open: false, edit: null });
  const critical = criticalProducts(products);
  const visible = searchProducts(raf ? products.filter((p) => p.shelf === raf) : products, query);
  const notFound = query.trim() !== "" && visible.length === 0;
  const totalValue = sumValue(products);
  const saveProduct = (np: Product) => {
    const old = dialog.edit;
    void run(async () => {
      if (!warehouseId) return;
      await db.saveProduct(np, old, finance, warehouseId);
      setDialog({ open: false, edit: null });
      await reloadProducts();
    });
  };
  const removeProduct = (p: Product) => {
    if (window.confirm(`"${p.name}" silinsin mi?`)) void run(async () => { await db.deleteProduct(p.code); setProducts((ps) => ps.filter((x) => x.code !== p.code)); });
  };
  const clearAll = () => {
    if (window.confirm("Tüm örnek ürünler silinecek. Emin misiniz?")) void run(async () => { await db.deleteAllProducts(); setProducts([]); setOrdered(new Set()); });
  };

  const change = async (code: string, d: number): Promise<boolean> => {
    const product = products.find((p) => p.code === code);
    const message = product ? getStockChangeError(product, d) : "Ürün bulunamadı.";
    if (message) { reportError(message); return false; }
    return run(async () => { if (!warehouseId) return; await db.adjustStock(code, warehouseId, d); await reloadProducts(); });
  };
  const setShelf = (id: ShelfId) => navigate({ to: ".", search: raf === id ? {} : { raf: id } });

  if (!authReady || (userId && !user && !error)) {
    return <div className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">Yükleniyor…</div>;
  }
  if (!user) return <LoginScreen />;
  const signOut = () => { setDialog({ open: false, edit: null }); sessionStorage.removeItem("depo"); void supabase.auth.signOut(); };
  if (!warehouses) {
    return <div className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">{error || "Yükleniyor…"}</div>;
  }
  if (!warehouseId) {
    return (
      <div className="grid min-h-screen place-items-center bg-linear-to-b from-secondary to-background px-4 font-sans">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-lg">
          <h1 className="font-display text-2xl font-bold text-foreground">Depo Seçin</h1>
          <p className="mb-5 text-sm text-muted-foreground">Merhaba {user.name}, çalışmak istediğiniz depoyu seçin.</p>
          {warehouses.length === 0 ? (
            <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">Henüz hiçbir depoya yetkiniz yok. Müdürünüzle görüşün.</p>
          ) : (
            <div className="grid gap-2">
              {warehouses.map((w) => (
                <button key={w.id} onClick={() => setWarehouseId(w.id)}
                  className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left font-semibold text-foreground hover:bg-secondary">
                  <WarehouseIcon className="size-5 text-primary" />{w.name}
                </button>
              ))}
            </div>
          )}
          <button onClick={signOut} className="mt-5 flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"><LogOut className="size-4" />Çıkış Yap</button>
        </div>
      </div>
    );
  }
  const currentWarehouse = warehouses.find((w) => w.id === warehouseId);
  const rowActions = (p: Product) => (
                        <div className="flex items-center gap-1.5">
                          {perm.removeStock && <button aria-label={`${p.name} stok düş`} onClick={() => void change(p.code, -1)}
                            className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-foreground hover:bg-secondary"><Minus className="size-3.5" />Stok Düş</button>}
                          {perm.addStock && <button aria-label={`${p.name} stok ekle`} onClick={() => void change(p.code, 1)}
                            className="flex items-center gap-1 whitespace-nowrap rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground hover:brightness-110"><Plus className="size-3.5" />Stok Ekle</button>}
                          {(perm.addStock || perm.removeStock) && <QuickQuantity name={p.name} unit={p.unit} canAdd={perm.addStock} canRemove={perm.removeStock}
                            onApply={(delta) => change(p.code, delta)} onInvalid={() => reportError("Geçerli bir miktar girin (0'dan büyük).")} />}
                          {perm.editProduct && <button aria-label={`${p.name} düzenle`} title="Düzenle" onClick={() => setDialog({ open: true, edit: p })}
                            className="grid size-8 place-items-center rounded-lg text-primary hover:bg-secondary"><Pencil className="size-4" /></button>}
                          {perm.deleteProduct && <button aria-label={`${p.name} sil`} title="Sil" onClick={() => removeProduct(p)}
                            className="grid size-8 place-items-center rounded-lg text-primary hover:bg-secondary"><Trash2 className="size-4" /></button>}
                        </div>
  );

  return (
    <div className="min-h-screen bg-background font-sans">
      <header className="border-b border-border bg-card/70 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="grid size-11 place-items-center rounded-xl bg-primary text-primary-foreground"><CakeSlice className="size-6" /></div>
            <div>
              <h1 className="font-display text-2xl font-bold text-foreground">Pastane Depo Yönetim Sistemi</h1>
              <p className="text-sm text-muted-foreground">Stok, raf ve son kullanma takibi</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
          {perm.addProduct && <button onClick={() => setDialog({ open: true, edit: null })}
            className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground hover:brightness-110">
            <Plus className="size-4" />Yeni Ürün Ekle
          </button>}
          {warehouses.length > 1 ? (
            <select aria-label="Depo" value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}
              className="rounded-xl border border-border bg-card px-3 py-2.5 text-sm font-semibold text-foreground">
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          ) : (
            <span className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2.5 text-sm font-semibold text-foreground"><WarehouseIcon className="size-4 text-primary" />{currentWarehouse?.name}</span>
          )}
          <div className="flex items-center gap-2 rounded-xl border border-border bg-secondary px-3 py-1.5">
            <div className="text-right leading-tight">
              <p className="text-sm font-semibold text-foreground">{user.name}</p>
              <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground"><ShieldCheck className="size-3" />{user.role}</span>
            </div>
          </div>
          <button onClick={signOut}
            className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2.5 text-sm font-semibold text-foreground hover:bg-secondary">
            <LogOut className="size-4" />Çıkış Yap
          </button>
          </div>
        </div>
      </header>
      <ProductDialog open={dialog.open} onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))} initial={dialog.edit}
        existingCodes={products.map((p) => p.code)} onSave={saveProduct} showPrice={finance} />

      <main className="mx-auto max-w-7xl space-y-8 px-6 py-8">
        {error && <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm font-bold text-destructive">{error}</p>}
        {/* Kritik stok paneli */}
        {perm.seeCritical && <section className="overflow-hidden rounded-2xl border-2 border-destructive/40 bg-destructive/5">
          <div className="flex items-center gap-3 bg-destructive px-5 py-3 text-destructive-foreground">
            <AlertTriangle className="size-5 animate-pulse" />
            <h2 className="font-bold tracking-wide">DİKKAT: KRİTİK STOK UYARISI</h2>
            <span className="ml-auto rounded-full bg-destructive-foreground/20 px-2.5 py-0.5 text-sm font-semibold">{critical.length} ürün</span>
          </div>
          {critical.length === 0 ? (
            <p className="p-5 text-sm text-muted-foreground">Tüm ürünler yeterli seviyede. 🎉</p>
          ) : (
            <ul className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
              {critical.map((p) => {
                const st = getStatus(p);
                const done = ordered.has(p.code);
                return (
                  <li key={p.code} className="flex items-center gap-3 rounded-xl border border-destructive/20 bg-card p-3">
                    <span className="animate-blink inline-block size-3 shrink-0 rounded-full bg-destructive" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-foreground">{p.name}</p>
                      <p className="text-xs text-muted-foreground">
                        <span className="animate-blink mr-1.5 rounded bg-destructive px-1.5 py-0.5 font-bold text-destructive-foreground">{st.toUpperCase()}</span>
                        {p.stock} / {p.threshold} {p.unit}
                      </p>
                    </div>
                    {perm.orderCritical && <button disabled={done} onClick={() => setOrdered((s) => new Set(s).add(p.code))}
                      className="shrink-0 rounded-lg bg-destructive px-3 py-2 text-xs font-bold text-destructive-foreground transition hover:brightness-110 disabled:bg-success">
                      {done ? <span className="flex items-center gap-1"><Check className="size-3.5" />Sipariş Verildi</span> : "Acil Sipariş Ver"}
                    </button>}
                  </li>
                );
              })}
            </ul>
          )}
        </section>}

        {/* Finans kartları */}
        {finance && (
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat icon={Wallet} label="Toplam Depo Değeri" value={tl(totalValue)} />
            <Stat icon={Coins} label="Ortalama Birim Fiyat" value={tl(averagePrice(products))} />
            <Stat icon={Users} label="Personel" value={`${users.length} kişi`} />
            <Stat icon={Package} label="Ürün Çeşidi" value={`${products.length} kalem`} />
          </section>
        )}

        {/* 3D depo haritası */}
        <section>
          <div className="mb-3 flex items-end justify-between">
            <h2 className="font-display text-xl font-bold text-foreground">Depo Yerleşim Haritası</h2>
            {raf && <button onClick={() => navigate({ to: ".", search: {} })} className="text-sm font-medium text-primary underline">Tüm rafları göster</button>}
          </div>
          <div className="rounded-2xl bg-linear-to-b from-secondary to-muted p-8 [perspective:1200px]">
            <div className="grid gap-10 rounded-xl border border-border bg-card/60 p-10 sm:grid-cols-3 [transform:rotateX(28deg)] [transform-style:preserve-3d]">
              {SHELVES.map((s) => {
                const Icon = shelfIcon[s.id];
                const items = products.filter((p) => p.shelf === s.id);
                const crit = items.filter((p) => getStatus(p) !== "Yeterli").length;
                const active = raf === s.id;
                return (
                  <button key={s.id} onClick={() => setShelf(s.id)} aria-pressed={active}
                    className={`group relative rounded-xl text-left transition-transform duration-300 [transform-style:preserve-3d] hover:[transform:translateZ(30px)] ${active ? "[transform:translateZ(40px)]" : ""}`}>
                    <div className={`relative z-10 rounded-xl border-2 p-5 shadow-[0_18px_0_-2px_var(--primary),0_30px_40px_-10px_color-mix(in_oklab,var(--primary)_45%,transparent)] transition ${active ? "border-accent-foreground bg-accent" : "border-primary/30 bg-card"}`}>
                      <div className="mb-3 grid grid-cols-4 gap-1.5">
                        {items.slice(0, 8).map((p) => {
                          const st = getStatus(p);
                          return <span key={p.code} title={p.name} className={`h-5 rounded-sm ${st === "Yeterli" ? "bg-success/80" : st === "Kritik" ? "animate-blink bg-destructive/70" : "animate-blink bg-destructive"}`} />;
                        })}
                      </div>
                      <div className="flex items-center gap-2">
                        <Icon className="size-5 text-primary" />
                        <p className="font-bold text-foreground">{s.name}</p>
                      </div>
                      <p className="text-xs text-muted-foreground">{s.desc} · {items.length} ürün</p>
                      {crit > 0 && <span className="absolute -top-2 -right-2 rounded-full bg-destructive px-2 py-0.5 text-xs font-bold text-destructive-foreground">{crit} kritik</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Ürün tablosu */}
        <section className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <h2 className="font-display text-xl font-bold text-foreground">Ürünler {raf && <span className="text-base font-medium text-muted-foreground">— {SHELVES.find((s) => s.id === raf)?.name}</span>}</h2>
            <div className="flex items-center gap-2">
              {perm.deleteProduct && <button onClick={clearAll} disabled={products.length === 0}
                className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-semibold text-foreground hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40">
                <Trash className="size-4" />Örnek Verileri Temizle
              </button>}
            </div>
          </div>
          <div className="border-b border-border px-5 py-3">
            <label className="relative block">
              <span className="sr-only">Ürün ara</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ürün kodu veya adıyla ara…"
                className="w-full rounded-lg border border-input bg-card py-2.5 pl-9 pr-3 text-sm text-foreground" />
            </label>
            {notFound && <p role="alert" className="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm font-bold text-destructive">{PRODUCT_NOT_FOUND}</p>}
          </div>
          {/* Telefon: kart görünümü */}
          <ul className="divide-y divide-border md:hidden">
            {visible.length === 0 && !notFound && <li className="px-5 py-10 text-center text-sm text-muted-foreground">Henüz ürün yok.</li>}
            {visible.map((p) => (
              <li key={p.code} className="grid gap-3 px-5 py-4">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">{p.name}</p>
                    <p className="truncate font-mono text-xs text-muted-foreground">{p.code} · {p.category}</p>
                  </div>
                  <StatusBadge s={getStatus(p)} />
                </div>
                <p className="text-sm text-foreground">Bu depoda: <b>{p.stock} {p.unit}</b>{finance && <span className="text-muted-foreground"> · {tl(p.price)}</span>}</p>
                <ProductStockDetails product={p} batches={batches} shelves={shelves} warehouses={warehouses} />
                {anyRowAction && <div className="overflow-x-auto">{rowActions(p)}</div>}
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  {["Ürün Kodu", "Ürün Adı", "Kategori", "Mevcut Stok", "Kritik Eşik", "Son Kullanma Tarihi", ...(finance ? ["Birim Fiyat"] : []), "Durum", ...(anyRowAction ? ["Hızlı İşlem"] : [])].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 && !notFound && (
                  <tr><td colSpan={7 + (finance ? 1 : 0) + (anyRowAction ? 1 : 0)} className="px-4 py-10 text-center text-muted-foreground">Henüz ürün yok. "Yeni Ürün Ekle" ile kendi ürünlerinizi ekleyin.</td></tr>
                )}
                {visible.map((p) => {
                  const st = getStatus(p);
                  return (
                    <tr key={p.code} className="border-t border-border hover:bg-muted/50">
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{p.code}</td>
                      <td className="px-4 py-3 font-semibold text-foreground">
                        <button onClick={() => setDetail(p)} className="flex items-center gap-1.5 text-left hover:text-primary hover:underline" aria-label={`${p.name} detay`}>{p.name}<Info className="size-3.5 shrink-0 text-muted-foreground" /></button>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{p.category}</td>
                      <td className="px-4 py-3 font-semibold text-foreground">{p.stock} {p.unit}</td>
                      <td className="px-4 py-3 text-muted-foreground">{p.threshold} {p.unit}</td>
                      <td className="px-4 py-3 text-muted-foreground">{p.expiry ? new Date(p.expiry).toLocaleDateString("tr-TR") : "—"}</td>
                      {finance && <td className="px-4 py-3 text-foreground">{tl(p.price)}</td>}
                      <td className="px-4 py-3"><StatusBadge s={st} /></td>
                      {anyRowAction && <td className="px-4 py-3">
                        {rowActions(p)}
                      </td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
        <Dialog open={detail !== null} onOpenChange={(o) => { if (!o) setDetail(null); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{detail?.name}</DialogTitle>
              <DialogDescription>{detail?.code} · {detail?.category}</DialogDescription>
            </DialogHeader>
            {detail && <ProductStockDetails product={detail} batches={batches} shelves={shelves} warehouses={warehouses} />}
          </DialogContent>
        </Dialog>
        <StockOperations perm={perm} userId={user.id} warehouseId={warehouseId} warehouses={warehouses} shelves={shelves}
          products={products} users={users} onChanged={() => void run(reloadProducts)} run={run} />
        {perm.manageStaff && (
          <section className="overflow-hidden rounded-2xl border border-border bg-card">
            <div className="flex items-center gap-2 border-b border-border px-5 py-3">
              <Users className="size-5 text-primary" />
              <h2 className="font-display text-xl font-bold text-foreground">Personel Yetkilendirme</h2>
              <span className="text-sm text-muted-foreground">Rol ve depo yetkileri</span>
            </div>
            <ul className="divide-y divide-border">
              {users.map((u) => (
                <li key={u.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">{u.name}{u.id === user.id && <span className="ml-2 text-xs font-medium text-muted-foreground">(siz)</span>}</p>
                    <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                  </div>
                  <div className="col-span-2 row-start-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
                    {u.role === "Müdür" ? <span>Tüm depolara yetkili</span> : warehouses.map((w) => (
                      <label key={w.id} className="flex items-center gap-1.5 font-semibold text-foreground">
                        <input type="checkbox" checked={u.warehouses.includes(w.id)} aria-label={`${u.name} ${w.name} yetkisi`}
                          onChange={(e) => { const on = e.target.checked; void run(async () => { await db.setStaffWarehouse(u.id, w.id, on); setUsers((us) => us.map((x) => (x.id === u.id ? { ...x, warehouses: on ? [...x.warehouses, w.id] : x.warehouses.filter((id) => id !== w.id) } : x))); }); }} />
                        {w.name}
                      </label>
                    ))}
                  </div>
                  <select aria-label={`${u.name} rütbesi`} value={u.role} disabled={u.id === user.id}
                    onChange={(e) => { const role = e.target.value as Role; void run(async () => { await db.setStaffRole(u.id, role); setUsers((us) => us.map((x) => (x.id === u.id ? { ...x, role } : x))); }); }}
                    className="rounded-md border border-input bg-card px-2 py-1.5 text-sm font-semibold text-foreground disabled:opacity-60">
                    {ROLES.map((r) => <option key={r}>{r}</option>)}
                  </select>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}

/** Toplu stok girişi/çıkışı: boş kutu 1 sayılır, başarılı işlemden sonra kutu temizlenir. */
function QuickQuantity({ name, unit, canAdd, canRemove, onApply, onInvalid }: {
  name: string; unit: string; canAdd: boolean; canRemove: boolean;
  onApply: (delta: number) => Promise<boolean>; onInvalid: () => void;
}) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const apply = async (sign: 1 | -1) => {
    const qty = parseQuantity(value);
    if (qty === null) { onInvalid(); return; }
    setBusy(true);
    const ok = await onApply(sign * qty);
    setBusy(false);
    if (ok) setValue("");
  };
  return (
    <div className="ml-1 flex items-center gap-1.5 border-l border-border pl-2">
      <input type="number" min="0" step="any" inputMode="decimal" placeholder="1" value={value} disabled={busy}
        aria-label={`${name} miktar (${unit})`} onChange={(e) => setValue(e.target.value)}
        className="w-16 rounded-lg border border-input bg-card px-2 py-1.5 text-xs font-semibold text-foreground disabled:opacity-60" />
      {canRemove && <button type="button" disabled={busy} aria-label={`${name} miktar kadar düş`} onClick={() => void apply(-1)}
        className="whitespace-nowrap rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-foreground hover:bg-secondary disabled:opacity-60">Düş</button>}
      {canAdd && <button type="button" disabled={busy} aria-label={`${name} miktar kadar ekle`} onClick={() => void apply(1)}
        className="whitespace-nowrap rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground hover:brightness-110 disabled:opacity-60">Ekle</button>}
    </div>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Wallet; label: string; value: string }) {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-border bg-card p-5">
      <div className="grid size-12 place-items-center rounded-xl bg-accent text-accent-foreground"><Icon className="size-6" /></div>
      <div><p className="text-sm text-muted-foreground">{label}</p><p className="font-display text-2xl font-bold text-foreground">{value}</p></div>
    </div>
  );
}

function StatusBadge({ s }: { s: Status }) {
  const cls = s === "Yeterli" ? "bg-success/15 text-success" : s === "Kritik" ? "bg-destructive/12 text-destructive" : "animate-blink bg-destructive text-destructive-foreground";
  return <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${cls}`}>{s}</span>;
}
