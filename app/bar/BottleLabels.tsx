import { Fragment } from 'react'
import { Badge } from '@/components/ui/Badge'
import { STATUS_LABEL, bottleFacts, type BottleStatus } from '@/lib/bar'

export function StatusBadge({ status, className }: { status: BottleStatus; className?: string }) {
  return <Badge tone={status === 'low' ? 'warning' : 'neutral'} className={className}>{STATUS_LABEL[status]}</Badge>
}

/** Secondary bottle facts that wrap between facts rather than inside a date or volume. */
export function BottleFacts({ bottle }: { bottle: Parameters<typeof bottleFacts>[0] }) {
  return bottleFacts(bottle).map((fact, index) => (
    <Fragment key={index}>
      {index > 0 && ' · '}
      <span className="inline-block">{fact}</span>
    </Fragment>
  ))
}
