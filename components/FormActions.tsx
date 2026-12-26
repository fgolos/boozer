import CancelLink from '@/components/CancelLink'
import { Button } from '@/components/ui/Button'
import { InlineError } from '@/components/ui/States'

export type SecondaryAction = {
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
  const content = (
    <div className="space-y-2">
      {actionError && <InlineError message={actionError} />}
      <div className="flex gap-2 sm:gap-3">
        <Button
          type="submit"
          disabled={saving || secondaryAction?.busy}
          className="flex-1"
        >
          {saving ? submittingLabel : submitLabel}
        </Button>
        {secondaryAction && (
          <Button
            variant="danger"
            onClick={secondaryAction.onClick}
            disabled={saving || secondaryAction.busy}
          >
            {secondaryAction.busy ? secondaryAction.busyLabel : secondaryAction.label}
          </Button>
        )}
        <CancelLink href={cancelHref} />
      </div>
    </div>
  )

  if (!sticky) {
    return content
  }

  return (
    <div className="fixed bottom-0 left-0 right-0 bg-surface border-t border-line z-50 pb-[env(safe-area-inset-bottom)]">
      <div className="max-w-lg mx-auto px-4 py-2">{content}</div>
    </div>
  )
}
