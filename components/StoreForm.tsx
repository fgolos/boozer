'use client'

import { useState } from 'react'
import Link from 'next/link'
import { parseGoogleMapsUrl } from '@/lib/actions/stores'
import ErrorAlert from '@/components/ErrorAlert'
import SuccessAlert from '@/components/SuccessAlert'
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
  showSavedMessage?: boolean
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
  showSavedMessage = true,
  secondaryAction,
}: Props) {
  const [name, setName] = useState(initialValues?.name ?? '')
  const [coordInput, setCoordInput] = useState(
    initialValues?.geo_lat != null && initialValues?.geo_lng != null
      ? `${initialValues.geo_lat},${initialValues.geo_lng}`
      : ''
  )
  const [mapsUrl, setMapsUrl] = useState('')
  const [extracting, setExtracting] = useState(false)
  const [resolvingCurrentLocation, setResolvingCurrentLocation] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [locationError, setLocationError] = useState<string | null>(null)
  const [currentLocationError, setCurrentLocationError] = useState<string | null>(null)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)

  const parseCoordinates = (value: string): { geo_lat: number; geo_lng: number } | null => {
    const trimmed = value.trim()
    if (!trimmed) return null
    const [latRaw, lngRaw] = trimmed.split(',').map((x) => x.trim())
    const geo_lat = Number(latRaw)
    const geo_lng = Number(lngRaw)
    if (!Number.isFinite(geo_lat) || !Number.isFinite(geo_lng)) return null
    if (geo_lat < -90 || geo_lat > 90) return null
    if (geo_lng < -180 || geo_lng > 180) return null
    return { geo_lat, geo_lng }
  }

  const handleExtractFromUrl = async () => {
    setLocationError(null)
    setCurrentLocationError(null)
    setError(null)
    setSavedMessage(null)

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

    setCoordInput(`${result.data.geo_lat},${result.data.geo_lng}`)
    setMapsUrl(result.data.resolved_url)
  }

  const handleUseCurrentLocation = () => {
    setCurrentLocationError(null)
    setLocationError(null)

    if (!('geolocation' in navigator)) {
      setCurrentLocationError('Geolocation is not available in this browser.')
      return
    }

    setResolvingCurrentLocation(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude.toFixed(6)
        const lng = position.coords.longitude.toFixed(6)
        setCoordInput(`${lat},${lng}`)
        setSavedMessage(null)
        setResolvingCurrentLocation(false)
      },
      () => {
        setResolvingCurrentLocation(false)
        setCurrentLocationError('Unable to get current location. You can still enter coordinates manually.')
      },
      { timeout: 10000, maximumAge: 60000, enableHighAccuracy: true }
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!name.trim()) {
      setError('Store name is required.')
      return
    }

    let geo_lat: number | null = null
    let geo_lng: number | null = null

    if (coordInput.trim()) {
      const parsed = parseCoordinates(coordInput)
      if (!parsed) {
        setLocationError('Invalid coordinates. Use format: lat,lng (e.g. 48.8566,2.3522)')
        return
      }
      geo_lat = parsed.geo_lat
      geo_lng = parsed.geo_lng
    }

    setSaving(true)
    setError(null)
    setLocationError(null)
    setSavedMessage(null)

    const result = await onSubmit({
      name: name.trim(),
      geo_lat,
      geo_lng,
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
        <label className="block text-sm font-medium text-gray-700 mb-1">Store name *</label>
        <input
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            setSavedMessage(null)
          }}
          placeholder="e.g. O'Brien's"
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <label className="block text-sm font-medium text-gray-700">Coordinates <span className="font-normal">(optional)</span></label>
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={resolvingCurrentLocation}
            className="shrink-0 text-xs text-indigo-600 hover:text-indigo-700 disabled:opacity-50"
          >
            {resolvingCurrentLocation ? 'Detecting…' : 'Use current location'}
          </button>
        </div>
        <div className="relative">
          <input
            type="text"
            value={coordInput}
            onChange={(e) => {
              setCoordInput(e.target.value)
              setLocationError(null)
              setCurrentLocationError(null)
              setSavedMessage(null)
            }}
            placeholder="e.g. 48.8566,2.3522"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 pr-20 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            autoComplete="off"
          />
          {(() => {
            const parsed = parseCoordinates(coordInput)
            return parsed ? (
              <Link
                href={`https://www.google.com/maps?q=${parsed.geo_lat},${parsed.geo_lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-indigo-600 hover:underline"
              >
                Map
              </Link>
            ) : null
          })()}
        </div>
        {currentLocationError ? (
          <p className="text-xs text-amber-700 mt-1">{currentLocationError}</p>
        ) : null}
      </div>

      <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
        <label className="block text-xs font-medium text-gray-500 mb-2">Extract coordinates from Google Maps</label>
        <div className="flex gap-2">
          <input
            type="text"
            value={mapsUrl}
            onChange={(e) => {
              setMapsUrl(e.target.value)
              setSavedMessage(null)
            }}
            placeholder="Paste maps link"
            className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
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

      {savedMessage ? <SuccessAlert message={savedMessage} /> : null}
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
