'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Purchase } from '@/lib/types'
import { computePricePerLiter, formatPricePerLiter } from '@/lib/types'
import { getPriceTier, PRICE_TIERS } from '@/lib/mcp/shared/purchase-card-format'
import PriceTierLegend from './PriceTierLegend'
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

type Placement = {
  translateX: number
  translateY: number
  alignX: string
  alignY: string
}

const CHART_WIDTH = 420
const CHART_HEIGHT = 140
const EDGE_PADDING = 10
const VERTICAL_PADDING = 10
const RIGHT_PADDING = 0
const Y_AXIS_WIDTH = 0
const GRID_TICK_COUNT = 5
const MAX_VISIBLE_LABELS = 16
const MAX_JUMP_LABELS = 4
const TOOLTIP_NEIGHBOR_DENSE_THRESHOLD = 30
const TOOLTIP_DENSE_HORIZONTAL_GAP = 34
const TOOLTIP_HORIZONTAL_GAP = 20
const TOOLTIP_VERTICAL_GAP = 10

function findClosestPoint(points: ChartPoint[], x: number): ChartPoint {
  let closestPoint = points[0]
  let minDistance = Math.abs(x - closestPoint.x)

  for (let i = 1; i < points.length; i += 1) {
    const point = points[i]
    const distance = Math.abs(x - point.x)
    if (distance < minDistance) {
      closestPoint = point
      minDistance = distance
    }
  }

  return closestPoint
}

function getTooltipPlacement(point: ChartPoint | null, points: ChartPoint[]): Placement {
  if (!point) {
    return {
      translateX: TOOLTIP_HORIZONTAL_GAP,
      translateY: -TOOLTIP_VERTICAL_GAP,
      alignX: '0',
      alignY: '-100%',
    }
  }

  const leftNeighborDistance = point.index > 0
    ? Math.abs(point.x - points[point.index - 1].x)
    : Number.POSITIVE_INFINITY
  const rightNeighborDistance = point.index < points.length - 1
    ? Math.abs(points[point.index + 1].x - point.x)
    : Number.POSITIVE_INFINITY
  const minNeighborDistance = Math.min(leftNeighborDistance, rightNeighborDistance)

  const horizontalGap = minNeighborDistance < TOOLTIP_NEIGHBOR_DENSE_THRESHOLD
    ? TOOLTIP_DENSE_HORIZONTAL_GAP
    : TOOLTIP_HORIZONTAL_GAP

  const placeOnLeft = point.x > CHART_WIDTH * 0.58
  const placeAbove = point.y > CHART_HEIGHT * 0.45

  const forceRight = point.x < 72
  const forceLeft = point.x > CHART_WIDTH - 72
  const forceBelow = point.y < 28
  const forceAbove = point.y > CHART_HEIGHT - 28

  return {
    translateX: forceRight ? horizontalGap : forceLeft ? -horizontalGap : (placeOnLeft ? -horizontalGap : horizontalGap),
    translateY: forceBelow ? TOOLTIP_VERTICAL_GAP : forceAbove ? -TOOLTIP_VERTICAL_GAP : (placeAbove ? -TOOLTIP_VERTICAL_GAP : TOOLTIP_VERTICAL_GAP),
    alignX: forceRight ? '0' : forceLeft ? '-100%' : (placeOnLeft ? '-100%' : '0'),
    alignY: forceBelow ? '0' : forceAbove ? '-100%' : (placeAbove ? '-100%' : '0'),
  }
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
  const svgRef = useRef<SVGSVGElement | null>(null)
  const activeTouchPointerIdRef = useRef<number | null>(null)
  const ignoreClickUntilRef = useRef(0)
  const [activePointId, setActivePointId] = useState<string | null>(null)
  const [isCoarsePointer, setIsCoarsePointer] = useState(false)

  useEffect(() => {
    const media = window.matchMedia('(pointer: coarse)')
    const update = () => setIsCoarsePointer(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  const labelFontSize = isCoarsePointer ? 14 : 12
  const labelCharWidth = isCoarsePointer ? 9 : 8
  const labelBasePadding = isCoarsePointer ? 16 : 14

  const chartPoints: HistoryPoint[] = useMemo(() => {
    return [...purchases]
      .sort((a, b) => {
        if (a.purchased_at === b.purchased_at) {
          return a.created_at.localeCompare(b.created_at)
        }
        return a.purchased_at.localeCompare(b.purchased_at)
      })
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
  }, [purchases])

  const hasChartPoints = chartPoints.length > 0
  const hasTrendPoints = chartPoints.length > 1
  const minPpl = hasChartPoints ? Math.min(...chartPoints.map((point) => point.ppl)) : 0
  const maxPpl = hasChartPoints ? Math.max(...chartPoints.map((point) => point.ppl)) : 0

  const plotWidth = CHART_WIDTH - Y_AXIS_WIDTH - RIGHT_PADDING - EDGE_PADDING * 2
  const plotHeight = CHART_HEIGHT - VERTICAL_PADDING * 2
  const yRange = Math.max(maxPpl - minPpl, 0.01)
  const minDate = hasChartPoints ? Math.min(...chartPoints.map((p) => new Date(p.date).getTime())) : 0
  const maxDate = hasChartPoints ? Math.max(...chartPoints.map((p) => new Date(p.date).getTime())) : 0
  const rawDateRange = maxDate - minDate
  const isDateFlat = rawDateRange === 0
  const dateRange = Math.max(rawDateRange, 1)
  const xStep = chartPoints.length > 1 ? plotWidth / (chartPoints.length - 1) : 0
  const yTicks = useMemo(() => {
    return Array.from({ length: GRID_TICK_COUNT }, (_, idx) => {
      const ratio = idx / (GRID_TICK_COUNT - 1)
      const y = VERTICAL_PADDING + ratio * plotHeight
      return {
        y,
      }
    })
  }, [plotHeight])

  const isFlat = minPpl === maxPpl
  const positionedPoints: ChartPoint[] = useMemo(
    () => chartPoints.map((point, idx) => {
      const t = new Date(point.date).getTime()
      const x = isDateFlat
        ? Y_AXIS_WIDTH + EDGE_PADDING + idx * xStep
        : Y_AXIS_WIDTH + EDGE_PADDING + ((t - minDate) / dateRange) * plotWidth
      const yRatio = isFlat ? 0.5 : (1 - (point.ppl - minPpl) / yRange)
      const y = VERTICAL_PADDING + yRatio * plotHeight
      return { ...point, x, y, index: idx }
    }),
    [chartPoints, dateRange, isDateFlat, isFlat, minDate, minPpl, plotHeight, plotWidth, xStep, yRange]
  )

  const polyline = positionedPoints.map((point) => `${point.x},${point.y}`).join(' ')
  const shouldDrawFlatLine = isFlat && positionedPoints.length > 1
  const flatLineY = positionedPoints[0]?.y ?? 0
  const flatLineStartX = positionedPoints[0]?.x ?? 0
  const flatLineEndX = positionedPoints[positionedPoints.length - 1]?.x ?? 0

  const pointColor = (ppl: number) => getPriceTier(ppl, { min: minPpl, max: maxPpl }).color

  const visibleLabels: PointLabel[] = useMemo(() => {
    const count = positionedPoints.length
    if (count === 0) {
      return []
    }

    const maxLabels = Math.min(count, MAX_VISIBLE_LABELS)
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
      .slice(0, Math.min(MAX_JUMP_LABELS, count - 1))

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

      const textWidth = text.length * labelCharWidth + labelBasePadding
      const centerX = Math.max(textWidth / 2 + 1, Math.min(CHART_WIDTH - textWidth / 2 - 1, point.x))
      const highPoint = point.y < CHART_HEIGHT * 0.45
      const primaryY = highPoint ? Math.min(CHART_HEIGHT - 4, point.y + 14) : Math.max(10, point.y - 10)
      const secondaryY = highPoint ? Math.max(10, point.y - 10) : Math.min(CHART_HEIGHT - 4, point.y + 14)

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
  }, [labelBasePadding, labelCharWidth, positionedPoints])

  const pointById = useMemo(() => {
    const lookup = new Map<string, ChartPoint>()
    for (const point of positionedPoints) {
      lookup.set(point.id, point)
    }
    return lookup
  }, [positionedPoints])

  const tooltipPoint = activePointId ? (pointById.get(activePointId) ?? null) : null
  const tooltipPlacement = useMemo(
    () => getTooltipPlacement(tooltipPoint, positionedPoints),
    [tooltipPoint, positionedPoints]
  )

  const setClosestPointFromClientPosition = (clientX: number) => {
    const svg = svgRef.current
    if (!svg || positionedPoints.length === 0) {
      return
    }

    const rect = svg.getBoundingClientRect()
    if (rect.width === 0) {
      return
    }

    const relativeX = ((clientX - rect.left) / rect.width) * CHART_WIDTH
    setActivePointId(findClosestPoint(positionedPoints, relativeX).id)
  }

  const openPurchaseEditor = (pointId: string) => {
    setActivePointId(pointId)
    router.push(route.purchaseEdit(pointId, returnTo))
  }

  if (!hasTrendPoints) {
    return hasChartPoints ? <div className="mb-3"><PriceTierLegend /></div> : null
  }

  return (
    <section className="mb-4 max-w-2xl space-y-1 rounded-xl border border-line bg-surface p-3">
      <h2 className="text-base font-semibold">Price history</h2>
      <div className="flex flex-wrap justify-between gap-1 text-xs text-ink-muted">
        <span>Low {formatPricePerLiter(minPpl)}</span>
        <span>High {formatPricePerLiter(maxPpl)}</span>
      </div>
      <div className="mb-1 relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          className="block h-auto w-full"
          style={{ touchAction: 'none' }}
          role="img"
          aria-label="Item price per liter trend line"
          onPointerDown={(e) => {
            if (e.pointerType === 'touch') {
              activeTouchPointerIdRef.current = e.pointerId
              e.currentTarget.setPointerCapture(e.pointerId)
              e.preventDefault()
            }
            setClosestPointFromClientPosition(e.clientX)
          }}
          onPointerMove={(e) => {
            if (e.pointerType === 'touch') {
              if (activeTouchPointerIdRef.current !== e.pointerId) {
                return
              }
              e.preventDefault()
            }
            setClosestPointFromClientPosition(e.clientX)
          }}
          onPointerUp={(e) => {
            if (e.pointerType === 'touch' && activeTouchPointerIdRef.current === e.pointerId) {
              activeTouchPointerIdRef.current = null
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId)
              }
              setActivePointId(null)
            }
          }}
          onPointerCancel={(e) => {
            if (e.pointerType === 'touch' && activeTouchPointerIdRef.current === e.pointerId) {
              activeTouchPointerIdRef.current = null
              setActivePointId(null)
            }
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') {
              setActivePointId(null)
            }
          }}
        >
          <defs>
            <linearGradient id="priceLineGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={PRICE_TIERS[3].color} />
              <stop offset="50%" stopColor={PRICE_TIERS[2].color} />
              <stop offset="100%" stopColor={PRICE_TIERS[0].color} />
            </linearGradient>
          </defs>
          {yTicks.map((tick, idx) => (
            <g key={`tick-${idx}`}>
              <line
                x1={Y_AXIS_WIDTH}
                y1={tick.y}
                x2={CHART_WIDTH - RIGHT_PADDING}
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
          {tooltipPoint && (
            <line
              x1={tooltipPoint.x}
              y1={VERTICAL_PADDING}
              x2={tooltipPoint.x}
              y2={CHART_HEIGHT - VERTICAL_PADDING}
              stroke="#1e40af"
              strokeOpacity="0.25"
              strokeWidth="1"
              strokeDasharray="2 3"
              pointerEvents="none"
            />
          )}
          {visibleLabels.map((label) => (
            <text
              key={`label-${label.id}`}
              x={label.x}
              y={label.y}
              textAnchor="middle"
              fontSize={labelFontSize}
              fontWeight="700"
              fill="#0f172a"
              stroke="rgba(255, 255, 255, 0.95)"
              strokeWidth="3"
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
                onMouseEnter={() => setActivePointId(point.id)}
                onClick={() => {
                  if (Date.now() < ignoreClickUntilRef.current) {
                    return
                  }
                  openPurchaseEditor(point.id)
                }}
                onPointerUp={(e) => {
                  if (e.pointerType !== 'touch') {
                    return
                  }
                  e.preventDefault()
                  e.stopPropagation()
                  ignoreClickUntilRef.current = Date.now() + 1000
                  openPurchaseEditor(point.id)
                }}
                className="cursor-pointer"
              >
                <circle cx={point.x} cy={point.y} r={isActive ? 12 : 8} fill={isActive ? 'rgba(30, 64, 175, 0.2)' : 'rgba(2, 6, 23, 0.08)'} />
                <circle cx={point.x} cy={point.y} r={isActive ? 8 : 5} fill={fill} stroke="white" strokeWidth={isActive ? '2.5' : '1.5'} />
                {isActive && (
                  <circle cx={point.x} cy={point.y} r={5} fill="none" stroke="#1e40af" strokeWidth="1.5" />
                )}
              </g>
            )
          })}
        </svg>
        {tooltipPoint && (
          <div
            className="absolute pointer-events-none rounded border border-gray-200 bg-white/90 px-2 py-1.5 text-xs shadow-sm"
            style={{
              left: `${(tooltipPoint.x / CHART_WIDTH) * 100}%`,
              top: `${(tooltipPoint.y / CHART_HEIGHT) * 100}%`,
              transform: `translate(${tooltipPlacement.translateX}px, ${tooltipPlacement.translateY}px) translate(${tooltipPlacement.alignX}, ${tooltipPlacement.alignY})`,
            }}
          >
            <p className="font-semibold text-gray-800 max-w-[130px] truncate whitespace-nowrap">{tooltipPoint.store}</p>
            <p className="text-gray-500 tabular-nums whitespace-nowrap">{formatPricePerLiter(tooltipPoint.ppl)}</p>
            <p className="text-gray-500 whitespace-nowrap">{tooltipPoint.date}</p>
          </div>
        )}
      </div>
      <div className="flex justify-between text-xs tabular-nums text-ink-muted">
        <time dateTime={chartPoints[0].date}>{chartPoints[0].date}</time>
        {!isDateFlat && <time dateTime={chartPoints[chartPoints.length - 1].date}>{chartPoints[chartPoints.length - 1].date}</time>}
      </div>
      <PriceTierLegend />
    </section>
  )
}
