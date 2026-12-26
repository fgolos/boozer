'use client'

import { useEffect, useId, useState } from 'react'
import InlineField, { inlineFieldTrailingClass } from '@/components/InlineField'
import { parseGoogleMapsUrl } from '@/lib/actions/stores'
import { Button } from '@/components/ui/Button'
import { Field, Input, Label } from '@/components/ui/Field'
import { InlineError } from '@/components/ui/States'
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
  actionError?: string | null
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
  actionError,
  sticky,
}: Props) {
  const id = useId()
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
      className="ui-form"
    >
      <Field id={`${id}-name`} label="Store name *">
        <Input
          id={`${id}-name`}
          type="text"
          required
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            setDirty(true)
          }}
          placeholder="e.g. O'Brien's"
        />
      </Field>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <Label htmlFor={`${id}-coords`}>Coordinates <span className="font-normal">(optional)</span></Label>
          <Button
            variant="ghost"
            onClick={handleUseCurrentLocation}
            disabled={resolvingCurrentLocation}
          >
            {resolvingCurrentLocation ? 'Detecting…' : 'Use current location'}
          </Button>
        </div>
        <InlineField
          id={`${id}-coords`}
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
              <a href={`https://www.google.com/maps?q=${parsed.geo_lat},${parsed.geo_lng}`}
                target="_blank" rel="noopener noreferrer"
                className={`ui-focus ${inlineFieldTrailingClass} text-brand-strong underline`}>Map</a>
            ) : null
          })()}
        />
        {currentLocationError && <InlineError message={currentLocationError} className="mt-2" />}
      </div>

      <div className="space-y-2 rounded-xl border border-line bg-canvas p-3">
        <Label htmlFor={`${id}-maps`}>Extract coordinates from Google Maps</Label>
        <div className="flex gap-2">
          <Input
            id={`${id}-maps`}
            type="text"
            value={mapsUrl}
            onChange={(e) => {
              setMapsUrl(e.target.value)
            }}
            placeholder="Paste maps link"
            className="flex-1"
          />
          <Button
            variant="secondary"
            onClick={handleExtractFromUrl}
            disabled={extracting || !mapsUrl.trim()}
          >
            {extracting ? 'Extracting…' : 'Extract'}
          </Button>
        </div>
      </div>

      {locationError && <InlineError message={locationError} />}
      {error && <InlineError message={error} />}

      <FormActions
        submitLabel={submitLabel}
        submittingLabel={submittingLabel}
        saving={saving}
        cancelHref={cancelHref}
        secondaryAction={secondaryAction}
        actionError={actionError}
        sticky={sticky}
      />
    </form>
  )
}
