'use client'

import { ListGroup, ListRow, SectionHeader } from '@/components/ui/Surfaces'
import { ButtonLink } from '@/components/ui/Button'
import { useGeo } from '@/lib/context/GeoContext'
import { formatDistance } from '@/lib/format'
import { ROUTES, route } from '@/lib/routes'

export default function GeoStoreLink() {
  const { nearbyStores, loading, keepNearbyWhileRefreshing } = useGeo()
  const hasNearbyStores = nearbyStores.length > 0
  const shouldShowNearbyStores = hasNearbyStores && (!loading || keepNearbyWhileRefreshing)

  if (!shouldShowNearbyStores) return null

  return (
    <section className="space-y-3">
      <SectionHeader title="Nearby Stores" count={nearbyStores.length}
        action={<ButtonLink href={ROUTES.stores} variant="ghost">All stores</ButtonLink>} />
      <ListGroup>
        {nearbyStores.map(({ store, distanceMetres }) => (
          <ListRow
            key={store.id}
            href={route.storeDetail(store.id)}
            title={store.name}
            subtitle={formatDistance(distanceMetres)}
            action={store.geo_lat != null && store.geo_lng != null ? {
              href: `https://www.google.com/maps/dir/?api=1&destination=${store.geo_lat},${store.geo_lng}`,
              label: `Directions to ${store.name}`,
              text: 'Directions',
            } : undefined}
          />
        ))}
      </ListGroup>
    </section>
  )
}
