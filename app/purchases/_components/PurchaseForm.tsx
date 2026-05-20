'use client'

import { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { createPurchase, updatePurchase, deletePurchase, getPurchaseQuantityHistory } from '@/lib/actions/purchases'
import { getItemVolumeHistory } from '@/lib/actions/items'
import { deleteWishlistEntry } from '@/lib/actions/wishlist'
import ErrorAlert from '@/components/ErrorAlert'
import StoreTypeaheadInput from '@/components/StoreTypeaheadInput'
import ItemTypeaheadInput from '@/components/ItemTypeaheadInput'
import CategoryTypeaheadInput from '@/components/CategoryTypeaheadInput'
import type { Store, Item, Purchase } from '@/lib/types'
import { useGeo } from '@/lib/context/GeoContext'
import { GEO_THRESHOLD_METRES, haversineDistance } from '@/lib/geo'
import { ROUTES, route } from '@/lib/routes'
import { parseLocalizedDecimal } from '@/lib/number-input'

type BaseProps = {
  lastStoreId?: string | null
  returnTo?: string | null
}

type CreateProps = BaseProps & {
  mode: 'create'
}

type EditProps = BaseProps & {
  mode: 'edit'
  purchase: Purchase
}

type Props = CreateProps | EditProps

export default function PurchaseForm(props: Props) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const supabase = createClient()
  const { nearbyStore, setNearbyStore } = useGeo()

  const isEdit = props.mode === 'edit'
  const purchase = isEdit ? props.purchase : null
  const lastStoreId = props.lastStoreId ?? null
  const returnTo = props.returnTo ?? null

  const preStoreId = !isEdit ? searchParams.get('store_id') : null
  const preItemId = !isEdit ? searchParams.get('item_id') : null
  const preName = !isEdit ? (searchParams.get('name') ?? '') : ''
  const fromWishlist = !isEdit ? searchParams.get('from_wishlist') : null

  const [store, setStore] = useState<Store | null>(purchase?.store ?? null)
  const [useNearbyStorePrefill, setUseNearbyStorePrefill] = useState(true)
  const [pendingStoreName, setPendingStoreName] = useState<string | null>(null)
  const [newStoreCoords, setNewStoreCoords] = useState('')
  const [storeResolvingLocation, setStoreResolvingLocation] = useState(false)
  const [storeLocationError, setStoreLocationError] = useState<string | null>(null)
  const [itemName, setItemName] = useState(purchase?.item?.name ?? purchase?.legacy_name ?? preName)
  const [selectedItem, setSelectedItem] = useState<Item | null>(purchase?.item ?? null)
  const [newItemCategory, setNewItemCategory] = useState(purchase?.item?.category ?? '')
  const [price, setPrice] = useState(purchase ? String(purchase.unit_price_eur) : '')
  const [volume, setVolume] = useState(String(purchase?.unit_volume_ml ?? ''))
  const [volumeOptions, setVolumeOptions] = useState<number[]>([])
  const [volumeOptionsLoading, setVolumeOptionsLoading] = useState(false)
  const [showVolumeSuggestions, setShowVolumeSuggestions] = useState(false)
  const [activeVolumeIndex, setActiveVolumeIndex] = useState(-1)
  const [quantity, setQuantity] = useState(purchase ? String(purchase.quantity) : '1')
  const [quantityOptions, setQuantityOptions] = useState<number[]>([])
  const [quantityOptionsLoading, setQuantityOptionsLoading] = useState(false)
  const [showQuantitySuggestions, setShowQuantitySuggestions] = useState(false)
  const [activeQuantityIndex, setActiveQuantityIndex] = useState(-1)
  const [date, setDate] = useState(purchase?.purchased_at ?? new Date().toISOString().slice(0, 10))
  const [notes, setNotes] = useState(purchase?.notes ?? '')
  const [productUrl, setProductUrl] = useState(purchase?.product_url ?? '')
  const [legacyName, setLegacyName] = useState(purchase?.legacy_name ?? '')
  const [fxCurrency, setFxCurrency] = useState(purchase?.fx_currency ?? '')
  const [fxPrice, setFxPrice] = useState(purchase?.fx_unit_price != null ? String(purchase.fx_unit_price) : '')

  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [removeFromWishlist, setRemoveFromWishlist] = useState(true)

  const effectiveNearbyStore =
    !isEdit && useNearbyStorePrefill && !preStoreId && !store && !pendingStoreName?.trim()
      ? nearbyStore
      : null

  const selectedStore = store ?? effectiveNearbyStore

  useEffect(() => {
    if (isEdit || !preStoreId) return
    supabase
      .from('stores')
      .select('*')
      .eq('id', preStoreId)
      .single()
      .then(({ data }) => {
        if (data) setStore(data)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, preStoreId])

  useEffect(() => {
    if (isEdit || !preItemId) return
    supabase
      .from('items')
      .select('*')
      .eq('id', preItemId)
      .single()
      .then(({ data }) => {
        if (data) {
          setSelectedItem(data)
          setItemName(data.name)
        }
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, preItemId])

  useEffect(() => {
    if (isEdit) return
    if (preStoreId) return
    if (!useNearbyStorePrefill) return
    if (nearbyStore) return
    if (store) return
    if (pendingStoreName?.trim()) return
    if (!('geolocation' in navigator)) return

    let cancelled = false

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { data } = await supabase
          .from('stores')
          .select('*')
          .not('geo_lat', 'is', null)
          .not('geo_lng', 'is', null)

        if (cancelled || !data?.length) return

        const nearest = data
          .map((candidate) => ({
            store: candidate,
            distanceMetres: haversineDistance(
              { lat: position.coords.latitude, lng: position.coords.longitude },
              { lat: candidate.geo_lat as number, lng: candidate.geo_lng as number }
            ),
          }))
          .filter(({ distanceMetres }) => distanceMetres <= GEO_THRESHOLD_METRES)
          .sort((a, b) => a.distanceMetres - b.distanceMetres)[0]

        if (!nearest) return
        setNearbyStore(nearest.store)
      },
      () => {},
      { timeout: 5000, maximumAge: 60000 }
    )

    return () => {
      cancelled = true
    }
  }, [isEdit, nearbyStore, pendingStoreName, preStoreId, setNearbyStore, store, supabase, useNearbyStorePrefill])

  const parseCoords = (value: string): { geo_lat: number; geo_lng: number } | null => {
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

  const handleStoreUseCurrentLocation = () => {
    setStoreLocationError(null)
    if (!('geolocation' in navigator)) {
      setStoreLocationError('Geolocation is not available in this browser.')
      return
    }
    setStoreResolvingLocation(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setNewStoreCoords(`${position.coords.latitude.toFixed(6)},${position.coords.longitude.toFixed(6)}`)
        setStoreResolvingLocation(false)
      },
      () => {
        setStoreResolvingLocation(false)
        setStoreLocationError('Unable to get current location. You can still enter coordinates manually.')
      },
      { timeout: 10000, maximumAge: 60000, enableHighAccuracy: true }
    )
  }

  const handleItemSelect = (item: Item) => {
    setSelectedItem(item)
    setItemName(item.name)
    setNewItemCategory(item.category)
  }

  const handleItemNameChange = (value: string) => {
    setItemName(value)
    if (selectedItem && value.trim().toLowerCase() !== selectedItem.name.toLowerCase()) {
      setSelectedItem(null)
      setNewItemCategory('')
      setVolumeOptions([])
      if (!isEdit) {
        setVolume('')
      }
      setShowVolumeSuggestions(false)
    }
  }

  useEffect(() => {
    let cancelled = false

    const loadVolumeHistory = async () => {
      if (!selectedItem?.id) {
        setVolumeOptions([])
        setShowVolumeSuggestions(false)
        return
      }

      setVolumeOptionsLoading(true)
      const result = await getItemVolumeHistory(selectedItem.id)
      if (cancelled) return

      setVolumeOptionsLoading(false)
      if (!result.success) {
        setVolumeOptions([])
        setShowVolumeSuggestions(false)
        return
      }

      if (!isEdit) {
        const { recommendedVolume, previousVolumes } = result.data
        if (recommendedVolume != null) {
          setVolume(String(recommendedVolume))
          setVolumeOptions([recommendedVolume])
          setShowVolumeSuggestions(false)
          return
        }

        if (previousVolumes.length > 1) {
          setVolume('')
          setVolumeOptions(previousVolumes)
          return
        }

        setVolume('')
        setVolumeOptions([])
        setShowVolumeSuggestions(false)
        return
      }

      setVolumeOptions(result.data.previousVolumes)
    }

    void loadVolumeHistory()

    return () => {
      cancelled = true
    }
  }, [isEdit, selectedItem?.id])

  const itemStatusText = itemName.trim()
    ? (selectedItem ? (selectedItem.category || 'Existing') : 'New')
    : null
  const itemStatusTone = selectedItem ? 'muted' as const : 'new' as const
  const filteredVolumeOptions = volumeOptions.filter((option) =>
    String(option).includes(volume.trim())
  )
  const filteredQuantityOptions = quantityOptions.filter((option) =>
    String(option).includes(quantity.trim())
  )

  useEffect(() => {
    let cancelled = false

    const loadQuantityHistory = async () => {
      setQuantityOptionsLoading(true)
      const result = await getPurchaseQuantityHistory()
      if (cancelled) return

      setQuantityOptionsLoading(false)
      if (!result.success) {
        setQuantityOptions([])
        setShowQuantitySuggestions(false)
        return
      }

      setQuantityOptions(result.data)
    }

    void loadQuantityHistory()

    return () => {
      cancelled = true
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const locale = typeof navigator !== 'undefined' ? navigator.language : undefined
    const parsedPrice = parseLocalizedDecimal(price, locale)
    const parsedFxPrice = fxPrice.trim() ? parseLocalizedDecimal(fxPrice, locale) : null

    if (!selectedStore && !pendingStoreName?.trim()) { setError('Store is required.'); return }
    if (!itemName.trim()) { setError('Item is required.'); return }
    if (!quantity.trim()) { setError('Quantity is required.'); return }
    if (!/^\d+$/.test(quantity.trim()) || parseInt(quantity.trim(), 10) <= 0) { setError('Quantity must be a positive whole number.'); return }
    if (!date.trim()) { setError('Date is required.'); return }
    if (!price.trim()) { setError('Price is required.'); return }
    if (!parsedPrice || parsedPrice.value <= 0) { setError('Price must be a valid number greater than 0.'); return }
    if (volume.trim() && (!/^\d+$/.test(volume.trim()) || parseInt(volume.trim(), 10) <= 0)) { setError('Volume must be a positive whole number.'); return }
    if (fxPrice.trim() && (!parsedFxPrice || parsedFxPrice.value < 0)) { setError('FX Price must be a valid non-negative decimal number.'); return }
    if (!selectedItem && !newItemCategory.trim()) {
      setError('Category is required for new items.')
      return
    }

    let newStoreGeo: { geo_lat: number; geo_lng: number } | null = null
    if (!selectedStore && newStoreCoords.trim()) {
      newStoreGeo = parseCoords(newStoreCoords)
      if (!newStoreGeo) { setError('Invalid store coordinates. Use format: lat,lng (e.g. 48.8566,2.3522)'); return }
    }

    const parsedQuantity = parseInt(quantity.trim(), 10)

    setSaving(true)
    setError(null)

    if (!isEdit) {
      const result = await createPurchase({
        ...(selectedStore ? { store_id: selectedStore.id } : {
          new_store_name: pendingStoreName!.trim(),
          new_store_geo_lat: newStoreGeo?.geo_lat ?? null,
          new_store_geo_lng: newStoreGeo?.geo_lng ?? null,
        }),
        purchased_at: date,
        quantity: parsedQuantity,
        unit_volume_ml: volume ? parseInt(volume, 10) : null,
        unit_price_eur: parsedPrice.value,
        fx_currency: fxCurrency || null,
        fx_unit_price: parsedFxPrice ? parsedFxPrice.value : null,
        product_url: productUrl || null,
        notes: notes || null,
        item_id: selectedItem?.id,
        ...(!selectedItem
          ? {
              new_item_name: itemName.trim(),
              new_item_category: newItemCategory.trim(),
            }
          : {}),
      })

      setSaving(false)

      if (!result.success) {
        setError(result.error)
        return
      }

      if (fromWishlist && removeFromWishlist) {
        await deleteWishlistEntry(fromWishlist)
      }

      router.push(fromWishlist ? ROUTES.home : (returnTo ?? ROUTES.purchases))
      return
    }

    const result = await updatePurchase(purchase!.id, {
      ...(selectedStore ? { store_id: selectedStore.id } : {
        new_store_name: pendingStoreName!.trim(),
        new_store_geo_lat: newStoreGeo?.geo_lat ?? null,
        new_store_geo_lng: newStoreGeo?.geo_lng ?? null,
      }),
      legacy_name: legacyName.trim() || null,
      purchased_at: date,
      quantity: parsedQuantity,
      unit_volume_ml: volume ? parseInt(volume, 10) : null,
      unit_price_eur: parsedPrice.value,
      fx_currency: fxCurrency || null,
      fx_unit_price: parsedFxPrice ? parsedFxPrice.value : null,
      product_url: productUrl || null,
      notes: notes || null,
      item_id: selectedItem?.id,
      ...(!selectedItem
        ? {
            new_item_name: itemName.trim(),
            new_item_category: newItemCategory.trim(),
          }
        : {}),
    })

    setSaving(false)

    if (!result.success) {
      setError(result.error)
      return
    }

    router.push(returnTo ?? ROUTES.purchases)
  }

  const handleDelete = async () => {
    if (!isEdit || !purchase) return
    if (!confirm('Delete this purchase?')) return
    setDeleting(true)
    await deletePurchase(purchase.id)
    router.push(returnTo ?? ROUTES.purchases)
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="max-w-lg mx-auto px-4 pt-4 pb-3 space-y-3">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Store *</label>
        <StoreTypeaheadInput
          value={selectedStore}
          prioritizedStoreId={lastStoreId}
          onChange={(s) => {
            setStore(s)
            if (!isEdit) {
              setUseNearbyStorePrefill(false)
            }
            if (s) setPendingStoreName(null)
          }}
          onNewName={(name) => {
            setPendingStoreName(name)
            if (!isEdit && name) setUseNearbyStorePrefill(false)
            if (!name) setNewStoreCoords('')
          }}
        />
      </div>

      {!selectedStore && pendingStoreName ? (
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label className="block text-sm font-medium text-gray-700">Coordinates <span className="font-normal">(optional)</span></label>
            <button
              type="button"
              onClick={handleStoreUseCurrentLocation}
              disabled={storeResolvingLocation}
              className="shrink-0 text-xs text-indigo-600 hover:underline disabled:opacity-50"
            >
              {storeResolvingLocation ? 'Locating…' : 'Use current location'}
            </button>
          </div>
          <div className="relative">
            <input
              type="text"
              value={newStoreCoords}
              onChange={(e) => {
                setNewStoreCoords(e.target.value)
                setStoreLocationError(null)
              }}
              placeholder="e.g. 48.8566,2.3522"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 pr-20 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {(() => {
              const parsed = parseCoords(newStoreCoords)
              return parsed ? (
                <a
                  href={`https://www.google.com/maps?q=${parsed.geo_lat},${parsed.geo_lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-indigo-600 underline"
                >
                  Map
                </a>
              ) : null
            })()}
          </div>
          {storeLocationError ? (
            <p className="mt-1 text-xs text-red-600">{storeLocationError}</p>
          ) : null}
        </div>
      ) : null}

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Item *</label>
        <ItemTypeaheadInput
          value={itemName}
          onChange={handleItemNameChange}
          onItemSelect={handleItemSelect}
          placeholder="Search or create item…"
          statusText={itemStatusText}
          statusTone={itemStatusTone}
          statusLink={selectedItem ? route.itemDetail(selectedItem.id) : null}
        />
      </div>

      {!selectedItem && itemName.trim() ? (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Category *</label>
          <CategoryTypeaheadInput
            value={newItemCategory}
            onChange={setNewItemCategory}
            placeholder="e.g. Whiskey, Wine, Beer"
          />
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Price (€) *</label>
          <input
            type="text"
            inputMode="decimal"
            value={price}
            onChange={(e) => {
              setPrice(e.target.value)
            }}
            placeholder="0.00"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Volume (mL) <span className="font-normal">(optional)</span></label>
          <div className="relative">
            <input
              type="text"
              inputMode="numeric"
              value={volume}
              onFocus={() => {
                if (selectedItem && volumeOptions.length > 0) {
                  setShowVolumeSuggestions(true)
                }
              }}
              onBlur={() => {
                setTimeout(() => {
                  setShowVolumeSuggestions(false)
                  setActiveVolumeIndex(-1)
                }, 120)
              }}
              onChange={(e) => {
                setVolume(e.target.value)
                setActiveVolumeIndex(-1)
                if (selectedItem && volumeOptions.length > 0) {
                  setShowVolumeSuggestions(true)
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  if (!showVolumeSuggestions && selectedItem && volumeOptions.length > 0) {
                    setShowVolumeSuggestions(true)
                    setActiveVolumeIndex(0)
                  } else if (showVolumeSuggestions) {
                    setActiveVolumeIndex((i) => Math.min(i + 1, filteredVolumeOptions.length - 1))
                  }
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  if (showVolumeSuggestions) {
                    setActiveVolumeIndex((i) => Math.max(i - 1, 0))
                  }
                } else if (e.key === 'Enter' && showVolumeSuggestions && activeVolumeIndex >= 0) {
                  e.preventDefault()
                  setVolume(String(filteredVolumeOptions[activeVolumeIndex]))
                  setShowVolumeSuggestions(false)
                  setActiveVolumeIndex(-1)
                } else if (e.key === 'Escape') {
                  setShowVolumeSuggestions(false)
                  setActiveVolumeIndex(-1)
                } else if (e.key === 'Tab' && showVolumeSuggestions && activeVolumeIndex >= 0) {
                  setVolume(String(filteredVolumeOptions[activeVolumeIndex]))
                  setShowVolumeSuggestions(false)
                  setActiveVolumeIndex(-1)
                }
              }}
              placeholder="750"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 pr-8 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {volumeOptionsLoading && selectedItem ? (
              <div className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
            ) : null}
            {selectedItem && volumeOptions.length > 0 && showVolumeSuggestions ? (
              <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg">
                <ul className="max-h-44 overflow-y-auto py-1">
                  {filteredVolumeOptions.length > 0 ? (
                    filteredVolumeOptions.map((option, idx) => (
                      <li key={option}>
                        <button
                          type="button"
                          tabIndex={-1}
                          onMouseDown={(e) => {
                            e.preventDefault()
                            setVolume(String(option))
                            setShowVolumeSuggestions(false)
                            setActiveVolumeIndex(-1)
                          }}
                          className={`w-full px-3 py-2 text-left text-sm ${idx === activeVolumeIndex ? 'bg-indigo-50 text-indigo-700' : 'text-gray-700 hover:bg-gray-50'}`}
                        >
                          {option} mL
                        </button>
                      </li>
                    ))
                  ) : (
                    <li className="px-3 py-2 text-sm text-gray-500">No matching previous volumes</li>
                  )}
                </ul>
              </div>
            ) : null}
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Quantity *</label>
          <div className="relative">
            <input
              type="text"
              inputMode="numeric"
              value={quantity}
              onFocus={() => {
                if (quantityOptions.length > 0) {
                  setShowQuantitySuggestions(true)
                }
              }}
              onBlur={() => {
                setTimeout(() => {
                  setShowQuantitySuggestions(false)
                  setActiveQuantityIndex(-1)
                }, 120)
              }}
              onChange={(e) => {
                setQuantity(e.target.value)
                setActiveQuantityIndex(-1)
                if (quantityOptions.length > 0) {
                  setShowQuantitySuggestions(true)
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  if (!showQuantitySuggestions && quantityOptions.length > 0) {
                    setShowQuantitySuggestions(true)
                    setActiveQuantityIndex(0)
                  } else if (showQuantitySuggestions) {
                    setActiveQuantityIndex((i) => Math.min(i + 1, filteredQuantityOptions.length - 1))
                  }
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  if (showQuantitySuggestions) {
                    setActiveQuantityIndex((i) => Math.max(i - 1, 0))
                  }
                } else if (e.key === 'Enter' && showQuantitySuggestions && activeQuantityIndex >= 0) {
                  e.preventDefault()
                  setQuantity(String(filteredQuantityOptions[activeQuantityIndex]))
                  setShowQuantitySuggestions(false)
                  setActiveQuantityIndex(-1)
                } else if (e.key === 'Escape') {
                  setShowQuantitySuggestions(false)
                  setActiveQuantityIndex(-1)
                } else if (e.key === 'Tab' && showQuantitySuggestions && activeQuantityIndex >= 0) {
                  setQuantity(String(filteredQuantityOptions[activeQuantityIndex]))
                  setShowQuantitySuggestions(false)
                  setActiveQuantityIndex(-1)
                }
              }}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 pr-8 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {quantityOptionsLoading ? (
              <div className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
            ) : null}
            {quantityOptions.length > 0 && showQuantitySuggestions ? (
              <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg">
                <ul className="max-h-44 overflow-y-auto py-1">
                  {filteredQuantityOptions.length > 0 ? (
                    filteredQuantityOptions.map((option, idx) => (
                      <li key={option}>
                        <button
                          type="button"
                          tabIndex={-1}
                          onMouseDown={(e) => {
                            e.preventDefault()
                            setQuantity(String(option))
                            setShowQuantitySuggestions(false)
                            setActiveQuantityIndex(-1)
                          }}
                          className={`w-full px-3 py-2 text-left text-sm ${idx === activeQuantityIndex ? 'bg-indigo-50 text-indigo-700' : 'text-gray-700 hover:bg-gray-50'}`}
                        >
                          {option}
                        </button>
                      </li>
                    ))
                  ) : (
                    <li className="px-3 py-2 text-sm text-gray-500">No matching previous quantities</li>
                  )}
                </ul>
              </div>
            ) : null}
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Date *</label>
          <input
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value)
            }}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">FX Currency <span className="font-normal">(optional)</span></label>
          <input
            type="text"
            value={fxCurrency}
            onChange={(e) => {
              setFxCurrency(e.target.value.toUpperCase())
            }}
            placeholder="e.g. USD"
            maxLength={10}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">FX Price <span className="font-normal">(optional)</span></label>
          <input
            type="text"
            inputMode="decimal"
            value={fxPrice}
            onChange={(e) => {
              setFxPrice(e.target.value)
            }}
            placeholder="0.00"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Product URL <span className="font-normal">(optional)</span></label>
        <input
          type="url"
          value={productUrl}
          onChange={(e) => {
            setProductUrl(e.target.value)
          }}
          placeholder="https://example.com"
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Notes <span className="font-normal">(optional)</span></label>
        <textarea
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value)
          }}
          rows={2}
          placeholder="Add notes"
          className="block w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
        />
      </div>

      {isEdit ? (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Legacy name <span className="font-normal text-gray-500">(optional)</span></label>
          <input
            type="text"
            value={legacyName}
            onChange={(e) => {
              setLegacyName(e.target.value)
            }}
            placeholder="Legacy display name"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      ) : null}

      {error && (
        <ErrorAlert message={error} />
      )}

      {!isEdit && fromWishlist ? (
        <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
          <input
            type="checkbox"
            checked={removeFromWishlist}
            onChange={(e) => setRemoveFromWishlist(e.target.checked)}
            className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
          />
          Remove from wishlist
        </label>
      ) : null}

      {isEdit ? (
        <div className="flex gap-3">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-semibold text-sm disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save changes'}
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting}
            className="px-5 py-3 border border-red-300 text-red-600 rounded-xl text-sm font-semibold disabled:opacity-50"
          >
            {deleting ? '…' : 'Delete'}
          </button>
        </div>
      ) : (
        <button
          type="submit"
          disabled={saving}
          className="w-full py-3 bg-indigo-600 text-white rounded-xl font-semibold text-sm disabled:opacity-50 hover:bg-indigo-700 active:bg-indigo-800 transition-colors"
        >
          {saving ? 'Saving…' : 'Save purchase'}
        </button>
      )}
    </form>
  )
}
