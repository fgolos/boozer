'use client'

import { useEffect, useState } from 'react'
import { getItemVolumeHistory } from '@/lib/actions/items'
import { getPurchaseOptions } from '@/lib/actions/bar'
import { Chip } from '@/components/ui/Chip'
import { Field, Input, Select } from '@/components/ui/Field'
import { InlineError } from '@/components/ui/States'
import { formatVolume, purchaseLabel, type BottlePurchase, type PurchaseOption } from '@/lib/bar'

export function ChoiceChips<T extends string>({ label, options, value, onChange }: {
  label: string
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <fieldset className="min-w-0 space-y-1">
      <legend className="text-sm font-medium text-ink-muted">{label}</legend>
      <div className="flex flex-wrap gap-1">
        {options.map((option) => (
          <Chip key={option.value} selected={value === option.value} onClick={() => onChange(option.value)}>
            {option.label}
          </Chip>
        ))}
      </div>
    </fieldset>
  )
}

/** Nominal bottle size with one-tap chips from the Item's purchase history. */
export function VolumeField({ id, itemId, value, onChange, prefillSingle = false }: {
  id: string
  itemId: string | null
  value: string
  onChange: (value: string) => void
  prefillSingle?: boolean
}) {
  const [chips, setChips] = useState<number[]>([])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      if (!itemId) {
        setChips([])
        return
      }
      const result = await getItemVolumeHistory(itemId)
      if (cancelled) return
      const volumes = result.success ? result.data.previousVolumes : []
      setChips(volumes)
      if (prefillSingle && volumes.length === 1 && !value) onChange(String(volumes[0]))
    }
    void load()
    return () => {
      cancelled = true
    }
    // Only a new Item reloads its history; the prefill must not override later edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId])

  return (
    <Field id={id} label={<>Volume (mL) <span className="font-normal">(optional)</span></>}>
      <div className="flex flex-wrap gap-1">
        {chips.map((chip) => {
          const selected = value === String(chip)
          return (
            <Chip key={chip} selected={selected} onClick={() => onChange(selected ? '' : String(chip))}>
              {formatVolume(chip)}
            </Chip>
          )
        })}
        <div className="min-w-20 flex-1">
          <Input
            id={id}
            type="text"
            inputMode="numeric"
            value={chips.some((chip) => value === String(chip)) ? '' : value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="mL"
          />
        </div>
      </div>
    </Field>
  )
}

/**
 * Optional link to one exact purchase of the same Item. Purchases whose quantity is already
 * covered by linked bottles cannot take `needed` more; `current` is the bottle's own link.
 */
export function PurchaseField({ id, itemId, value, onChange, needed, current = null }: {
  id: string
  itemId: string | null
  value: string
  onChange: (value: string) => void
  needed: number
  current?: BottlePurchase | null
}) {
  const [options, setOptions] = useState<PurchaseOption[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setOptions(null)
      setError(null)
      if (!itemId) return
      const result = await getPurchaseOptions(itemId)
      if (cancelled) return
      if (result.success) setOptions(result.data)
      else setError(result.error)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [itemId])

  if (!itemId) return null
  const list = options ?? []
  const extra = current && !list.some((option) => option.id === current.id) ? current : null

  return (
    <Field id={id} label={<>Purchase <span className="font-normal">(optional)</span></>}>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={!options && !error}>
        <option value="">{options || error ? 'Not linked' : 'Loading purchases…'}</option>
        {extra && <option value={extra.id}>{purchaseLabel(extra)}</option>}
        {list.map((option) => {
          const own = option.id === current?.id ? 1 : 0
          const full = option.quantity - option.linked + own < needed
          return (
            <option key={option.id} value={option.id} disabled={full && option.id !== value}>
              {purchaseLabel(option)} · {option.linked} of {option.quantity} linked
            </option>
          )
        })}
      </Select>
      {options && !list.length && !extra && <p className="text-xs text-ink-subtle">No recorded purchases of this item.</p>}
      {error && <InlineError message={error} />}
    </Field>
  )
}
