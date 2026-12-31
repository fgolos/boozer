'use client'

import { useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import { updateBottle } from '@/lib/actions/bar'
import FormActions from '@/components/FormActions'
import { Field, Input, Textarea } from '@/components/ui/Field'
import {
  BOTTLE_SOURCES, BOTTLE_STATUSES, SOURCE_LABEL, STATUS_LABEL, localDate, statusChange,
  type BarBottle, type BottleSource, type BottleState, type BottleStatus,
} from '@/lib/bar'
import { ChoiceChips, PurchaseField, VolumeField } from '../BottleFields'

const STATES = BOTTLE_STATUSES.map((value) => ({ value, label: STATUS_LABEL[value] }))
const SOURCES = BOTTLE_SOURCES.map((value) => ({ value, label: SOURCE_LABEL[value] }))
const dateClass = 'block box-border max-w-full [@supports(-webkit-touch-callout:none)]:appearance-none'

export default function BottleForm({ bottle, back }: { bottle: BarBottle; back: string }) {
  const id = useId()
  const router = useRouter()
  const today = localDate()
  const saved: BottleState = {
    status: bottle.status,
    opened_at: bottle.opened_at,
    finished_at: bottle.finished_at,
    removal_note: bottle.removal_note,
  }

  const [state, setState] = useState<BottleState>(saved)
  const [volume, setVolume] = useState(bottle.volume_ml ? String(bottle.volume_ml) : '')
  const [source, setSource] = useState<BottleSource>(bottle.source)
  const [purchase, setPurchase] = useState(bottle.purchase_id ?? '')
  const [notes, setNotes] = useState(bottle.notes ?? '')
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const edit = <T,>(set: (value: T) => void) => (value: T) => {
    setDirty(true)
    set(value)
  }

  // Dates follow the chosen state from the saved bottle, so trying another state and coming
  // back restores the known dates instead of compounding changes.
  const changeStatus = (status: BottleStatus) => {
    setDirty(true)
    setState(status === bottle.status ? saved : statusChange(bottle, status, today, bottle.removal_note))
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
    if (volume.trim() && (!/^\d+$/.test(volume.trim()) || parseInt(volume.trim(), 10) <= 0)) {
      return invalid('volume', 'Volume must be a positive whole number.')
    }
    if (state.status === 'finished' && !state.finished_at) return invalid('finished', 'Finished date is required.')
    if (state.opened_at && state.finished_at && state.finished_at < state.opened_at) {
      return invalid('finished', 'The finishing date cannot be before the opening date.')
    }

    setSaving(true)
    setError(null)
    const result = await updateBottle(bottle.id, {
      status: state.status,
      opened_at: state.status === 'sealed' ? null : state.opened_at || null,
      finished_at: state.status === 'finished' ? state.finished_at : null,
      removal_note: state.status === 'removed' ? state.removal_note?.trim() || null : null,
      volume_ml: volume.trim() ? parseInt(volume.trim(), 10) : null,
      source,
      purchase_id: source === 'purchase' && purchase ? purchase : null,
      notes: notes.trim() || null,
    }, bottle.updated_at).catch((error: unknown) => {
      console.error('Could not confirm bottle save', error)
      return { success: false as const, error: 'Could not confirm the save. Check the bottle before trying again.' }
    })

    if (!result.success) {
      setSaving(false)
      setError(result.error)
      return
    }
    setDirty(false)
    router.push(back)
  }

  return (
    <form onSubmit={handleSubmit} onChangeCapture={() => setDirty(true)} data-unsaved-edit={dirty} noValidate className="ui-form">
      <ChoiceChips label="State" options={STATES} value={state.status} onChange={changeStatus} />

      {state.status !== 'sealed' && (
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id={`${id}-opened`} label={<>Opened <span className="font-normal">(empty if unknown)</span></>}>
            <Input id={`${id}-opened`} type="date" max={today} className={dateClass} value={state.opened_at ?? ''}
              onChange={(e) => setState({ ...state, opened_at: e.target.value || null })} />
          </Field>
          {state.status === 'finished' && (
            <Field id={`${id}-finished`} label="Finished *">
              <Input id={`${id}-finished`} type="date" max={today} className={dateClass} value={state.finished_at ?? ''}
                onChange={(e) => setState({ ...state, finished_at: e.target.value || null })} />
            </Field>
          )}
        </div>
      )}

      {state.status === 'removed' && (
        <Field id={`${id}-reason`} label={<>Reason <span className="font-normal">(optional)</span></>}>
          <Textarea id={`${id}-reason`} rows={2} maxLength={1000} value={state.removal_note ?? ''}
            placeholder="e.g. Gave it away, broken"
            onChange={(e) => setState({ ...state, removal_note: e.target.value })} />
        </Field>
      )}

      <VolumeField id={`${id}-volume`} itemId={bottle.item_id} value={volume} onChange={edit(setVolume)} />

      <ChoiceChips label="Source" options={SOURCES} value={source} onChange={changeSource} />

      {source === 'purchase' && (
        <PurchaseField id={`${id}-purchase`} itemId={bottle.item_id} value={purchase} onChange={edit(setPurchase)}
          needed={1} current={bottle.purchase} />
      )}

      <Field id={`${id}-notes`} label={<>Notes <span className="font-normal">(optional)</span></>}>
        <Textarea id={`${id}-notes`} rows={2} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)}
          placeholder={source === 'gift' ? 'e.g. From Anna, birthday' : 'Add notes'} />
      </Field>

      <FormActions submitLabel="Save changes" submittingLabel="Saving…" saving={saving} actionError={error} cancelHref={back} sticky />
    </form>
  )
}
