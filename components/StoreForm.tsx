'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import InlineField, { inlineFieldTrailingClass } from '@/components/InlineField'
import { parseGoogleMapsUrl } from '@/lib/actions/stores'
import ErrorAlert from '@/components/ErrorAlert'
import FormActions, { type SecondaryAction } from '@/components/FormActions'
import type { ActionResult, Store } from '@/lib/types'
import { ROUTES } from '@/lib/routes'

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
    updated_at?: string
  }
  submitLabel: string
  submittingLabel: string
  onSubmit: (values: StoreFormValues, expectedUpdatedAt?: string) => Promise<ActionResult<Store>>
  onSuccess?: (store: Store) => void
  cancelHref?: string
  secondaryAction?: SecondaryAction
  sticky?: boolean
}

export default function StoreForm({
  initialValues,
  submitLabel,
  submittingLabel,
  onSubmit,
  onSuccess,
  cancelHref = ROUTES.stores,
  secondaryAction,
  sticky,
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
  const [dirty, setDirty] = useState(false)
  const [baseVersion, setBaseVersion] = useState(initialValues?.updated_at)

  useEffect(() => {
    if (dirty || saving) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(initialValues?.name ?? '')
    setCoordInput(
      initialValues?.geo_lat != null && initialValues?.geo_lng != null
        ? `${initialValues.geo_lat},${initialValues.geo_lng}`
        : ''
    )
    setBaseVersion(initialValues?.updated_at)
  }, [initialValues, dirty, saving])

  const parseCoordinates = (value: string): { geo_lat: number; geo_lng: number } | null => {
    const trimmed = value.trim()
    if (!trimmed) return null
    const parts = trimmed.split(',').map((x) => x.trim())
    if (parts.length !== 2 || parts.some((part) => part === '')) return null
    const [latRaw, lngRaw] = parts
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
    setDirty(true)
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
        setDirty(true)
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

    const values = {
      name: name.trim(),
      geo_lat,
      geo_lng,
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
        <label className="block text-sm font-medium text-gray-700 mb-1">Store name *</label>
        <input
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            setDirty(true)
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
        <InlineField
          type="text"
          value={coordInput}
          onChange={(e) => {
            setCoordInput(e.target.value)
            setDirty(true)
            setLocationError(null)
            setCurrentLocationError(null)
          }}
          placeholder="e.g. 48.8566,2.3522"
          autoComplete="off"
          trailing={(() => {
            const parsed = parseCoordinates(coordInput)
            return parsed ? (
              <Link href={`https://www.google.com/maps?q=${parsed.geo_lat},${parsed.geo_lng}`}
                target="_blank" rel="noopener noreferrer"
                className={`${inlineFieldTrailingClass} text-indigo-600 hover:underline`}>Map</Link>
            ) : null
          })()}
        />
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

      {locationError ? <ErrorAlert message={locationError} compact={true} /> : null}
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
