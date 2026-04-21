'use client'

import { useMemo, useState } from 'react'
import { parseGoogleMapsUrl } from '@/lib/actions/stores'
import ErrorAlert from '@/components/ErrorAlert'
import type { ActionResult, Store } from '@/lib/types'

type StoreFormValues = {
  name: string
  geo_lat: number | null
  geo_lng: number | null
}

type Props = {
  initialValues?: {
    name?: string
    geo_lat?: number | null
    geo_lng?: number | null
  }
  submitLabel: string
  submittingLabel: string
  onSubmit: (values: StoreFormValues) => Promise<ActionResult<Store>>
  onSuccess?: (store: Store) => void
  secondaryAction?: {
    label: string
    busyLabel: string
    busy: boolean
    onClick: () => void
  }
}

export default function StoreForm({
  initialValues,
  submitLabel,
  submittingLabel,
  onSubmit,
  onSuccess,
  secondaryAction,
}: Props) {
  const [name, setName] = useState(initialValues?.name ?? '')
  const [mapsUrl, setMapsUrl] = useState('')
  const [latValue, setLatValue] = useState(
    initialValues?.geo_lat != null ? String(initialValues.geo_lat) : ''
  )
  const [lngValue, setLngValue] = useState(
    initialValues?.geo_lng != null ? String(initialValues.geo_lng) : ''
  )
  const [extracting, setExtracting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [locationError, setLocationError] = useState<string | null>(null)

  const hasCoordinates = useMemo(
    () => latValue.trim().length > 0 && lngValue.trim().length > 0,
    [latValue, lngValue]
  )

  const parseCoordinateInput = (value: string, kind: 'latitude' | 'longitude') => {
    if (!value.trim()) return null
    const parsed = Number(value)
    if (!Number.isFinite(parsed)) return { error: `${kind} must be a valid number.` }
    if (kind === 'latitude' && (parsed < -90 || parsed > 90)) {
      return { error: 'Latitude must be between -90 and 90.' }
    }
    if (kind === 'longitude' && (parsed < -180 || parsed > 180)) {
      return { error: 'Longitude must be between -180 and 180.' }
    }
    return parsed
  }

  const handleExtractFromUrl = async () => {
    setLocationError(null)
    setError(null)

    if (!mapsUrl.trim()) {
      setLocationError('Paste a Google Maps URL first.')
      return
    }

    setExtracting(true)
    const result = await parseGoogleMapsUrl(mapsUrl)
    setExtracting(false)

    if (!result.success) {
      setLocationError(result.error)
      return
    }

    setLatValue(String(result.data.geo_lat))
    setLngValue(String(result.data.geo_lng))
    setMapsUrl(result.data.resolved_url)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!name.trim()) {
      setError('Store name is required.')
      return
    }

    const latParsed = parseCoordinateInput(latValue, 'latitude')
    if (latParsed && typeof latParsed === 'object' && 'error' in latParsed) {
      setLocationError(latParsed.error)
      return
    }

    const lngParsed = parseCoordinateInput(lngValue, 'longitude')
    if (lngParsed && typeof lngParsed === 'object' && 'error' in lngParsed) {
      setLocationError(lngParsed.error)
      return
    }

    if ((latParsed === null) !== (lngParsed === null)) {
      setLocationError('Provide both latitude and longitude, or leave both empty.')
      return
    }

    setSaving(true)
    setError(null)
    setLocationError(null)

    const result = await onSubmit({
      name: name.trim(),
      geo_lat: latParsed,
      geo_lng: lngParsed,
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
        <label className="block text-sm font-medium text-gray-700 mb-1">Store name *</label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. O'Brien's"
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-2">
        <p className="text-sm font-medium text-gray-700">Location <span className="font-normal text-gray-500">(optional)</span></p>

        <div>
          <label className="block text-xs text-gray-500 mb-1">Google Maps URL</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={mapsUrl}
              onChange={(e) => setMapsUrl(e.target.value)}
              placeholder="Paste maps link and click Extract"
              className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="button"
              onClick={handleExtractFromUrl}
              disabled={extracting || !mapsUrl.trim()}
              className="px-3 py-2 bg-gray-200 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-300 disabled:opacity-50 shrink-0"
            >
              {extracting ? 'Extracting…' : 'Extract'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Latitude</label>
            <input
              type="text"
              value={latValue}
              onChange={(e) => setLatValue(e.target.value)}
              placeholder="e.g. 53.3498"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Longitude</label>
            <input
              type="text"
              value={lngValue}
              onChange={(e) => setLngValue(e.target.value)}
              placeholder="e.g. -6.2603"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        {hasCoordinates ? (
          <p className="text-xs text-gray-500">
            Current coordinates: {latValue.trim()}, {lngValue.trim()}
          </p>
        ) : null}
      </div>

      {locationError ? <ErrorAlert message={locationError} compact={true} /> : null}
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
