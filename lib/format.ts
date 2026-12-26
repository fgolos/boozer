export function formatDistance(metres: number): string {
  if (metres < 1000) return `${Math.round(metres)} m`
  if (metres < 10000) return `${(metres / 1000).toFixed(1)} km`
  return `${Math.round(metres / 1000)} km`
}

export function formatPurchaseCount(count: number): string {
  return `${count} purchase${count === 1 ? '' : 's'}`
}
