'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import ErrorAlert from '@/components/ErrorAlert'

type Props = {
  initialValue: string
  onSave: (value: string) => Promise<void>
}

export default function ItemCategoryEditor({ initialValue, onSave }: Props) {
  const supabase = createClient()
  const [editing, setEditing] = useState(false)
  const [draftValue, setDraftValue] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [loadingSuggestions, setLoadingSuggestions] = useState(false)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [saveError, setSaveError] = useState<string | null>(null)
  const [fetchError, setFetchError] = useState<string | null>(null)

  const value = draftValue ?? initialValue

  const normalizedValue = value.trim().toLowerCase()
  const hasExactSuggestion = useMemo(
    () => suggestions.some((s) => s.toLowerCase() === normalizedValue),
    [suggestions, normalizedValue]
  )

  useEffect(() => {
    if (!editing) return

    const timer = setTimeout(async () => {
      setFetchError(null)
      setLoadingSuggestions(true)

      const { data, error } = await supabase
        .from('items')
        .select('category')
        .not('category', 'is', null)
        .ilike('category', `%${value.trim()}%`)
        .limit(20)

      setLoadingSuggestions(false)
      if (error) {
        setFetchError(error.message)
        setSuggestions([])
        return
      }

      const unique: string[] = []
      const seen = new Set<string>()
      for (const row of (data ?? []) as Array<{ category: string | null }>) {
        if (!row.category) continue
        const key = row.category.trim().toLowerCase()
        if (!key || seen.has(key)) continue
        seen.add(key)
        unique.push(row.category)
      }

      setSuggestions(unique)
    }, 250)

    return () => clearTimeout(timer)
  }, [editing, supabase, value])

  const cancelEditing = () => {
    setDraftValue(null)
    setSaveError(null)
    setFetchError(null)
    setSuggestions([])
    setEditing(false)
  }

  const handleSave = async () => {
    const trimmed = value.trim()
    if (!trimmed) {
      setSaveError('Category is required.')
      return
    }

    if (trimmed === initialValue.trim()) {
      setEditing(false)
      return
    }

    setSaving(true)
    setSaveError(null)
    await onSave(trimmed)
      .then(() => {
        setDraftValue(null)
        setSuggestions([])
        setEditing(false)
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : 'Failed to save category'
        setSaveError(message)
      })
    setSaving(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      void handleSave()
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      cancelEditing()
    }
  }

  if (!editing) {
    return (
      <div className="flex items-start gap-2 group">
        <div className="flex-1 min-w-0">
          <span className="text-xs text-gray-400">Category</span>
          <p className="text-sm text-gray-900 break-words">
            {value || <em className="text-gray-400">-</em>}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setDraftValue(initialValue)
            setSaveError(null)
            setFetchError(null)
            setEditing(true)
          }}
          className="text-xs text-indigo-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0 mt-0.5"
        >
          Edit
        </button>
      </div>
    )
  }

  return (
    <div>
      <span className="text-xs text-gray-400">Category</span>
      <input
        type="text"
        value={value}
        onChange={(e) => {
          setDraftValue(e.target.value)
          setSaveError(null)
        }}
        onKeyDown={handleKeyDown}
        placeholder="e.g. Whiskey, Wine, Beer"
        className="mt-1 w-full border border-indigo-400 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        autoFocus
      />

      {loadingSuggestions ? (
        <p className="mt-1 text-xs text-gray-500">Loading categories...</p>
      ) : null}

      {!loadingSuggestions && suggestions.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {suggestions.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setDraftValue(category)}
              className="text-xs px-2 py-1 rounded-full border border-gray-200 bg-gray-50 text-gray-700 hover:bg-indigo-50 hover:border-indigo-200"
            >
              {category}
            </button>
          ))}
        </div>
      ) : null}

      {value.trim() && !hasExactSuggestion ? (
        <p className="mt-1 text-xs text-gray-500">
          Save to add new category &quot;{value.trim()}&quot;.
        </p>
      ) : null}

      {fetchError ? <ErrorAlert message={fetchError} compact={true} className="mt-2" /> : null}
      {saveError ? <ErrorAlert message={saveError} compact={true} className="mt-2" /> : null}

      <div className="flex gap-2 mt-2">
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="text-xs px-3 py-1 bg-indigo-600 text-white rounded-lg disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save'}
        </button>
        <button
          type="button"
          onClick={cancelEditing}
          className="text-xs px-3 py-1 border border-gray-200 rounded-lg text-gray-500"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
