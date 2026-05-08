'use client'

import { useState } from 'react'
import ErrorAlert from '@/components/ErrorAlert'
import SuccessAlert from '@/components/SuccessAlert'
import CategoryTypeaheadInput from '@/components/CategoryTypeaheadInput'
import FormActions, { type SecondaryAction } from '@/components/FormActions'
import type { ActionResult, Item } from '@/lib/types'

type ItemFormValues = {
  name: string
  category: string
}

type Props = {
  initialValues?: {
    name?: string
    category?: string
  }
  submitLabel: string
  submittingLabel: string
  onSubmit: (values: ItemFormValues) => Promise<ActionResult<Item>>
  onSuccess?: (item: Item) => void
  showSavedMessage?: boolean
  secondaryAction?: SecondaryAction
}

export default function ItemForm({
  initialValues,
  submitLabel,
  submittingLabel,
  onSubmit,
  onSuccess,
  showSavedMessage = true,
  secondaryAction,
}: Props) {
  const [name, setName] = useState(initialValues?.name ?? '')
  const [category, setCategory] = useState(initialValues?.category ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)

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

    setSaving(true)
    setError(null)
    setSavedMessage(null)
    const result = await onSubmit({
      name: name.trim(),
      category: category.trim(),
    })
    setSaving(false)

    if (!result.success) {
      setError(result.error)
      return
    }

    if (showSavedMessage) {
      setSavedMessage('All changes saved')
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
          onChange={(e) => {
            setName(e.target.value)
            setSavedMessage(null)
          }}
          placeholder="e.g. Jameson"
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Category *</label>
        <CategoryTypeaheadInput
          value={category}
          onChange={(value) => {
            setCategory(value)
            setSavedMessage(null)
          }}
          placeholder="e.g. Whiskey, Wine, Beer"
        />
      </div>

      {savedMessage ? <SuccessAlert message={savedMessage} /> : null}
      {error ? <ErrorAlert message={error} /> : null}

      <FormActions
        submitLabel={submitLabel}
        submittingLabel={submittingLabel}
        saving={saving}
        secondaryAction={secondaryAction}
      />
    </form>
  )
}
