'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { parseGoogleMapsUrl, updateStore, deleteStore } from '@/lib/actions/stores'
import ErrorAlert from '@/components/ErrorAlert'
import InlineEditor from '@/components/InlineEditor'
import type { Store } from '@/lib/types'

type Props = {
  store: Store
}

export default function StoreDetailHeader({ store: initialStore }: Props) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const autoEditLocation = searchParams.get('edit') === 'location'
  const [store, setStore] = useState(initialStore)
  const [editingLocation, setEditingLocation] = useState(() => autoEditLocation)
  const [deleting, setDeleting] = useState(false)
  const [latValue, setLatValue] = useState(store.geo_lat != null ? String(store.geo_lat) : '')
  const [lngValue, setLngValue] = useState(store.geo_lng != null ? String(store.geo_lng) : '')
  const [mapsUrl, setMapsUrl] = useState('')
  const [locationError, setLocationError] = useState<string | null>(null)
  const [savingLocation, setSavingLocation] = useState(false)
  const [extracting, setExtracting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    setLatValue(store.geo_lat != null ? String(store.geo_lat) : '')
    setLngValue(store.geo_lng != null ? String(store.geo_lng) : '')
  }, [store.geo_lat, store.geo_lng])

  useEffect(() => {
    if (!autoEditLocation) return
    router.replace(`/stores/${store.id}`, { scroll: false })
  }, [autoEditLocation, router, store.id])

  const resetLocationEditor = () => {
    setLatValue(store.geo_lat != null ? String(store.geo_lat) : '')
    setLngValue(store.geo_lng != null ? String(store.geo_lng) : '')
    setMapsUrl('')
    setLocationError(null)
    setEditingLocation(false)
  }

  const parseCoordinateInput = (value: string, kind: 'latitude' | 'longitude') => {
    if (!value.trim()) return null
    const parsed = Number(value)
    if (!Number.isFinite(parsed)) return { error: `${kind} must be a valid number` }
    if (kind === 'latitude' && (parsed < -90 || parsed > 90)) {
      return { error: 'latitude must be between -90 and 90' }
    }
    if (kind === 'longitude' && (parsed < -180 || parsed > 180)) {
      return { error: 'longitude must be between -180 and 180' }
    }
    return parsed
  }

  const handleExtractFromUrl = async () => {
    setLocationError(null)
    if (!mapsUrl.trim()) {
      setLocationError('Paste a Google Maps URL first')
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

  const handleSaveLocation = async () => {
    setLocationError(null)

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

    const hasOnlyOneCoordinate = (latParsed === null) !== (lngParsed === null)
    if (hasOnlyOneCoordinate) {
      setLocationError('Provide both latitude and longitude, or leave both empty')
      return
    }

    setSavingLocation(true)
    const result = await updateStore(store.id, {
      geo_lat: latParsed,
      geo_lng: lngParsed,
    })
    setSavingLocation(false)

    if (!result.success) {
      setLocationError(result.error)
      return
    }

    setStore(result.data)
    setMapsUrl('')
    setEditingLocation(false)
  }

  const handleDelete = async () => {
    if (!window.confirm(`Delete store "${store.name}"? This cannot be undone.`)) return
    setDeleteError(null)
    setDeleting(true)
    const result = await deleteStore(store.id)
    setDeleting(false)
    if (result.success) {
      router.push('/stores')
      return
    }
    setDeleteError(result.error)
  }

  const hasCoordinates = store.geo_lat != null && store.geo_lng != null
  const mapsLink = hasCoordinates
    ? `https://www.google.com/maps/search/?api=1&query=${store.geo_lat},${store.geo_lng}`
    : null

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
      <InlineEditor
        label="Store name"
        initialValue={store.name}
        onSave={async (name) => {
          const result = await updateStore(store.id, { name })
          if (result.success) setStore(result.data)
        }}
      />
      <div className="mt-4 rounded-lg border border-gray-200 p-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-gray-400">Store location</p>
            {hasCoordinates ? (
              <a
                href={mapsLink!}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-sm text-indigo-600 hover:text-indigo-700 hover:underline"
              >
                <span>📍</span>
                <span>{store.geo_lat}, {store.geo_lng}</span>
              </a>
            ) : (
              <p className="text-sm text-gray-500">Not set</p>
            )}
          </div>
          {!editingLocation ? (
            <button
              type="button"
              onClick={() => {
                setEditingLocation(true)
                setLocationError(null)
              }}
              className="text-xs text-indigo-500 shrink-0 mt-0.5"
            >
              Edit
            </button>
          ) : null}
        </div>

        {editingLocation ? (
          <div className="mt-3 space-y-2">
            <div>
              <label className="text-xs text-gray-400">Google Maps URL</label>
              <div className="mt-1 flex gap-2">
                <input
                  type="text"
                  value={mapsUrl}
                  onChange={(e) => setMapsUrl(e.target.value)}
                  placeholder="Paste maps link and click Extract"
                  className="flex-1 border border-indigo-400 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={handleExtractFromUrl}
                  disabled={extracting}
                  className="text-xs px-3 py-1 bg-indigo-100 text-indigo-700 rounded-lg disabled:opacity-50"
                >
                  {extracting ? 'Extracting…' : 'Extract'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-gray-400">Latitude</label>
                <input
                  type="text"
                  value={latValue}
                  onChange={(e) => setLatValue(e.target.value)}
                  placeholder="e.g. 53.3498"
                  className="mt-1 w-full border border-indigo-400 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="text-xs text-gray-400">Longitude</label>
                <input
                  type="text"
                  value={lngValue}
                  onChange={(e) => setLngValue(e.target.value)}
                  placeholder="e.g. -6.2603"
                  className="mt-1 w-full border border-indigo-400 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            {locationError ? (
              <ErrorAlert message={locationError} compact={true} />
            ) : null}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={handleSaveLocation}
                disabled={savingLocation}
                className="text-xs px-3 py-1 bg-indigo-600 text-white rounded-lg disabled:opacity-50"
              >
                {savingLocation ? 'Saving…' : 'Save location'}
              </button>
              <button
                type="button"
                onClick={resetLocationEditor}
                className="text-xs px-3 py-1 border border-gray-200 rounded-lg text-gray-500"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="mt-4 pt-4 border-t border-gray-200">
        <button
          type="button"
          onClick={handleDelete}
          disabled={deleting}
          className="w-full px-4 py-2 bg-red-50 text-red-600 rounded-lg text-sm font-medium hover:bg-red-100 disabled:opacity-50 transition-colors"
        >
          {deleting ? 'Deleting…' : 'Delete store'}
        </button>
        {deleteError ? (
          <ErrorAlert message={deleteError} compact={true} className="mt-2" />
        ) : null}
      </div>
    </div>
  )
}
