'use client'

import { useEffect, useState } from 'react'

type Props = {
  label: string
  initialValue: string
  onSave: (value: string) => Promise<void>
  multiline?: boolean
  placeholder?: string
}

export default function InlineEditor({
  label,
  initialValue,
  onSave,
  multiline = false,
  placeholder,
}: Props) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(initialValue)
  const [saving, setSaving] = useState(false)
  const [baseValue, setBaseValue] = useState(initialValue)
  const [conflict, setConflict] = useState(false)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!editing && !saving) setValue(initialValue)
  }, [initialValue, editing, saving])

  const handleSave = async () => {
    if (initialValue !== baseValue) {
      setConflict(true)
      return
    }
    if (value === initialValue) {
      setEditing(false)
      return
    }
    setSaving(true)
    await onSave(value)
    setSaving(false)
    setEditing(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !multiline) handleSave()
    if (e.key === 'Escape') { setValue(initialValue); setEditing(false) }
  }

  if (!editing) {
    return (
      <div className="flex items-start gap-2 group">
        <div className="flex-1 min-w-0">
          <span className="text-xs text-gray-400">{label}</span>
          <p className="text-sm text-gray-900 break-words">{value || <em className="text-gray-400">—</em>}</p>
        </div>
        <button
          type="button"
          onClick={() => { setBaseValue(initialValue); setConflict(false); setEditing(true) }}
          className="text-xs text-indigo-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0 mt-0.5"
        >
          Edit
        </button>
      </div>
    )
  }

  return (
    <div data-unsaved-edit="true">
      <span className="text-xs text-gray-400">{label}</span>
      {multiline ? (
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={3}
          className="mt-1 w-full border border-indigo-400 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
          autoFocus
        />
      ) : (
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="mt-1 w-full border border-indigo-400 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          autoFocus
        />
      )}
      {conflict ? <p role="alert" className="text-xs text-red-600 mt-1">This value changed elsewhere. Copy your edits before cancelling.</p> : null}
      <div className="flex gap-2 mt-1">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="text-xs px-3 py-1 bg-indigo-600 text-white rounded-lg disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button
          type="button"
          onClick={() => { setValue(initialValue); setEditing(false) }}
          className="text-xs px-3 py-1 border border-gray-200 rounded-lg text-gray-500"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
