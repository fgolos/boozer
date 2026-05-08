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
  secondaryAction?: SecondaryAction
}

export default function FormActions({ submitLabel, submittingLabel, saving, secondaryAction }: Props) {
  if (secondaryAction) {
    return (
      <div className="flex gap-3">
        <button
          type="submit"
          disabled={saving}
          className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-semibold text-sm disabled:opacity-50 hover:bg-indigo-700 active:bg-indigo-800 transition-colors"
        >
          {saving ? submittingLabel : submitLabel}
        </button>
        <button
          type="button"
          onClick={secondaryAction.onClick}
          disabled={secondaryAction.busy}
          className="px-5 py-3 border border-red-300 text-red-600 rounded-xl text-sm font-semibold disabled:opacity-50 hover:bg-red-50 transition-colors"
        >
          {secondaryAction.busy ? secondaryAction.busyLabel : secondaryAction.label}
        </button>
      </div>
    )
  }

  return (
    <button
      type="submit"
      disabled={saving}
      className="w-full py-3 bg-indigo-600 text-white rounded-xl font-semibold text-sm disabled:opacity-50 hover:bg-indigo-700 active:bg-indigo-800 transition-colors"
    >
      {saving ? submittingLabel : submitLabel}
    </button>
  )
}
