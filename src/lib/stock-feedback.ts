export const CONNECTION_ERROR = "Bağlantı sorunu: işlem kaydedilmedi, stok değişmedi. İnternetinizi kontrol edip tekrar deneyin.";
export const UNKNOWN_OPERATION = "İşlem durumu doğrulanamadı, hareket geçmişini kontrol edin";
export const REFRESH_ERROR = "İşlem kaydedildi; güncel stok yüklenemedi. Hareket geçmişini kontrol edin.";

export function stockErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "object" && error !== null && "message" in error ? String(error.message) : "İşlem başarısız oldu.";
  return /load failed|failed to fetch|fetch failed|networkerror|network request failed|network error|internet disconnected/i.test(message) ? CONNECTION_ERROR : message;
}

export function isInsufficientStock(error: unknown): boolean {
  return /yetersiz stok/i.test(stockErrorMessage(error));
}

/** Limits UI waiting only: a timed-out write may still finish, so never retry it automatically. */
export async function withStockTimeout<T>(request: PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(request),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(UNKNOWN_OPERATION)), 15_000); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}