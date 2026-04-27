'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { updatePurchase, deletePurchase } from '@/lib/actions/purchases'
import ErrorAlert from '@/components/ErrorAlert'
import SuccessAlert from '@/components/SuccessAlert'
import ItemTypeaheadInput from '@/components/ItemTypeaheadInput'
import CategoryTypeaheadInput from '@/components/CategoryTypeaheadInput'
import StoreTypeaheadInput from '@/components/StoreTypeaheadInput'
import type { Item, Purchase, Store } from '@/lib/types'
import { ROUTES, route } from '@/lib/routes'

type Props = {
  purchase: Purchase
  lastStoreId?: string | null
}

export default function EditPurchaseForm({ purchase, lastStoreId = null }: Props) {
  const router = useRouter()
  const [store, setStore] = useState<Store | null>(purchase.store ?? null)
  const [pendingStoreName, setPendingStoreName] = useState<string | null>(null)
  const [newStoreCoords, setNewStoreCoords] = useState('')
  const [storeResolvingLocation, setStoreResolvingLocation] = useState(false)
  const [storeLocationError, setStoreLocationError] = useState<string | null>(null)
  const [itemName, setItemName] = useState(purchase.item?.name ?? purchase.legacy_name ?? '')
  const [selectedItem, setSelectedItem] = useState<Item | null>(purchase.item ?? null)
  const [newItemCategory, setNewItemCategory] = useState(purchase.item?.category ?? '')
  const [price, setPrice] = useState(String(purchase.unit_price_eur))
  const [volume, setVolume] = useState(String(purchase.unit_volume_ml ?? ''))
  const [quantity, setQuantity] = useState(String(purchase.quantity))
  const [date, setDate] = useState(purchase.purchased_at)
  const [notes, setNotes] = useState(purchase.notes ?? '')
  const [productUrl, setProductUrl] = useState(purchase.product_url ?? '')
  const [legacyName, setLegacyName] = useState(purchase.legacy_name ?? '')
  const [fxCurrency, setFxCurrency] = useState(purchase.fx_currency ?? '')
  const [fxPrice, setFxPrice] = useState(purchase.fx_unit_price != null ? String(purchase.fx_unit_price) : '')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)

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
    }
  }

  const itemStatusText = itemName.trim()
    ? (selectedItem ? (selectedItem.category || 'Existing') : 'New')
    : null
  const itemStatusTone = selectedItem ? 'muted' as const : 'new' as const

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!store && !pendingStoreName?.trim()) { setError('Store is required.'); return }
    if (!itemName.trim()) { setError('Item is required.'); return }
    if (!quantity.trim()) { setError('Quantity is required.'); return }
    if (!date.trim()) { setError('Date is required.'); return }
    if (!price.trim()) { setError('Price is required.'); return }
    if (isNaN(Number(price))) { setError('Price must be a valid number.'); return }
    if (!selectedItem && !newItemCategory.trim()) {
      setError('Category is required for new items.');
      return
    }

    let newStoreGeo: { geo_lat: number; geo_lng: number } | null = null
    if (!store && newStoreCoords.trim()) {
      newStoreGeo = parseCoords(newStoreCoords)
      if (!newStoreGeo) { setError('Invalid store coordinates. Use format: lat,lng (e.g. 48.8566,2.3522)'); return }
    }

    setSaving(true)
    setError(null)
    setSavedMessage(null)
    const result = await updatePurchase(purchase.id, {
      ...(store ? { store_id: store.id } : {
        new_store_name: pendingStoreName!.trim(),
        new_store_geo_lat: newStoreGeo?.geo_lat ?? null,
        new_store_geo_lng: newStoreGeo?.geo_lng ?? null,
      }),
      legacy_name: legacyName.trim() || null,
      purchased_at: date,
      quantity: parseInt(quantity) || 1,
      unit_volume_ml: volume ? parseInt(volume) : null,
      unit_price_eur: parseFloat(price),
      fx_currency: fxCurrency || null,
      fx_unit_price: fxPrice ? parseFloat(fxPrice) : null,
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
    if (!result.success) { setError(result.error); return }
    setSavedMessage('All changes saved')
  }

  const handleDelete = async () => {
    if (!confirm('Delete this purchase?')) return
    setSavedMessage(null)
    setDeleting(true)
    await deletePurchase(purchase.id)
    router.push(ROUTES.purchases)
  }

  return (
    <form onSubmit={handleSave} noValidate className="max-w-lg mx-auto px-4 pt-4 pb-8 space-y-5">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Store *</label>
        <StoreTypeaheadInput
          value={store}
          prioritizedStoreId={lastStoreId}
          onChange={(s) => {
            setStore(s)
            if (s) setPendingStoreName(null)
          }}
          onNewName={(name) => {
            setPendingStoreName(name)
            if (!name) setNewStoreCoords('')
          }}
        />
      </div>

      {!store && pendingStoreName ? (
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
            onChange={(value) => {
              setNewItemCategory(value)
            }}
            placeholder="e.g. Whiskey, Wine, Beer"
          />
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Price (€) *</label>
          <input
            type="number"
            value={price}
            onChange={(e) => {
              setPrice(e.target.value)
            }}
            step="0.01"
            min="0"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Volume (mL) <span className="font-normal">(optional)</span></label>
          <input
            type="number"
            value={volume}
            onChange={(e) => {
              setVolume(e.target.value)
            }}
            min="0"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Quantity *</label>
          <input
            type="number"
            value={quantity}
            onChange={(e) => {
              setQuantity(e.target.value)
            }}
            min="1"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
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
            type="number"
            value={fxPrice}
            onChange={(e) => {
              setFxPrice(e.target.value)
            }}
            placeholder="0.00"
            step="0.01"
            min="0"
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
          className="block w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
        />
      </div>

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

      {savedMessage ? <SuccessAlert message={savedMessage} /> : null}
      {error && (
        <ErrorAlert message={error} />
      )}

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
    </form>
  )
}
