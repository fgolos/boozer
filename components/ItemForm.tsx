'use client'

import { useState } from 'react'
import ErrorAlert from '@/components/ErrorAlert'
import type { ActionResult, Item } from '@/lib/types'

type ItemFormValues = {
  name: string
  category: string
  default_volume_ml: number | null
}

type Props = {
  initialValues?: {
    name?: string
    category?: string
    default_volume_ml?: number | null
  }
  submitLabel: string
  submittingLabel: string
  onSubmit: (values: ItemFormValues) => Promise<ActionResult<Item>>
  onSuccess?: (item: Item) => void
  secondaryAction?: {
    label: string
    busyLabel: string
    busy: boolean
    onClick: () => void
  }
}

export default function ItemForm({
  initialValues,
  submitLabel,
  submittingLabel,
  onSubmit,
  onSuccess,
  secondaryAction,
}: Props) {
  const [name, setName] = useState(initialValues?.name ?? '')
  const [category, setCategory] = useState(initialValues?.category ?? '')
  const [defaultVolume, setDefaultVolume] = useState(
    initialValues?.default_volume_ml != null ? String(initialValues.default_volume_ml) : ''
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!name.trim()) {
      setError('Item name is required.')
      return
    }

    if (!category.trim()) {
      setError('Category is required.')
      return
    }

    let parsedVolume: number | null = null
    if (defaultVolume.trim()) {
      const parsed = Number(defaultVolume)
      if (!Number.isFinite(parsed) || parsed <= 0 || !Number.isInteger(parsed)) {
        setError('Default volume must be a whole number greater than 0.')
        return
      }
      parsedVolume = parsed
    }

    setSaving(true)
    setError(null)
    const result = await onSubmit({
      name: name.trim(),
      category: category.trim(),
      default_volume_ml: parsedVolume,
    })
    setSaving(false)

    if (!result.success) {
      setError(result.error)
      return
    }

    onSuccess?.(result.data)
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="max-w-lg mx-auto px-4 pt-4 pb-8 space-y-5">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Item name *</label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Jameson"
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Category *</label>
        <input
          type="text"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="e.g. Whiskey, Wine, Beer"
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Default volume (mL) <span className="font-normal">(optional)</span></label>
        <input
          type="number"
          min="1"
          step="1"
          value={defaultVolume}
          onChange={(e) => setDefaultVolume(e.target.value)}
          placeholder="e.g. 700"
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      {error ? <ErrorAlert message={error} /> : null}

      {secondaryAction ? (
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
      ) : (
        <button
          type="submit"
          disabled={saving}
          className="w-full py-3 bg-indigo-600 text-white rounded-xl font-semibold text-sm disabled:opacity-50 hover:bg-indigo-700 active:bg-indigo-800 transition-colors"
        >
          {saving ? submittingLabel : submitLabel}
        </button>
      )}
    </form>
  )
}
