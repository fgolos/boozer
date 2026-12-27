import { PRICE_TIERS } from '@/lib/mcp/shared/purchase-card-format'
import { PriceTierMarker } from '@/lib/mcp/shared/purchase-card-view'

export default function PriceTierLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
      <span>Item&apos;s €/L range:</span>
      <div className="inline-flex items-center gap-1.5">
        <span>Lowest</span>
        {PRICE_TIERS.map((tier) => <PriceTierMarker key={tier.key} tier={tier} decorative />)}
        <span>Highest</span>
      </div>
    </div>
  )
}
