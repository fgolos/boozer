export function parseDataRevision(data: unknown): number | null {
  const value = typeof data === 'string' && /^\d+$/.test(data) ? Number(data) : data
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
}
