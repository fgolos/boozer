import { purchaseUrl, isPurchaseId } from "./purchase-links.ts";

export type PurchaseCardData = {
  id: string;
  item_id: string;
  item_name: string;
  category: string;
  store_id: string;
  store_name: string;
  purchased_at: string;
  quantity: number;
  unit_volume_ml: number | null;
  unit_price_eur: number;
  price_per_liter_eur: number | null;
  notes: string | null;
  purchase_url: string;
};
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
export function purchaseCardFromQuery(data: unknown, id: string): PurchaseCardData | null {
  if (!isPurchaseId(id) || !record(data) || data.environment !== "dev" ||
      data.contract_version !== 4 || data.matched_purchases !== 1 ||
      !Array.isArray(data.group_by) || data.group_by.length !== 0 ||
      !Array.isArray(data.rows) || data.rows.length !== 1) return null;
  const row: unknown = data.rows[0];
  if (!record(row) || row.id !== id || !isPurchaseId(row.item_id) || !isPurchaseId(row.store_id) || typeof row.item_name !== "string" ||
      typeof row.category !== "string" || typeof row.store_name !== "string" ||
      typeof row.purchased_at !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.purchased_at) ||
      typeof row.quantity !== "number" || !Number.isInteger(row.quantity) || row.quantity <= 0 ||
      typeof row.unit_price_eur !== "number" || !Number.isFinite(row.unit_price_eur) || row.unit_price_eur < 0 ||
      (row.unit_volume_ml !== null && (typeof row.unit_volume_ml !== "number" ||
        !Number.isInteger(row.unit_volume_ml) || row.unit_volume_ml <= 0))) return null;
  const url = purchaseUrl("dev", id);
  if (!url) return null;
  const volume = row.unit_volume_ml;
  return { id, item_id: row.item_id, item_name: row.item_name, category: row.category, store_id: row.store_id, store_name: row.store_name,
    purchased_at: row.purchased_at, quantity: row.quantity, unit_price_eur: row.unit_price_eur,
    unit_volume_ml: volume, price_per_liter_eur: volume === null ? null : row.unit_price_eur / volume * 1000,
    notes: typeof row.notes === "string" ? row.notes : null, purchase_url: url };
}
