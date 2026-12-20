import { describe, it, expect } from "vitest";
import {
  getStatus, canSeeFinance, can, getStockChangeError, getShelfMismatchError,
  INSUFFICIENT_STOCK_ERROR, EXPIRED_STOCK_ERROR, SHELF_MISMATCH_ERROR,
} from "../lib/inventory";

describe("stok kuralları", () => {
  it("durum", () => {
    expect(getStatus({ stock: 0, threshold: 5 })).toBe("Tükendi");
    expect(getStatus({ stock: 4, threshold: 5 })).toBe("Kritik");
    expect(getStatus({ stock: 5, threshold: 5 })).toBe("Yeterli");
  });
  it("roller", () => {
    expect(canSeeFinance("Müdür")).toBe(true);
    expect(canSeeFinance("Pastane Şefi")).toBe(false);
  });
  it("Müdür her şeyi yapar", () => expect(Object.values(can("Müdür")).every(Boolean)).toBe(true));
  it("Depo Sorumlusu: giriş, çıkış, transfer, sayım, tüm geçmiş, kritik stok; sayım onayı, ürün ve rol yönetimi yok", () => {
    const p = can("Depo Sorumlusu");
    expect([p.addStock, p.removeStock, p.transfer, p.count, p.seeAllHistory, p.seeCritical]).toEqual([true, true, true, true, true, true]);
    expect([p.approveCount, p.addProduct, p.editProduct, p.deleteProduct, p.manageStaff, p.seeFinance]).toEqual([false, false, false, false, false, false]);
  });
  it("Pastane Şefi yalnızca stok düşer ve kendi işlemlerini görür", () => {
    const p = can("Pastane Şefi");
    expect(Object.entries(p).filter(([, v]) => v).map(([k]) => k)).toEqual(["removeStock"]);
  });
  it("Stajyer hiçbir işlem yapamaz", () => expect(Object.values(can("Stajyer")).some(Boolean)).toBe(false));
});

import { averagePrice, totalValue, criticalProducts, parseQuantity } from "@/lib/inventory";
describe("toplu stok giriş-çıkış", () => {
  it("boş kutu 1, yazılan rakam kendisi sayılır", () => {
    expect(parseQuantity("")).toBe(1);
    expect(parseQuantity("25")).toBe(25);
    expect(parseQuantity("2,5")).toBe(2.5);
  });
  it("0, negatif ve sayı olmayan miktar geçersizdir", () => {
    for (const raw of ["0", "-5", "abc"]) expect(parseQuantity(raw)).toBeNull();
  });
  it("25 birimlik çıkış: yeterli stokta geçer, yetersizde ve SKT'si geçmişte durur, tarihsizde geçer", () => {
    expect(getStockChangeError({ stock: 25, expiry: "2027-01-01" }, -25, "2026-12-12")).toBeNull();
    expect(getStockChangeError({ stock: 24, expiry: "2027-01-01" }, -25, "2026-12-12")).toBe(INSUFFICIENT_STOCK_ERROR);
    expect(getStockChangeError({ stock: 100, expiry: "2026-12-11" }, -25, "2026-12-12")).toBe(EXPIRED_STOCK_ERROR);
    expect(getStockChangeError({ stock: 100, expiry: "" }, -25, "2026-12-12")).toBeNull();
  });
});
describe("stok çıkışı ve raf engelleri", () => {
  it("mevcut miktardan fazla çıkışı aynen belirtilen uyarıyla durdurur", () => {
    expect(getStockChangeError({ stock: 2, expiry: "2027-01-01" }, -3, "2026-12-12")).toBe(INSUFFICIENT_STOCK_ERROR);
    expect(getStockChangeError({ stock: 2, expiry: "2027-01-01" }, -2, "2026-12-12")).toBeNull();
  });
  it("SKT'si geçmiş ürünün çıkışını aynen belirtilen uyarıyla durdurur", () => {
    expect(getStockChangeError({ stock: 10, expiry: "2026-12-11" }, -1, "2026-12-12")).toBe(EXPIRED_STOCK_ERROR);
  });
  it("tarihsiz ve SKT'si bugün dolan ürünlerin yeterli çıkışına izin verir", () => {
    expect(getStockChangeError({ stock: 10, expiry: "" }, -1, "2026-12-12")).toBeNull();
    expect(getStockChangeError({ stock: 10, expiry: "2026-12-12" }, -1, "2026-12-12")).toBeNull();
  });
  it("soğuk zincir ürünlerinde yanlış rafı durdurur", () => {
    for (const category of ["Süt Ürünü", "Yumurta", "Peynir"]) {
      expect(getShelfMismatchError(category, "kuru")).toBe(SHELF_MISMATCH_ERROR);
      expect(getShelfMismatchError(category, "soguk")).toBeNull();
    }
  });
  it("çikolata grubunda yanlış rafı durdurur", () => {
    for (const category of ["Çikolata", "Kakao", "Sos"]) {
      expect(getShelfMismatchError(category, "soguk")).toBe(SHELF_MISMATCH_ERROR);
      expect(getShelfMismatchError(category, "cikolata")).toBeNull();
    }
  });
  it("kuru gıda grubunda yanlış rafı durdurur", () => {
    for (const category of ["Un", "Şeker", "Maya", "Nişasta"]) {
      expect(getShelfMismatchError(category, "cikolata")).toBe(SHELF_MISMATCH_ERROR);
      expect(getShelfMismatchError(category, "kuru")).toBeNull();
    }
  });
});

describe("depo özetleri", () => {
  const a = { code: "A", name: "A", category: "Kuru Gıda", shelf: "kuru" as const, stock: 2, threshold: 5, unit: "kg", expiry: "2027-01-01", price: 10 };
  const b = { ...a, code: "B", stock: 10, price: 30 };
  it("toplam değer stok × fiyat toplamıdır", () => expect(totalValue([a, b])).toBe(320));
  it("ortalama birim fiyat", () => expect(averagePrice([a, b])).toBe(20));
  it("boş depoda ortalama 0", () => expect(averagePrice([])).toBe(0));
  it("eşik altı ürün kritik listesindedir", () => expect(criticalProducts([a, b]).map((p) => p.code)).toEqual(["A"]));
});

import { loginErrorMessage, pickWarehouse } from "@/lib/inventory";
describe("giriş ve depo seçimi", () => {
  it("hatalı şifre Türkçe uyarı verir", () => expect(loginErrorMessage({ code: "invalid_credentials", message: "Invalid login credentials" })).toBe("E-posta veya şifre hatalı. Lütfen kontrol edip tekrar deneyin."));
  it("tek depo otomatik açılır", () => expect(pickWarehouse(["a"], null)).toBe("a"));
  it("birden fazla depoda seçim gerekir", () => expect(pickWarehouse(["a", "b"], null)).toBeNull());
  it("geçerli kayıtlı seçim korunur, yetkisizi atılır", () => { expect(pickWarehouse(["a", "b"], "b")).toBe("b"); expect(pickWarehouse(["a", "b"], "c")).toBeNull(); });
});

import { searchProducts } from "@/lib/inventory";
describe("ürün arama", () => {
  const ps = [{ code: "PST-UN-001", name: "Pastacılık Unu" }, { code: "PST-SK-002", name: "Toz Şeker" }];
  it("kodla bulur", () => expect(searchProducts(ps, "sk-002").map((p) => p.code)).toEqual(["PST-SK-002"]));
  it("adla Türkçe harf duyarsız bulur", () => expect(searchProducts(ps, "ŞEKER").map((p) => p.code)).toEqual(["PST-SK-002"]));
  it("eşleşme yoksa boş döner", () => expect(searchProducts(ps, "XYZ")).toEqual([]));
});

import { parseMoveQuantity, planFefo, INSUFFICIENT_STOCK_ERROR as INS, EXPIRED_STOCK_ERROR as EXP } from "@/lib/inventory";
describe("stok giriş/çıkış", () => {
  const today = "2026-12-13";
  const bs = [
    { id: "eski", quantity: 6, expiry: "2026-12-10" },
    { id: "gec", quantity: 20, expiry: "2027-01-20" },
    { id: "yakin", quantity: 5, expiry: "2026-12-20" },
  ];
  it("sıfır, negatif ve boş miktar reddedilir", () => expect(["0", "-2", "", "abc"].map(parseMoveQuantity)).toEqual([null, null, null, null]));
  it("FEFO: en yakın SKT'li partiden düşer, geçmişe dokunmaz", () =>
    expect(planFefo(bs, 8, today).takes).toEqual([{ id: "yakin", take: 5, expiry: "2026-12-20" }, { id: "gec", take: 3, expiry: "2027-01-20" }]));
  it("yalnızca SKT'si geçmiş stokla karşılanabilen çıkış SKT uyarısı verir", () => expect(planFefo(bs, 30, today).error).toBe(`${EXP} Kullanılabilir stok: 25`));
  it("mevcut stoktan fazla çıkış engellenir", () => expect(planFefo(bs, 40, today).error).toBe(INS));
});

import { countSubmissionError, COUNT_REASON_ERROR } from "@/lib/inventory";
import { getReceiptExpiryError, getPieceQuantityError, canCorrectMovement } from "@/lib/inventory";
describe("stok giriş doğrulamaları ve düzeltme yetkisi", () => {
  it("geçmiş SKT reddedilir, bugün ve tarihsiz giriş kabul edilir", () => {
    expect(getReceiptExpiryError("2026-12-19", "2026-12-20")).toBe("Son kullanma tarihi geçmiş ürün depoya alınamaz.");
    expect(getReceiptExpiryError("2026-12-20", "2026-12-20")).toBeNull();
    expect(getReceiptExpiryError(null, "2026-12-20")).toBeNull();
  });
  it("adet kesirli olamaz, diğer birimler kesirli olabilir", () => {
    expect(getPieceQuantityError("adet", 1.5)).toBe("Adet ürünlerde tam sayı girin");
    expect(getPieceQuantityError("adet", 2)).toBeNull();
    expect(getPieceQuantityError("kg", 1.5)).toBeNull();
  });
  it("yalnızca Müdür ve Depo Sorumlusu son 24 saatlik giriş veya çıkışı düzeltebilir", () => {
    const now = Date.parse("2026-12-20T12:00:00Z");
    const m = { movement_type: "giris", created_at: "2026-12-19T12:00:00Z", quantity: 1 };
    expect(canCorrectMovement(can("Müdür").addStock, m, now)).toBe(true);
    expect(canCorrectMovement(can("Depo Sorumlusu").addStock, { ...m, movement_type: "cikis" }, now)).toBe(true);
    for (const role of ["Stajyer", "Pastane Şefi"] as const) expect(canCorrectMovement(can(role).addStock, m, now)).toBe(false);
    expect(canCorrectMovement(true, { ...m, created_at: "2026-12-19T11:59:59Z" }, now)).toBe(false);
    expect(canCorrectMovement(true, { ...m, movement_type: "duzeltme" }, now)).toBe(false);
    expect(canCorrectMovement(true, { ...m, created_at: "2026-12-21T12:00:00Z" }, now)).toBe(false);
  });
});
describe("sayım farkı nedenleri", () => {
  it("10 beklenip 8 sayılan üründe açıklama olmadan onaya gönderilemez", () => {
    expect(countSubmissionError([{ expected: 10, counted: 8, adjustmentReason: " " }])).toBe(COUNT_REASON_ERROR);
  });
  it("10 beklenip 8 sayılan ürün açıklamayla onaya gönderilebilir", () => {
    expect(countSubmissionError([{ expected: 10, counted: 8, adjustmentReason: "Fire sayımı" }])).toBeNull();
  });
  it("farksız veya henüz sayılmayan ürün açıklama istemez", () => {
    expect(countSubmissionError([{ expected: 10, counted: 10 }, { expected: 4, counted: null }])).toBeNull();
  });
});
