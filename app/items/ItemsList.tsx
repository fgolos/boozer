'use client'

import { CatalogSearch, CatalogSections, useCatalogFilter } from '@/components/Catalog'
import { ListGroup, ListRow, PageContainer } from '@/components/ui/Surfaces'
import { EmptyState } from '@/components/ui/States'
import { formatPurchaseCount } from '@/lib/format'
import type { Item } from '@/lib/types'
import { ROUTES, route } from '@/lib/routes'

type ItemWithCount = Item & {
  purchase_count: number
}

type Props = {
  items: ItemWithCount[]
}

export default function ItemsList({ items: initialItems }: Props) {
  const { filterQuery, setFilterQuery, returnTo } = useCatalogFilter(ROUTES.items)
  const items = initialItems

  const normalizedFilter = filterQuery.trim().toLowerCase()
  const hasQuery = normalizedFilter.length > 0
  const showSearch = hasQuery || items.length > 0
  const filteredItems = normalizedFilter
    ? items.filter(
        (item) =>
          item.name.toLowerCase().includes(normalizedFilter) ||
          item.category.toLowerCase().includes(normalizedFilter)
      )
    : items

  return (
    <PageContainer size="list" className="space-y-3">
      <CatalogSections section={ROUTES.items} returnTo={returnTo} />
      {showSearch && (
        <CatalogSearch
          label="Search items by name or category"
          query={filterQuery}
          onChange={setFilterQuery}
          placeholder="Search name or category"
        />
      )}

      {items.length === 0 ? (
        <EmptyState title="No items yet." />
      ) : filteredItems.length === 0 ? (
        <EmptyState title="No items match your filter." description="Try another name or category." />
      ) : (
        <>
          <p className="wrap-anywhere text-xs font-medium text-ink-muted" aria-live="polite">
            {hasQuery ? `${filteredItems.length} of ${items.length} items match “${filterQuery}”` : `${items.length} items · most purchased first`}
          </p>
          <ListGroup>
            {filteredItems.map((item) => (
              <ListRow
                key={item.id}
                href={route.itemDetail(item.id, returnTo)}
                title={item.name}
                subtitle={`${item.category} · ${formatPurchaseCount(item.purchase_count)}`}
              />
            ))}
          </ListGroup>
        </>
      )}
    </PageContainer>
  )
}
