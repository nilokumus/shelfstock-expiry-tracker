import { afterEach, describe, expect, it, vi } from "vitest";
import { CONNECTION_ERROR, isInsufficientStock, stockErrorMessage, UNKNOWN_OPERATION, withStockTimeout } from "@/lib/stock-feedback";

afterEach(() => vi.useRealTimers());

describe("stock feedback", () => {
  it("replaces browser connection failures, retaining business errors", () => {
    expect(stockErrorMessage(new TypeError("Load failed"))).toBe(CONNECTION_ERROR);
    expect(stockErrorMessage(new Error("TypeError: Failed to fetch"))).toBe(CONNECTION_ERROR);
    expect(stockErrorMessage(new Error("Yetersiz stok!"))).toBe("Yetersiz stok!");
    expect(isInsufficientStock(new Error("Yetersiz stok!"))).toBe(true);
  });
  it("stops waiting at 15 seconds without retrying the request", async () => {
    vi.useFakeTimers();
    const request = vi.fn(() => new Promise<void>(() => {}));
    const result = withStockTimeout(request());
    const assertion = expect(result).rejects.toThrow(UNKNOWN_OPERATION);
    await vi.advanceTimersByTimeAsync(15_000);
    await assertion;
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("returns acknowledged stock and clears the waiting timer", async () => {
    vi.useFakeTimers();
    expect(await withStockTimeout(Promise.resolve(12))).toBe(12);
    expect(vi.getTimerCount()).toBe(0);
  });
});