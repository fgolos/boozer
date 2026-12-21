'use client'

import { useEffect, useState } from 'react'
import ErrorAlert from '@/components/ErrorAlert'
import CategoryTypeaheadInput from '@/components/CategoryTypeaheadInput'
import FormActions, { type SecondaryAction } from '@/components/FormActions'
import type { ActionResult, Item } from '@/lib/types'
import InlineUrlField from '@/components/InlineUrlField'
import { normalizeItemLink, type ItemLinks } from '@/lib/item-links'
import { ROUTES } from '@/lib/routes'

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
    updated_at?: string
  }
  submitLabel: string
  submittingLabel: string
  onSubmit: (values: ItemFormValues, expectedUpdatedAt?: string) => Promise<ActionResult<Item>>
  onSuccess?: (item: Item) => void
  cancelHref?: string
  secondaryAction?: SecondaryAction
  sticky?: boolean
}

export default function ItemForm({
  initialValues,
  submitLabel,
  submittingLabel,
  onSubmit,
  onSuccess,
  cancelHref = ROUTES.items,
  secondaryAction,
  sticky,
}: Props) {
  const [name, setName] = useState(initialValues?.name ?? '')
  const [category, setCategory] = useState(initialValues?.category ?? '')
  const [manufacturerUrl, setManufacturerUrl] = useState(initialValues?.manufacturer_url ?? '')
  const [diffordsUrl, setDiffordsUrl] = useState(initialValues?.diffords_url ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [baseVersion, setBaseVersion] = useState(initialValues?.updated_at)

  useEffect(() => {
    if (dirty || saving) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(initialValues?.name ?? '')
    setCategory(initialValues?.category ?? '')
    setManufacturerUrl(initialValues?.manufacturer_url ?? '')
    setDiffordsUrl(initialValues?.diffords_url ?? '')
    setBaseVersion(initialValues?.updated_at)
  }, [initialValues, dirty, saving])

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
    const values = {
      name: name.trim(),
      category: category.trim(),
      ...links,
    }
    const result = baseVersion ? await onSubmit(values, baseVersion) : await onSubmit(values)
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
      data-unsaved-edit={dirty}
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
            setDirty(true)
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
            setDirty(true)
          }}
          placeholder="e.g. Whiskey, Wine, Beer"
        />
      </div>

      {([
        { key: 'manufacturer-url', label: 'Manufacturer URL', value: manufacturerUrl, setValue: setManufacturerUrl },
        { key: 'diffords-url', label: "Difford's Guide URL", value: diffordsUrl, setValue: setDiffordsUrl },
      ]).map(({ key, label, value, setValue }) => {
        return (
          <div key={key}>
            <label htmlFor={key} className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
            <InlineUrlField id={key} value={value} onChange={(nextValue) => {
              setValue(nextValue)
              setDirty(true)
            }} />
          </div>
        )
      })}

      {error ? <ErrorAlert message={error} /> : null}

      <FormActions
        submitLabel={submitLabel}
        submittingLabel={submittingLabel}
        saving={saving}
        cancelHref={cancelHref}
        secondaryAction={secondaryAction}
        sticky={sticky}
      />
    </form>
  )
}
