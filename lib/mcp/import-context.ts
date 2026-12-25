export const IMPORT_CONTEXT_SECTIONS = ["items", "stores", "categories", "wishlist", "aliases", "history"] as const
export type ImportContextSection = (typeof IMPORT_CONTEXT_SECTIONS)[number]

// Handler-level projection: the gateway still builds the full context; only the
// payload returned to the MCP client shrinks. Metadata is always kept.
export function projectImportContext(data: unknown, sections: readonly ImportContextSection[]): unknown {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return data
  const context = data as Record<string, unknown>
  const keys = ["environment", "contract_version", ...sections, ...(sections.includes("history") ? ["history_limit"] : [])]
  return Object.fromEntries(keys.filter(key => key in context).map(key => [key, context[key]]))
}
