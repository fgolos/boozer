'use client'

import { useState } from 'react'
import { SearchField } from '@/components/ui/Field'
import { ListGroup, ListRow, PageContainer, SectionHeader } from '@/components/ui/Surfaces'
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
  const [filterQuery, setFilterQuery] = useState('')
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
    <PageContainer className="space-y-3">
      {showSearch && (
        <SearchField
          label="Search items by name or category"
          value={filterQuery}
          onChange={(e) => setFilterQuery(e.target.value)}
          placeholder="Search name or category"
        />
      )}

      {items.length === 0 ? (
        <EmptyState title="No items yet." />
      ) : filteredItems.length === 0 ? (
        <EmptyState title="No items match your filter." description="Try another name or category." />
      ) : (
        <>
          <SectionHeader title="Saved Items" count={filteredItems.length} />
          <ListGroup>
            {filteredItems.map((item) => (
              <ListRow
                key={item.id}
                href={route.itemDetail(item.id, ROUTES.items)}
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
