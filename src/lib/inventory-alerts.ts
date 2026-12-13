import { toast } from "sonner";

const blockingMessages = new Set([
  "Yetersiz stok! Mevcut miktardan fazla çıkış yapılamaz.",
  "SKT'si geçmiş ürünün çıkışı yapılamaz!",
  "Depo uyumsuzluğu! Bu ürün seçilen depoda saklanamaz.",
]);

export function showInventoryAlert(message: string): boolean {
  if (!blockingMessages.has(message)) return false;
  toast.error(message, {
    id: "inventory-blocking-error",
    duration: 8000,
    style: {
      background: "var(--destructive)",
      color: "var(--destructive-foreground)",
      borderColor: "var(--destructive)",
      fontWeight: 700,
    },
  });
  return true;
}