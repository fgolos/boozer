import { computePricePerLiter, getProductUrlLink, getPricePerLiterColor } from "./shared/purchase-card-format.ts";
import { purchaseUrl, isPurchaseId, type PurchaseEnvironment } from "./purchase-links.ts";

export type PurchaseCardData = {
  environment: PurchaseEnvironment;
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
  product_url: string | null;
  ppl_color?: string;
  purchase_url: string;
};
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
export function purchaseCardFromQuery(data: unknown, id: string, environment: PurchaseEnvironment = "dev"): PurchaseCardData | null {
  if (!isPurchaseId(id) || !record(data) || data.environment !== environment ||
      data.contract_version !== 4 || data.matched_purchases !== 1 ||
      !Array.isArray(data.group_by) || data.group_by.length !== 0 ||
      !Array.isArray(data.rows) || data.rows.length !== 1) return null;
  return purchaseCardFromRow(data.rows[0], id, environment);
}
function purchaseCardFromRow(row: unknown, id: string, environment: PurchaseEnvironment): PurchaseCardData | null {
  if (!record(row) || row.id !== id || !isPurchaseId(row.item_id) || !isPurchaseId(row.store_id) || typeof row.item_name !== "string" ||
      typeof row.category !== "string" || typeof row.store_name !== "string" ||
      typeof row.purchased_at !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.purchased_at) ||
      typeof row.quantity !== "number" || !Number.isInteger(row.quantity) || row.quantity <= 0 ||
      typeof row.unit_price_eur !== "number" || !Number.isFinite(row.unit_price_eur) || row.unit_price_eur < 0 ||
      (row.unit_volume_ml !== null && (typeof row.unit_volume_ml !== "number" ||
        !Number.isInteger(row.unit_volume_ml) || row.unit_volume_ml <= 0))) return null;
  const url = purchaseUrl(environment, id);
  if (!url) return null;
  const volume = row.unit_volume_ml;
  return { environment, id, item_id: row.item_id, item_name: row.item_name, category: row.category, store_id: row.store_id, store_name: row.store_name,
    purchased_at: row.purchased_at, quantity: row.quantity, unit_price_eur: row.unit_price_eur,
    unit_volume_ml: volume, price_per_liter_eur: computePricePerLiter(row.unit_price_eur, volume),
    product_url: typeof row.product_url === "string" ? getProductUrlLink(row.product_url)?.href ?? null : null,
    notes: typeof row.notes === "string" ? row.notes : null, purchase_url: url };
}

export const MAX_PURCHASE_CARDS = 10;
// Exactly one input shape; reject ambiguous, duplicate, malformed and oversized requests.
export function resolveCardIds(input: {id?: unknown; ids?: unknown}): string[] | null {
  const values = input.id !== undefined && input.ids === undefined ? [input.id] :
    input.id === undefined && Array.isArray(input.ids) ? input.ids : null;
  if (!values || values.length < 1 || values.length > MAX_PURCHASE_CARDS ||
      !values.every(isPurchaseId) || new Set(values.map(id => id.toLowerCase())).size !== values.length) return null;
  return values.map(id => id.toLowerCase());
}
export function purchaseCardsFromQuery(data: unknown, ids: string[], environment: PurchaseEnvironment): PurchaseCardData[] | null {
  const requested = resolveCardIds({ids});
  if (!requested || !record(data) || data.environment !== environment || data.contract_version !== 4 ||
      data.matched_purchases !== requested.length || data.result_count !== requested.length || data.next_offset !== null ||
      !Array.isArray(data.group_by) || data.group_by.length !== 0 ||
      !Array.isArray(data.rows) || data.rows.length !== requested.length) return null;
  const rows = new Map<string, unknown>();
  for (const row of data.rows) {
    if (!record(row) || !isPurchaseId(row.id) || !requested.includes(row.id) || rows.has(row.id)) return null;
    rows.set(row.id, row);
  }
  const cards: PurchaseCardData[] = [];
  for (const id of requested) {
    const card = purchaseCardFromRow(rows.get(id), id, environment);
    if (!card) return null;
    cards.push(card);
  }
  return cards;
}
export function purchaseCardsTotal(cards: readonly PurchaseCardData[]): number | null {
  let total = 0;
  for (const card of cards) {
    const cents = Math.round(card.unit_price_eur * 100);
    if (!Number.isSafeInteger(cents) || Math.abs(card.unit_price_eur * 100 - cents) > 1e-6 ||
        !Number.isSafeInteger(card.quantity) || card.quantity <= 0 ||
        !Number.isSafeInteger(total + cents * card.quantity)) return null;
    total += cents * card.quantity;
  }
  return total / 100;
}

type Query = (args: Record<string,unknown>) => Promise<unknown>;
// Read the exact item's full history through the same owner-bound gateway.
// If a page is unavailable or changes snapshot, do not claim a relative color.
export async function getCardPplColor(card: PurchaseCardData, query: Query): Promise<string | undefined> {
  const ppl = card.price_per_liter_eur;
  if (ppl === null) return undefined;
  let min = Infinity, max = -Infinity, offset = 0, snapshot: string | undefined, count = 0, found = false;
  const seen = new Set<string>();
  for (let page = 0; page < 50; page++) {
    const data = await query({filters:{item_ids:[card.item_id]},limit:100,order:"date_desc",offset,...(snapshot?{snapshot}:{})});
    if (!record(data) || data.environment !== card.environment || data.contract_version !== 4 ||
      !Array.isArray(data.rows) || !Array.isArray(data.group_by) || data.group_by.length !== 0 ||
      typeof data.snapshot !== "string" || (snapshot && snapshot !== data.snapshot) ||
      typeof data.result_count !== "number" || data.result_count !== data.matched_purchases) return undefined;
    snapshot = data.snapshot;
    for (const row of data.rows) {
      if (!record(row) || row.item_id !== card.item_id || !isPurchaseId(row.id) || seen.has(row.id)) return undefined;
      seen.add(row.id);
      if (typeof row.unit_price_eur !== "number" || !Number.isFinite(row.unit_price_eur) || row.unit_price_eur < 0 ||
          (row.unit_volume_ml !== null && (typeof row.unit_volume_ml !== "number" || !Number.isInteger(row.unit_volume_ml) || row.unit_volume_ml <= 0))) return undefined;
      const price = computePricePerLiter(row.unit_price_eur,row.unit_volume_ml);
      if (row.id === card.id) {
        if (row.unit_price_eur !== card.unit_price_eur || row.unit_volume_ml !== card.unit_volume_ml) return undefined;
        found = true;
      }
      if (price !== null) { min = Math.min(min,price); max = Math.max(max,price); }
      count++;
    }
    if (data.next_offset === null) return found && count === data.result_count && Number.isFinite(min) ? getPricePerLiterColor(ppl,{min,max}) : undefined;
    if (typeof data.next_offset !== "number" || data.next_offset !== count || data.next_offset <= offset) return undefined;
    offset = data.next_offset;
  }
  return undefined;
}
