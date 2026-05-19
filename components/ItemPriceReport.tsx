'use client'

import { useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Purchase } from '@/lib/types'
import { computePricePerLiter, formatPricePerLiter } from '@/lib/types'
import { route } from '@/lib/routes'

type Props = {
  purchases: Purchase[]
  returnTo?: string
}

type HistoryPoint = {
  id: string
  date: string
  store: string
  quantity: number
  ppl: number
}

type HoveredPoint = {
  pointId: string
  inRightHalf: boolean
}

type ChartPoint = HistoryPoint & {
  x: number
  y: number
  index: number
}

type PointLabel = {
  id: string
  x: number
  y: number
  text: string
  width: number
}

function formatCompactPricePerLiter(value: number): string {
  return value.toFixed(2)
}

function overlaps(
  left: number,
  right: number,
  top: number,
  bottom: number,
  boxes: Array<{ left: number; right: number; top: number; bottom: number }>
): boolean {
  return boxes.some((box) => !(right < box.left || left > box.right || bottom < box.top || top > box.bottom))
}

export default function ItemPriceReport({ purchases, returnTo }: Props) {
  const router = useRouter()
  const [hoveredPoint, setHoveredPoint] = useState<HoveredPoint | null>(null)
  const [tappedPointId, setTappedPointId] = useState<string | null>(null)
  const ignoreNextClickRef = useRef(false)

  const sortedByDateAsc = [...purchases].sort((a, b) => {
    if (a.purchased_at === b.purchased_at) {
      return a.created_at.localeCompare(b.created_at)
    }
    return a.purchased_at.localeCompare(b.purchased_at)
  })

  const historyPoints: HistoryPoint[] = sortedByDateAsc
    .map((purchase) => {
      const ppl = computePricePerLiter(purchase.unit_price_eur, purchase.unit_volume_ml)
      if (ppl === null) {
        return null
      }

      return {
        id: purchase.id,
        date: purchase.purchased_at,
        store: purchase.store?.name ?? 'Unknown store',
        quantity: purchase.quantity,
        ppl,
      }
    })
    .filter((point): point is HistoryPoint => point !== null)

  const chartPoints = historyPoints
  const hasChartPoints = chartPoints.length > 0
  const hasTrendPoints = chartPoints.length > 1
  const minPpl = hasChartPoints ? Math.min(...chartPoints.map((point) => point.ppl)) : 0
  const maxPpl = hasChartPoints ? Math.max(...chartPoints.map((point) => point.ppl)) : 0

  const sparkWidth = 420
  const sparkHeight = 140
  const edgePadding = 10
  const verticalPadding = 10
  const yAxisWidth = 0
  const rightPadding = 0
  const plotWidth = sparkWidth - yAxisWidth - rightPadding - edgePadding * 2
  const plotHeight = sparkHeight - verticalPadding * 2
  const yRange = Math.max(maxPpl - minPpl, 0.01)
  const minDate = hasChartPoints ? Math.min(...chartPoints.map((p) => new Date(p.date).getTime())) : 0
  const maxDate = hasChartPoints ? Math.max(...chartPoints.map((p) => new Date(p.date).getTime())) : 0
  const rawDateRange = maxDate - minDate
  const isDateFlat = rawDateRange === 0
  const dateRange = Math.max(rawDateRange, 1)
  const xStep = chartPoints.length > 1 ? plotWidth / (chartPoints.length - 1) : 0
  const yTicks = useMemo(() => {
    const tickCount = 5
    return Array.from({ length: tickCount }, (_, idx) => {
      const ratio = idx / (tickCount - 1)
      const y = verticalPadding + ratio * plotHeight
      return {
        y,
      }
    })
  }, [plotHeight, verticalPadding])

  const isFlat = minPpl === maxPpl
  const positionedPoints: ChartPoint[] = useMemo(
    () => chartPoints.map((point, idx) => {
      const t = new Date(point.date).getTime()
      const x = isDateFlat
        ? yAxisWidth + edgePadding + idx * xStep
        : yAxisWidth + edgePadding + ((t - minDate) / dateRange) * plotWidth
      const yRatio = isFlat ? 0.5 : (1 - (point.ppl - minPpl) / yRange)
      const y = verticalPadding + yRatio * plotHeight
      return { ...point, x, y, index: idx }
    }),
    [chartPoints, dateRange, edgePadding, isDateFlat, isFlat, minDate, minPpl, plotHeight, plotWidth, verticalPadding, xStep, yAxisWidth, yRange]
  )

  const polyline = positionedPoints.map((point) => `${point.x},${point.y}`).join(' ')
  const shouldDrawFlatLine = isFlat && positionedPoints.length > 1
  const flatLineY = positionedPoints[0]?.y ?? 0
  const flatLineStartX = positionedPoints[0]?.x ?? 0
  const flatLineEndX = positionedPoints[positionedPoints.length - 1]?.x ?? 0

  const pointColor = (ppl: number): string => {
    const normalized = (ppl - minPpl) / yRange
    if (normalized <= 0.25) return '#16a34a'
    if (normalized <= 0.5) return '#65a30d'
    if (normalized <= 0.75) return '#f59e0b'
    return '#dc2626'
  }

  const visibleLabels: PointLabel[] = useMemo(() => {
    const count = positionedPoints.length
    if (count === 0) {
      return []
    }

    const maxLabels = Math.min(count, 16)
    const selected = new Set<number>([0, count - 1])

    // Keep turning points (local peaks/troughs) because they carry trend meaning.
    for (let i = 1; i < count - 1; i += 1) {
      const prev = positionedPoints[i - 1].ppl
      const cur = positionedPoints[i].ppl
      const next = positionedPoints[i + 1].ppl
      const isPeak = cur >= prev && cur >= next
      const isTrough = cur <= prev && cur <= next
      if (isPeak || isTrough) {
        selected.add(i)
      }
    }

    const jumps = Array.from({ length: count - 1 }, (_, i) => ({
      idx: i + 1,
      delta: Math.abs(positionedPoints[i + 1].ppl - positionedPoints[i].ppl),
    }))
      .sort((a, b) => b.delta - a.delta)
      .slice(0, Math.min(4, count - 1))

    for (const jump of jumps) {
      selected.add(jump.idx)
      if (selected.size >= maxLabels) {
        break
      }
    }

    for (let step = 1; selected.size < maxLabels && step < maxLabels * 3; step += 1) {
      const idx = Math.round((step / (maxLabels - 1 || 1)) * (count - 1))
      selected.add(idx)
    }

    const mandatory = new Set<number>([0, count - 1])
    const shownLabelTexts = new Set<string>()
    const placedBoxes: Array<{ left: number; right: number; top: number; bottom: number }> = []
    const labels: PointLabel[] = []
    const sorted = [...selected].sort((a, b) => a - b)

    for (const idx of sorted) {
      const point = positionedPoints[idx]
      const text = formatCompactPricePerLiter(point.ppl)

      if (shownLabelTexts.has(text)) {
        continue
      }

      const textWidth = text.length * 6 + 10
      const centerX = Math.max(textWidth / 2 + 1, Math.min(sparkWidth - textWidth / 2 - 1, point.x))
      const highPoint = point.y < sparkHeight * 0.45
      const primaryY = highPoint ? Math.min(sparkHeight - 4, point.y + 14) : Math.max(10, point.y - 10)
      const secondaryY = highPoint ? Math.max(10, point.y - 10) : Math.min(sparkHeight - 4, point.y + 14)

      const pick = (labelY: number) => {
        const top = labelY - 9
        const bottom = labelY + 2
        const left = centerX - textWidth / 2
        const right = centerX + textWidth / 2
        return { left, right, top, bottom, y: labelY }
      }

      const primaryBox = pick(primaryY)
      const secondaryBox = pick(secondaryY)

      let chosen = primaryBox
      if (overlaps(primaryBox.left, primaryBox.right, primaryBox.top, primaryBox.bottom, placedBoxes)) {
        chosen = secondaryBox
      }

      const stillOverlaps = overlaps(chosen.left, chosen.right, chosen.top, chosen.bottom, placedBoxes)
      if (stillOverlaps && !mandatory.has(idx)) {
        continue
      }

      placedBoxes.push(chosen)
      labels.push({
        id: point.id,
        x: centerX,
        y: chosen.y,
        text,
        width: textWidth,
      })
      shownLabelTexts.add(text)
    }

    return labels
  }, [pointColor, positionedPoints, sparkHeight, sparkWidth])

  const pointById = useMemo(() => {
    const lookup = new Map<string, ChartPoint>()
    for (const point of positionedPoints) {
      lookup.set(point.id, point)
    }
    return lookup
  }, [positionedPoints])

  const activePointId = hoveredPoint?.pointId ?? tappedPointId ?? null
  const tooltipPoint = hoveredPoint ? (pointById.get(hoveredPoint.pointId) ?? null) : null

  if (!hasTrendPoints) {
    return null
  }

  return (
    <section className="mt-3 mb-4">
      <div className="mb-1 relative">
        <svg
          viewBox={`0 0 ${sparkWidth} ${sparkHeight}`}
          className="block w-full h-28"
          preserveAspectRatio="none"
          role="img"
          aria-label="Item price per liter trend line"
          onMouseLeave={() => setHoveredPoint(null)}
          onTouchStart={(e) => {
            if (e.target === e.currentTarget) {
              setHoveredPoint(null)
              setTappedPointId(null)
            }
          }}
        >
          <defs>
            <linearGradient id="priceLineGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#dc2626" />
              <stop offset="50%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#16a34a" />
            </linearGradient>
          </defs>
          {yTicks.map((tick, idx) => (
            <g key={`tick-${idx}`}>
              <line
                x1={yAxisWidth}
                y1={tick.y}
                x2={sparkWidth - rightPadding}
                y2={tick.y}
                stroke="#dbeafe"
                strokeWidth="1"
              />
            </g>
          ))}
          {shouldDrawFlatLine ? (
            <line
              x1={flatLineStartX}
              y1={flatLineY}
              x2={flatLineEndX}
              y2={flatLineY}
              stroke={pointColor(minPpl)}
              strokeWidth="3"
              strokeLinecap="round"
            />
          ) : (
            <polyline
              fill="none"
              stroke="url(#priceLineGradient)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polyline}
            />
          )}
          {visibleLabels.map((label) => (
            <text
              key={`label-${label.id}`}
              x={label.x}
              y={label.y}
              textAnchor="middle"
              fontSize="9"
              fontWeight="700"
              fill="#0f172a"
              stroke="rgba(255, 255, 255, 0.95)"
              strokeWidth="2.5"
              paintOrder="stroke"
              pointerEvents="none"
            >
              {label.text}
            </text>
          ))}
          {positionedPoints.map((point, idx) => {
            const isActive = activePointId === point.id
            const fill = pointColor(point.ppl)
            return (
              <g
                key={`${point.id}-${idx}`}
                onMouseEnter={() => setHoveredPoint({ pointId: point.id, inRightHalf: point.x > sparkWidth / 2 })}
                onClick={() => {
                  if (ignoreNextClickRef.current) {
                    ignoreNextClickRef.current = false
                    return
                  }
                  router.push(route.purchaseEdit(point.id, returnTo))
                }}
                onTouchStart={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  ignoreNextClickRef.current = true

                  if (tappedPointId === point.id) {
                    router.push(route.purchaseEdit(point.id, returnTo))
                    return
                  }

                  setTappedPointId(point.id)
                  setHoveredPoint({ pointId: point.id, inRightHalf: point.x > sparkWidth / 2 })
                }}
                className="cursor-pointer"
              >
                <circle cx={point.x} cy={point.y} r={isActive ? 10 : 8} fill={isActive ? 'rgba(30, 64, 175, 0.16)' : 'rgba(2, 6, 23, 0.08)'} />
                <circle cx={point.x} cy={point.y} r={isActive ? 6 : 5} fill={fill} stroke="white" strokeWidth="1.5" />
              </g>
            )
          })}
        </svg>
        {tooltipPoint && (
          <div
            className={`absolute top-0 pointer-events-none rounded border border-gray-200 bg-white/90 px-2 py-1.5 text-xs shadow-sm ${
              hoveredPoint!.inRightHalf ? 'left-0' : 'right-0'
            }`}
          >
            <p className="font-semibold text-gray-800 max-w-[130px] truncate">{tooltipPoint.store}</p>
            <p className="text-gray-500">{tooltipPoint.date}</p>
            <p className="text-gray-500 tabular-nums">{formatPricePerLiter(tooltipPoint.ppl)}</p>
          </div>
        )}
      </div>
    </section>
  )
}
