export type Role = "Müdür" | "Depo Sorumlusu" | "Pastane Şefi" | "Stajyer";
export type ShelfId = "kuru" | "soguk" | "cikolata";
export type Status = "Yeterli" | "Kritik" | "Tükendi";

export interface Product {
  code: string;
  name: string;
  category: string;
  shelf: ShelfId;
  stock: number;
  threshold: number;
  unit: string;
  /** "" = tarihsiz ürün (ambalaj vb.) */
  expiry: string;
  price: number;
  /** Tüm depolardaki toplam stok (yalnızca veritabanından yüklenen ürünlerde) */
  totalStock?: number;
}

export const SHELVES: { id: ShelfId; name: string; desc: string }[] = [
  { id: "kuru", name: "Kuru Gıda Rafı", desc: "Un, şeker, maya" },
  { id: "soguk", name: "Soğuk Hava Deposu", desc: "Süt, krema, tereyağı" },
  { id: "cikolata", name: "Çikolata & Sos Bölümü", desc: "Kuvertür, sos, kakao" },
];

export const INITIAL_PRODUCTS: Product[] = [
  { code: "PST-UN-001", name: "Pastacılık Unu", category: "Un", shelf: "kuru", stock: 8, threshold: 25, unit: "kg", expiry: "2027-05-12", price: 32 },
  { code: "PST-SK-002", name: "Toz Şeker", category: "Şeker", shelf: "kuru", stock: 60, threshold: 20, unit: "kg", expiry: "2028-01-01", price: 38 },
  { code: "PST-MY-003", name: "Yaş Maya", category: "Maya", shelf: "kuru", stock: 2, threshold: 5, unit: "kg", expiry: "2026-12-20", price: 95 },
  { code: "PST-SK-004", name: "Pudra Şekeri", category: "Şeker", shelf: "kuru", stock: 18, threshold: 10, unit: "kg", expiry: "2027-09-30", price: 55 },
  { code: "PST-NS-005", name: "Mısır Nişastası", category: "Nişasta", shelf: "kuru", stock: 0, threshold: 4, unit: "kg", expiry: "2027-03-15", price: 48 },
  { code: "PST-SU-006", name: "Günlük Süt", category: "Süt Ürünü", shelf: "soguk", stock: 12, threshold: 30, unit: "L", expiry: "2026-12-10", price: 34 },
  { code: "PST-KR-007", name: "%35 Krema", category: "Süt Ürünü", shelf: "soguk", stock: 4, threshold: 15, unit: "L", expiry: "2026-12-18", price: 140 },
  { code: "PST-TY-008", name: "Tereyağı (82% Yağ)", category: "Süt Ürünü", shelf: "soguk", stock: 22, threshold: 10, unit: "kg", expiry: "2027-02-01", price: 420 },
  { code: "PST-YM-009", name: "Yumurta", category: "Yumurta", shelf: "soguk", stock: 360, threshold: 120, unit: "adet", expiry: "2026-12-22", price: 4.5 },
  { code: "PST-MS-010", name: "Mascarpone", category: "Peynir", shelf: "soguk", stock: 6, threshold: 4, unit: "kg", expiry: "2026-12-28", price: 520 },
  { code: "PST-CK-011", name: "Bitter Kuvertür", category: "Çikolata", shelf: "cikolata", stock: 3, threshold: 10, unit: "kg", expiry: "2027-08-01", price: 610 },
  { code: "PST-CK-012", name: "Sütlü Kuvertür", category: "Çikolata", shelf: "cikolata", stock: 14, threshold: 8, unit: "kg", expiry: "2027-07-15", price: 560 },
  { code: "PST-KK-013", name: "Kakao Tozu", category: "Kakao", shelf: "cikolata", stock: 9, threshold: 5, unit: "kg", expiry: "2027-11-20", price: 380 },
  { code: "PST-SS-014", name: "Karamel Sos", category: "Sos", shelf: "cikolata", stock: 0, threshold: 3, unit: "L", expiry: "2027-04-10", price: 210 },
  { code: "PST-SS-015", name: "Frambuaz Püresi", category: "Sos", shelf: "cikolata", stock: 7, threshold: 4, unit: "kg", expiry: "2027-01-25", price: 290 },
];

export function getStatus(p: Pick<Product, "stock" | "threshold">): Status {
  if (p.stock <= 0) return "Tükendi";
  if (p.stock < p.threshold) return "Kritik";
  return "Yeterli";
}

export const INSUFFICIENT_STOCK_ERROR = "Yetersiz stok! Mevcut miktardan fazla çıkış yapılamaz.";
export const EXPIRED_STOCK_ERROR = "SKT'si geçmiş ürünün çıkışı yapılamaz!";
export const SHELF_MISMATCH_ERROR = "Depo uyumsuzluğu! Bu ürün seçilen depoda saklanamaz.";
export const EXPIRED_RECEIPT_ERROR = "Son kullanma tarihi geçmiş ürün depoya alınamaz.";
export const PIECE_QUANTITY_ERROR = "Adet ürünlerde tam sayı girin";

export function getReceiptExpiryError(expiry: string | null, today = localToday()): string | null {
  return expiry && expiry < today ? EXPIRED_RECEIPT_ERROR : null;
}

export function getPieceQuantityError(unit: string, qty: number): string | null {
  return unit.trim().toLowerCase() === "adet" && !Number.isInteger(qty) ? PIECE_QUANTITY_ERROR : null;
}

export function canCorrectMovement(allowed: boolean, movement: { movement_type: string; created_at: string; quantity: number }, now = Date.now()): boolean {
  const age = now - new Date(movement.created_at).getTime();
  return allowed && ["giris", "cikis"].includes(movement.movement_type) && movement.quantity !== 0 && age >= 0 && age <= 24 * 60 * 60 * 1000;
}

function localToday(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export type ExpiryStatus = "expired" | "soon";

/** Geçmiş SKT kırmızı; bugün dahil 7 gün içinde dolacak SKT sarı/turuncu gösterilir. */
export function getExpiryStatus(expiry: string | null, today = localToday()): ExpiryStatus | null {
  if (!expiry) return null;
  if (expiry < today) return "expired";
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + 7);
  return expiry <= limit.toISOString().slice(0, 10) ? "soon" : null;
}

/** Negatif delta stok çıkışıdır; tarihsiz ve bugün SKT'si dolan ürünler çıkılabilir. */
export function getStockChangeError(
  p: Pick<Product, "stock" | "expiry">,
  delta: number,
  today = localToday(),
): string | null {
  if (delta >= 0) return null;
  if (p.expiry && p.expiry < today) return EXPIRED_STOCK_ERROR;
  if (p.stock + delta < 0) return INSUFFICIENT_STOCK_ERROR;
  return null;
}

/** Toplu giriş/çıkış kutusu: boş = 1; 0, negatif veya sayı olmayan değer geçersizdir (null). */
export function parseQuantity(raw: string): number | null {
  const text = raw.trim().replace(",", ".");
  if (text === "") return 1;
  const n = Number(text);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function getShelfMismatchError(category: string, shelf: ShelfId): string | null {
  const required = CATEGORY_SHELF[category];
  return required && required !== shelf ? SHELF_MISMATCH_ERROR : null;
}

export interface Permissions {
  seeFinance: boolean;
  addStock: boolean;
  removeStock: boolean;
  addProduct: boolean;
  editProduct: boolean;
  deleteProduct: boolean;
  orderCritical: boolean;
  manageStaff: boolean;
  transfer: boolean;
  count: boolean;
  approveCount: boolean;
  seeCritical: boolean;
  /** false = yalnızca kendi işlemlerini görür */
  seeAllHistory: boolean;
}

const NONE: Permissions = { seeFinance: false, addStock: false, removeStock: false, addProduct: false, editProduct: false, deleteProduct: false, orderCritical: false, manageStaff: false, transfer: false, count: false, approveCount: false, seeCritical: false, seeAllHistory: false };
const ALL: Permissions = Object.fromEntries(Object.keys(NONE).map((k) => [k, true])) as unknown as Permissions;

export const PERMISSIONS: Record<Role, Permissions> = {
  "Müdür": ALL,
  "Depo Sorumlusu": { ...NONE, addStock: true, removeStock: true, orderCritical: true, transfer: true, count: true, seeCritical: true, seeAllHistory: true },
  "Pastane Şefi": { ...NONE, removeStock: true },
  "Stajyer": NONE,
};

export const can = (r: Role) => PERMISSIONS[r];
export const canSeeFinance = (r: Role) => PERMISSIONS[r].seeFinance;

export const CATEGORIES = ["Un", "Şeker", "Maya", "Nişasta", "Süt Ürünü", "Yumurta", "Peynir", "Çikolata", "Kakao", "Sos", "Ambalaj"] as const;
export const UNITS = ["kg", "Litre", "Paket"] as const;
export const CATEGORY_SHELF: Record<string, ShelfId> = {
  "Un": "kuru", "Şeker": "kuru", "Maya": "kuru", "Nişasta": "kuru", "Kuru Gıda": "kuru",
  "Süt Ürünü": "soguk", "Yumurta": "soguk", "Peynir": "soguk", "Soğuk Zincir": "soguk",
  "Çikolata": "cikolata", "Kakao": "cikolata", "Sos": "cikolata", "Çikolata & Sos": "cikolata",
};

export function totalValue(ps: Product[]): number {
  return ps.reduce((s, p) => s + p.stock * p.price, 0);
}

export function averagePrice(ps: Product[]): number {
  return ps.length === 0 ? 0 : ps.reduce((s, p) => s + p.price, 0) / ps.length;
}

export function criticalProducts(ps: Product[]): Product[] {
  return ps.filter((p) => getStatus(p) !== "Yeterli");
}

export interface StaffUser { id: string; name: string; email: string; role: Role; warehouses: string[] }

/** Demo hesapları (veritabanında kayıtlı) */
export const DEMO_ACCOUNTS: Record<Role, string> = {
  "Müdür": "mudur@pastane.demo",
  "Depo Sorumlusu": "depo@pastane.demo",
  "Pastane Şefi": "sef@pastane.demo",
  "Stajyer": "stajyer@pastane.demo",
};
export const DEMO_PASSWORD = "pastane2026";



/** Giriş hatasını anlaşılır Türkçe mesaja çevirir. */
export function loginErrorMessage(err: { code?: string | undefined; message?: string; status?: number | undefined }): string {
  const code = err.code ?? "";
  const msg = (err.message ?? "").toLowerCase();
  if (code === "invalid_credentials" || msg.includes("invalid login")) return "E-posta veya şifre hatalı. Lütfen kontrol edip tekrar deneyin.";
  if (code === "email_not_confirmed" || msg.includes("not confirmed")) return "E-posta adresiniz henüz onaylanmadı. Gelen kutunuzdaki onay bağlantısına tıklayın.";
  if (code === "over_request_rate_limit" || err.status === 429) return "Çok fazla deneme yaptınız. Birkaç dakika bekleyip tekrar deneyin.";
  if (code === "user_banned") return "Hesabınız devre dışı bırakılmış. Müdürünüzle görüşün.";
  if (msg.includes("fetch") || msg.includes("network")) return "Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.";
  return "Giriş yapılamadı. Lütfen tekrar deneyin.";
}

/** Tek yetkili depo varsa onu, kayıtlı seçim hâlâ geçerliyse onu seçer; aksi halde kullanıcı seçmeli (null). */
export function pickWarehouse(allowed: string[], saved: string | null): string | null {
  if (allowed.length === 1) return allowed[0] ?? null;
  return saved && allowed.includes(saved) ? saved : null;
}

export const PRODUCT_NOT_FOUND = "Ürün bulunamadı, kodu kontrol edin";

/** Ürün kodu veya adında anlık arama (Türkçe büyük/küçük harf duyarsız). */
export function searchProducts<T extends Pick<Product, "code" | "name">>(ps: T[], query: string): T[] {
  const q = query.trim().toLocaleLowerCase("tr-TR");
  if (!q) return ps;
  return ps.filter((p) => p.code.toLocaleLowerCase("tr-TR").includes(q) || p.name.toLocaleLowerCase("tr-TR").includes(q));
}

/** Stok giriş/çıkış miktarı: boş, 0, negatif veya sayı olmayan değer reddedilir. */
export function parseMoveQuantity(raw: string): number | null {
  const text = raw.trim().replace(",", ".");
  if (text === "") return null;
  const n = Number(text);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export interface FefoBatch { id: string; quantity: number; expiry: string | null }
export interface FefoTake { id: string; take: number; expiry: string | null }

/** SKT'si geçmemiş partilerden, tarihi en yakın olandan başlayarak (FEFO) çıkış planı. */
export function planFefo(batches: FefoBatch[], qty: number, today = localToday()) {
  const usableBatches = batches.filter((b) => b.quantity > 0 && (b.expiry === null || b.expiry >= today))
    .sort((a, b) => (a.expiry ?? "9999-12-31").localeCompare(b.expiry ?? "9999-12-31"));
  const usable = usableBatches.reduce((s, b) => s + b.quantity, 0);
  const expired = batches.filter((b) => b.quantity > 0 && b.expiry !== null && b.expiry < today).reduce((s, b) => s + b.quantity, 0);
  let error: string | null = null;
  if (!(qty > 0)) error = "Geçerli bir miktar girin (0'dan büyük).";
  else if (qty > usable) error = expired > 0 && qty <= usable + expired ? `${EXPIRED_STOCK_ERROR} Kullanılabilir stok: ${usable}` : INSUFFICIENT_STOCK_ERROR;
  const takes: FefoTake[] = [];
  let left = error ? 0 : qty;
  for (const b of usableBatches) {
    if (left <= 0) break;
    const take = Math.min(b.quantity, left);
    takes.push({ id: b.id, take, expiry: b.expiry });
    left -= take;
  }
  return { usable, expired, takes, error };
}

export const COUNT_REASON_ERROR = "Farkı olan her ürün için düzeltme nedeni girin.";

export interface CountReasonItem {
  expected: number;
  counted: number | null;
  adjustmentReason?: string | null;
}

/** Farkı olan sayım satırlarında neden zorunludur; sayılmayan ve farksız satırlar neden istemez. */
export function countSubmissionError(items: CountReasonItem[]): string | null {
  const missing = items.some((i) => i.counted !== null && i.counted !== i.expected && !i.adjustmentReason?.trim());
  return missing ? COUNT_REASON_ERROR : null;
}
