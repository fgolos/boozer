'use client'

import { useState } from 'react'
import ErrorAlert from '@/components/ErrorAlert'
import CategoryTypeaheadInput from '@/components/CategoryTypeaheadInput'
import FormActions, { type SecondaryAction } from '@/components/FormActions'
import type { ActionResult, Item } from '@/lib/types'
import { getProductUrlLink } from '@/lib/types'
import { normalizeItemLink, type ItemLinks } from '@/lib/item-links'

type ItemFormValues = {
  name: string
  category: string
} & ItemLinks

type Props = {
  initialValues?: {
    name?: string
    category?: string
    manufacturer_url?: string | null
    diffords_url?: string | null
  }
  submitLabel: string
  submittingLabel: string
  onSubmit: (values: ItemFormValues) => Promise<ActionResult<Item>>
  onSuccess?: (item: Item) => void
  secondaryAction?: SecondaryAction
  sticky?: boolean
}

export default function ItemForm({
  initialValues,
  submitLabel,
  submittingLabel,
  onSubmit,
  onSuccess,
  secondaryAction,
  sticky,
}: Props) {
  const [name, setName] = useState(initialValues?.name ?? '')
  const [category, setCategory] = useState(initialValues?.category ?? '')
  const [manufacturerUrl, setManufacturerUrl] = useState(initialValues?.manufacturer_url ?? '')
  const [diffordsUrl, setDiffordsUrl] = useState(initialValues?.diffords_url ?? '')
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

    let links: ItemLinks
    try {
      links = { manufacturer_url: normalizeItemLink(manufacturerUrl), diffords_url: normalizeItemLink(diffordsUrl, true) }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Invalid URL')
      return
    }

    setSaving(true)
    setError(null)
    const result = await onSubmit({
      name: name.trim(),
      category: category.trim(),
      ...links,
    })
    setSaving(false)

    if (!result.success) {
      setError(result.error)
      return
    }

    onSuccess?.(result.data)
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="max-w-lg mx-auto px-4 pt-4 pb-3 space-y-3"
    >
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Item name *</label>
        <input
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value)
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
          }}
          placeholder="e.g. Whiskey, Wine, Beer"
        />
      </div>

      {([
        { key: 'manufacturer-url', label: 'Manufacturer URL', value: manufacturerUrl, setValue: setManufacturerUrl },
        { key: 'diffords-url', label: "Difford's Guide URL", value: diffordsUrl, setValue: setDiffordsUrl },
      ]).map(({ key, label, value, setValue }) => {
        const link = getProductUrlLink(value)
        return (
          <div key={key}>
            <label htmlFor={key} className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
            <div className="flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 focus-within:ring-2 focus-within:ring-indigo-500">
              <input
                id={key}
                type="url"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="https://example.com"
                title={value || undefined}
                className="min-w-0 w-0 flex-1 truncate bg-transparent py-2 text-sm focus:text-clip focus:outline-none"
              />
              {link ? (
                <a
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={link.label}
                  className="ml-auto shrink-0 max-w-[45%] truncate text-xs text-indigo-500 hover:underline"
                >
                  {link.label}
                </a>
              ) : null}
            </div>
          </div>
        )
      })}

      {error ? <ErrorAlert message={error} /> : null}

      <FormActions
        submitLabel={submitLabel}
        submittingLabel={submittingLabel}
        saving={saving}
        secondaryAction={secondaryAction}
        sticky={sticky}
      />
    </form>
  )
}
