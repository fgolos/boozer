import CancelLink from '@/components/CancelLink'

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
  /** Dock actions at the bottom on pages without BottomNav. */
  sticky?: boolean
}

export default function FormActions({
  submitLabel,
  submittingLabel,
  saving,
  cancelHref,
  secondaryAction,
  sticky = false,
}: Props) {
  const content = (
    <div className="flex gap-2 sm:gap-3">
      <button
        type="submit"
        disabled={saving}
        className="flex-1 min-w-11 min-h-11 px-2 py-2 bg-indigo-600 text-white rounded-xl font-semibold text-sm disabled:opacity-50 hover:bg-indigo-700 active:bg-indigo-800 transition-colors"
      >
        {saving ? submittingLabel : submitLabel}
      </button>
      {secondaryAction && (
        <button
          type="button"
          onClick={secondaryAction.onClick}
          disabled={secondaryAction.busy}
          className="min-h-11 min-w-11 px-4 py-2 border border-red-300 text-red-600 rounded-xl text-sm font-semibold disabled:opacity-50 hover:bg-red-50 transition-colors"
        >
          {secondaryAction.busy ? secondaryAction.busyLabel : secondaryAction.label}
        </button>
      )}
      <CancelLink href={cancelHref} />
    </div>
  )

  if (!sticky) {
    return content
  }

  return (
    <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 z-50 pb-[env(safe-area-inset-bottom)]">
      <div className="max-w-lg mx-auto px-4 py-1.5">{content}</div>
    </div>
  )
}
