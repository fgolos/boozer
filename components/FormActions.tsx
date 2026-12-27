import { useLayoutEffect, useRef } from 'react'
import CancelLink from '@/components/CancelLink'
import { Button } from '@/components/ui/Button'
import { InlineError } from '@/components/ui/States'

export type SecondaryAction = {
  separate?: boolean
  label: string
  busyLabel: string
  busy: boolean
  onClick: () => void
}

type Props = {
  submitLabel: string
  submittingLabel: string
  saving: boolean
  cancelHref: string
  secondaryAction?: SecondaryAction
  actionError?: string | null
  /** Dock actions at the bottom on pages without BottomNav. */
  sticky?: boolean
}

export default function FormActions({
  submitLabel,
  submittingLabel,
  saving,
  cancelHref,
  secondaryAction,
  actionError,
  sticky = false,
}: Props) {
  const errorRegion = useRef<HTMLDivElement>(null)
  const errorSpace = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const region = errorRegion.current
    const space = errorSpace.current
    if (!region || !space) return

    const reserveSpace = () => {
      space.style.height = `${region.getBoundingClientRect().height}px`
    }
    reserveSpace()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reserveSpace)
    observer?.observe(region)
    return () => observer?.disconnect()
  }, [actionError, sticky])

  const secondary = secondaryAction && (
    <Button variant="danger" className={secondaryAction.separate ? 'w-full' : ''} onClick={secondaryAction.onClick} disabled={saving || secondaryAction.busy}>
      {secondaryAction.busy ? secondaryAction.busyLabel : secondaryAction.label}
    </Button>
  )
  const content = (
    <div>
      {actionError && (
        <div ref={errorRegion} className="pb-2"><InlineError message={actionError} /></div>
      )}
      <div className="flex gap-2 sm:gap-3">
        {secondaryAction?.separate && <CancelLink href={cancelHref} replace />}
        <Button
          type="submit"
          disabled={saving || secondaryAction?.busy}
          className="flex-1"
        >
          {saving ? submittingLabel : submitLabel}
        </Button>
        {!secondaryAction?.separate && secondary}
        {!secondaryAction?.separate && <CancelLink href={cancelHref} />}
      </div>
    </div>
  )

  if (!sticky) {
    return <>{secondaryAction?.separate && secondary}{content}</>
  }

  return (
    <>
      {secondaryAction?.separate && (
        <div className="space-y-2 border-t border-line pt-4">
          {secondary}
          <p className="text-xs text-ink-muted">Asks for confirmation. Only available while editing.</p>
        </div>
      )}
      {actionError && <div ref={errorSpace} aria-hidden="true" />}
      <div className="fixed bottom-0 left-0 right-0 bg-surface border-t border-line z-50 pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-lg mx-auto px-4 py-2">{content}</div>
      </div>
    </>
  )
}
