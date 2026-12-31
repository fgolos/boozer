import { DEV_DATA_API_URL } from '@/lib/neon/data-api'

// Shared by the PWA and MCP. No request-derived host or cross-environment fallback.
export const PURCHASE_APP_ORIGINS = {
  prod: 'https://boozer-app.vercel.app',
  dev: 'https://boozer-dev-fgolos.vercel.app',
} as const
export type PurchaseEnvironment = keyof typeof PURCHASE_APP_ORIGINS
export const isPurchaseId = (id: unknown): id is string =>
  typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
export function purchasePath(id: string) {
  return '/purchases/' + encodeURIComponent(id) + '/edit'
}
export function purchaseEnvironment(dataApiUrl: string | undefined, productionUrl: string | undefined): PurchaseEnvironment | null {
  if (dataApiUrl === DEV_DATA_API_URL) return 'dev'
  if (dataApiUrl && productionUrl && dataApiUrl === productionUrl) return 'prod'
  return null
}
export function purchaseUrl(environment: PurchaseEnvironment, id: unknown): string | null {
  return isPurchaseId(id) ? PURCHASE_APP_ORIGINS[environment] + purchasePath(id) : null
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function withPurchaseUrl(value: unknown, environment: PurchaseEnvironment): unknown {
  if (!record(value)) return value
  const url = purchaseUrl(environment, value.id)
  return url ? { ...value, purchase_url: url } : value
}
// Decorate only verified, successful owned read results; never write payloads,
// approvals, aggregate rows, merchant URLs or snapshots.
export function addPurchaseLinks(name: string, args: Record<string, unknown>, data: unknown, environment: PurchaseEnvironment): unknown {
  if (name === 'get_management_record' && args.kind === 'purchase') {
    return withPurchaseUrl(data, environment)
  }
  if (name === 'query_purchases' && record(data) && Array.isArray(data.group_by) &&
      data.group_by.length === 0 && Array.isArray(data.rows)) {
    return { ...data, rows: data.rows.map(row => withPurchaseUrl(row, environment)) }
  }
  if (name === 'get_bar_inventory' && record(data) && Array.isArray(data.items)) {
    return { ...data, items: data.items.map(item => !record(item) || !Array.isArray(item.bottles) ? item : {
      ...item,
      bottles: item.bottles.map(bottle => {
        const url = record(bottle) ? purchaseUrl(environment, bottle.purchase_id) : null
        return url ? { ...bottle, purchase_url: url } : bottle
      }),
    }) }
  }
  return data
}
