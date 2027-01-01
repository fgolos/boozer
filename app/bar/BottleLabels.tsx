import { Fragment } from 'react'
import { Badge } from '@/components/ui/Badge'
import { STATUS_LABEL, bottleFacts, type BottleStatus } from '@/lib/bar'

export function StatusBadge({ status, className }: { status: BottleStatus; className?: string }) {
  return <Badge tone={status === 'low' ? 'warning' : 'neutral'} className={className}>{STATUS_LABEL[status]}</Badge>
}

/** Secondary bottle facts that wrap between facts, keeping each separator on the line of the fact before it. */
export function BottleFacts({ bottle }: { bottle: Parameters<typeof bottleFacts>[0] }) {
  const facts = bottleFacts(bottle)
  return facts.map((fact, index) => (
    <Fragment key={index}>
      {index > 0 && ' '}
      <span className="inline-block">{fact}{index < facts.length - 1 && '\u00a0·'}</span>
    </Fragment>
  ))
}
