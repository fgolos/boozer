'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/neon/client'
import { addBottles } from '@/lib/actions/bar'
import FormActions from '@/components/FormActions'
import { Chip } from '@/components/ui/Chip'
import { Field, Input, Textarea } from '@/components/ui/Field'
import ItemTypeaheadInput from '@/components/ItemTypeaheadInput'
import CategoryTypeaheadInput from '@/components/CategoryTypeaheadInput'
import { ROUTES, route } from '@/lib/routes'
import { itemNameKey, type PurchaseItem } from '@/lib/purchase-item'
import { SOURCE_LABEL, STATUS_LABEL, type ActiveStatus, type BottleSource } from '@/lib/bar'
import { ChoiceChips, PurchaseField, VolumeField } from '../BottleFields'

const QUANTITY_PRESETS = [1, 2, 3, 4, 5, 6]
const MAX_BOTTLES = 50
const STATES = (['sealed', 'open', 'low'] as const).map((value) => ({ value, label: STATUS_LABEL[value] }))
const SOURCES = (['initial', 'gift', 'purchase'] as const).map((value) => ({ value, label: SOURCE_LABEL[value] }))

type Props = {
  itemId: string | null
  purchaseId: string | null
  returnTo: string | null
}

export default function NewBottleForm({ itemId, purchaseId, returnTo }: Props) {
  const id = useId()
  const router = useRouter()
  const ids = useRef<string[] | null>(null)

  const [item, setItem] = useState<PurchaseItem | null>(null)
  const [itemName, setItemName] = useState('')
  const [category, setCategory] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [customQuantity, setCustomQuantity] = useState(false)
  const [volume, setVolume] = useState('')
  const [status, setStatus] = useState<ActiveStatus>('sealed')
  const [openedAt, setOpenedAt] = useState('')
  const [source, setSource] = useState<BottleSource>(purchaseId ? 'purchase' : 'initial')
  const [purchase, setPurchase] = useState(purchaseId ?? '')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!itemId) return
    createClient().from('items').select('id, name, category').eq('id', itemId).maybeSingle()
      .then(({ data }) => {
        if (!data) return
        setItem(data)
        setItemName(data.name)
      })
  }, [itemId])

  const count = /^\d+$/.test(quantity.trim()) ? parseInt(quantity.trim(), 10) : 0

  const selectItem = (next: PurchaseItem) => {
    setItem(next)
    setItemName(next.name)
    setCategory(next.category)
    setVolume('')
    setPurchase('')
  }

  const changeItemName = (value: string) => {
    setItemName(value)
    if (item && itemNameKey(value) !== itemNameKey(item.name)) {
      setItem(null)
      setCategory('')
      setVolume('')
      setPurchase('')
    }
  }

  const changeSource = (next: BottleSource) => {
    setDirty(true)
    setSource(next)
    if (next !== 'purchase') setPurchase('')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return

    const invalid = (field: string, message: string) => {
      setError(message)
      document.getElementById(`${id}-${field}`)?.focus()
    }
    if (!itemName.trim()) return invalid('item', 'Item is required.')
    if (!item && !category.trim()) return invalid('category', 'Category is required for new items.')
    if (count < 1 || count > MAX_BOTTLES) return invalid('quantity', `Add 1 to ${MAX_BOTTLES} bottles.`)
    if (volume.trim() && (!/^\d+$/.test(volume.trim()) || parseInt(volume.trim(), 10) <= 0)) {
      return invalid('volume', 'Volume must be a positive whole number.')
    }

    ids.current ??= Array.from({ length: MAX_BOTTLES }, () => crypto.randomUUID())
    setSaving(true)
    setError(null)
    const result = await addBottles({
      ids: ids.current.slice(0, count),
      ...(item ? { item_id: item.id } : { new_item_name: itemName.trim(), new_item_category: category.trim() }),
      purchase_id: source === 'purchase' && purchase ? purchase : null,
      volume_ml: volume.trim() ? parseInt(volume.trim(), 10) : null,
      status,
      source,
      opened_at: status !== 'sealed' && openedAt ? openedAt : null,
      notes: notes.trim() || null,
    }).catch((error: unknown) => {
      console.error('Could not confirm bottle save', error)
      return { success: false as const, error: 'Could not confirm the save. Check My Bar before trying again.' }
    })

    if (!result.success) {
      setSaving(false)
      setError(result.error)
      return
    }
    setDirty(false)
    router.push(returnTo ?? ROUTES.bar)
  }

  return (
    <form onSubmit={handleSubmit} onChangeCapture={() => setDirty(true)} data-unsaved-edit={dirty} noValidate className="ui-form">
      <Field id={`${id}-item`} label="Item *">
        <ItemTypeaheadInput
          id={`${id}-item`}
          value={itemName}
          onChange={changeItemName}
          onItemSelect={selectItem}
          statusText={itemName.trim() ? (item ? (item.category || 'Existing') : 'New') : null}
          statusTone={item ? 'muted' : 'new'}
          statusLink={item ? route.itemDetail(item.id) : null}
        />
      </Field>

      {!item && itemName.trim() && (
        <Field id={`${id}-category`} label="Category *">
          <CategoryTypeaheadInput
            id={`${id}-category`}
            value={category}
            onChange={(value) => {
              setCategory(value)
              setDirty(true)
            }}
            placeholder="e.g. Whiskey, Wine, Beer"
          />
        </Field>
      )}

      <Field id={`${id}-quantity`} label="Bottles *">
        <div className="flex flex-wrap gap-1">
          {QUANTITY_PRESETS.map((num) => (
            <Chip key={num} selected={!customQuantity && quantity === String(num)} aria-label={`${num} bottle${num === 1 ? '' : 's'}`}
              onClick={() => {
                setDirty(true)
                setQuantity(String(num))
                setCustomQuantity(false)
              }}>
              {num}
            </Chip>
          ))}
          <div className="min-w-12 flex-1">
            <Input
              id={`${id}-quantity`}
              type="text"
              inputMode="numeric"
              value={customQuantity ? quantity : ''}
              onChange={(e) => {
                setQuantity(e.target.value)
                setCustomQuantity(true)
              }}
              placeholder="#"
              className="text-center"
            />
          </div>
        </div>
      </Field>

      <VolumeField id={`${id}-volume`} itemId={item?.id ?? null} value={volume} onChange={(value) => {
        setDirty(true)
        setVolume(value)
      }} prefillSingle />

      <ChoiceChips label="State" options={STATES} value={status} onChange={(next) => {
        setDirty(true)
        setStatus(next)
      }} />

      {status !== 'sealed' && (
        <Field id={`${id}-opened`} label={<>Opened <span className="font-normal">(optional, leave empty if unknown)</span></>}>
          <Input id={`${id}-opened`} type="date" value={openedAt} onChange={(e) => setOpenedAt(e.target.value)}
            className="block box-border max-w-full [@supports(-webkit-touch-callout:none)]:appearance-none" />
        </Field>
      )}

      <ChoiceChips label="Source" options={SOURCES} value={source} onChange={changeSource} />

      {source === 'purchase' && (
        <PurchaseField id={`${id}-purchase`} itemId={item?.id ?? null} value={purchase} needed={Math.max(count, 1)}
          onChange={(value) => {
            setDirty(true)
            setPurchase(value)
          }} />
      )}

      <Field id={`${id}-notes`} label={<>Notes <span className="font-normal">(optional)</span></>}>
        <Textarea
          id={`${id}-notes`}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          maxLength={4000}
          placeholder={source === 'gift' ? 'e.g. From Anna, birthday' : 'Add notes'}
        />
      </Field>

      <FormActions
        submitLabel={count > 1 ? `Add ${count} bottles` : 'Add bottle'}
        submittingLabel="Saving…"
        saving={saving}
        actionError={error}
        cancelHref={returnTo ?? ROUTES.bar}
        sticky
      />
    </form>
  )
}
