import { calculateSpendTotals, formatPrice } from '@/lib/types'
import type { SpendPurchase } from '@/lib/types'

type Props = {
  purchases: SpendPurchase[]
  className?: string
}

export default function SpendSummary({ purchases, className }: Props) {
  const spendTotals = calculateSpendTotals(purchases)
  const spendCards = [
    { label: 'Today', value: spendTotals.day },
    { label: 'Week', value: spendTotals.week },
    { label: 'Month', value: spendTotals.month },
    { label: 'Year', value: spendTotals.year },
    { label: 'All', value: spendTotals.allTime },
  ]

  return (
    <div className={`mt-4 px-1 py-1 text-xs text-gray-700 ${className ?? ''}`.trim()}>
      <div className="grid grid-cols-5 gap-2">
        {spendCards.map((card) => (
          <div key={card.label} className="min-w-0 text-center flex flex-col">
            <span className="font-medium text-gray-500">{card.label}:</span>
            <span className="font-semibold text-gray-900">{formatPrice(card.value)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}