'use client'

import { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { createPurchase } from '@/lib/actions/purchases'
import StoreSelector from '@/components/StoreSelector'
import PurchaseNameInput from '@/components/PurchaseNameInput'
import WishlistRemovePrompt from '@/components/WishlistRemovePrompt'
import type { Store, Item } from '@/lib/types'

export default function NewPurchaseForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const supabase = createClient()

  const preStoreId = searchParams.get('store_id')
  const preItemId = searchParams.get('item_id')
  const preName = searchParams.get('name') ?? ''
  const fromWishlist = searchParams.get('from_wishlist')

  const [store, setStore] = useState<Store | null>(null)
  const [rawName, setRawName] = useState(preName)
  const [selectedItem, setSelectedItem] = useState<Item | null>(null)
  const [price, setPrice] = useState('')
  const [volume, setVolume] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [notes, setNotes] = useState('')
  const [productUrl, setProductUrl] = useState('')
  const [fxCurrency, setFxCurrency] = useState('')
  const [fxPrice, setFxPrice] = useState('')

  // Inline item creation
  const [createItem, setCreateItem] = useState(false)
  const [newItemName, setNewItemName] = useState('')
  const [newItemCategory, setNewItemCategory] = useState('')
  const [newItemVolume, setNewItemVolume] = useState('')

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedWishlistId, setSavedWishlistId] = useState<string | null>(null)
  const [savedWishlistText, setSavedWishlistText] = useState<string | null>(null)

  // Load pre-filled store
  useEffect(() => {
    if (!preStoreId) return
    supabase
      .from('stores')
      .select('*')
      .eq('id', preStoreId)
      .single()
      .then(({ data }) => { if (data) setStore(data) })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preStoreId])

  // Load pre-filled item
  useEffect(() => {
    if (!preItemId) return
    supabase
      .from('items')
      .select('*')
      .eq('id', preItemId)
      .single()
      .then(({ data }) => {
        if (data) {
          setSelectedItem(data)
          setRawName(data.name)
          if (data.default_volume_ml) setVolume(String(data.default_volume_ml))
        }
      })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preItemId])

  const handleItemSelect = (item: Item) => {
    setSelectedItem(item)
    if (item.default_volume_ml) setVolume(String(item.default_volume_ml))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!store) { setError('Please select a store.'); return }
    if (!rawName.trim()) { setError('Please enter a product name.'); return }
    if (!price || isNaN(Number(price))) { setError('Please enter a valid price.'); return }

    setSaving(true)
    setError(null)

    const result = await createPurchase({
      store_id: store.id,
      raw_name: rawName.trim(),
      purchased_at: date,
      quantity: parseInt(quantity) || 1,
      unit_volume_ml: volume ? parseInt(volume) : null,
      unit_price_eur: parseFloat(price),
      fx_currency: fxCurrency || null,
      fx_unit_price: fxPrice ? parseFloat(fxPrice) : null,
      product_url: productUrl || null,
      notes: notes || null,
      item_id: selectedItem?.id ?? null,
      ...(createItem && newItemName && !selectedItem
        ? {
            new_item_name: newItemName,
            new_item_category: newItemCategory || null,
            new_item_default_volume_ml: newItemVolume ? parseInt(newItemVolume) : null,
          }
        : {}),
    })

    setSaving(false)

    if (!result.success) {
      setError(result.error)
      return
    }

    if (fromWishlist) {
      setSavedWishlistId(fromWishlist)
      setSavedWishlistText(preName || rawName)
    } else {
      router.push('/')
    }
  }

  if (savedWishlistId && savedWishlistText) {
    return (
      <div className="max-w-lg mx-auto px-4 pt-8">
        <p className="text-sm text-green-700 bg-green-50 border border-green-200 rounded-xl p-4 mb-4">
          ✅ Purchase saved!
        </p>
        <WishlistRemovePrompt
          wishlistId={savedWishlistId}
          wishlistText={savedWishlistText}
        />
        <button
          className="mt-20 w-full py-3 bg-indigo-600 text-white rounded-xl font-semibold text-sm"
          onClick={() => router.push('/')}
        >
          Back to home
        </button>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-lg mx-auto px-4 pt-4 pb-8 space-y-5">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Store *</label>
        <StoreSelector value={store} onChange={setStore} />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Product name *</label>
        <PurchaseNameInput
          value={rawName}
          onChange={setRawName}
          onItemSelect={handleItemSelect}
        />
        {selectedItem && (
          <p className="text-xs text-indigo-600 mt-1">
            Linked to item: <strong>{selectedItem.name}</strong>
            <button
              type="button"
              onClick={() => setSelectedItem(null)}
              className="ml-2 text-gray-400 hover:text-red-500"
            >
              ×
            </button>
          </p>
        )}
      </div>

      {!selectedItem && rawName && (
        <div className="bg-gray-50 rounded-xl border border-gray-200 p-3">
          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={createItem}
              onChange={(e) => setCreateItem(e.target.checked)}
              className="rounded border-gray-300 text-indigo-600"
            />
            Create a new item for this purchase
          </label>
          {createItem && (
            <div className="mt-3 space-y-3">
              <input
                type="text"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                placeholder="Item name"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <input
                type="text"
                value={newItemCategory}
                onChange={(e) => setNewItemCategory(e.target.value)}
                placeholder="Category (optional)"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <input
                type="number"
                value={newItemVolume}
                onChange={(e) => setNewItemVolume(e.target.value)}
                placeholder="Default volume (mL, optional)"
                min="0"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Price (€) *</label>
          <input
            type="number"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="0.00"
            step="0.01"
            min="0"
            required
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Volume (mL) <span className="font-normal">(optional)</span></label>
          <input
            type="number"
            value={volume}
            onChange={(e) => setVolume(e.target.value)}
            placeholder="750"
            min="0"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Quantity</label>
          <input
            type="number"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            min="1"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Date <span className="font-normal">(optional)</span></label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">FX Currency <span className="font-normal">(optional)</span></label>
          <input
            type="text"
            value={fxCurrency}
            onChange={(e) => setFxCurrency(e.target.value.toUpperCase())}
            placeholder="e.g. USD (optional)"
            maxLength={10}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">FX Price <span className="font-normal">(optional)</span></label>
          <input
            type="number"
            value={fxPrice}
            onChange={(e) => setFxPrice(e.target.value)}
            placeholder="Price in FX currency (optional)"
            step="0.01"
            min="0"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Notes <span className="font-normal">(optional)</span></label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          placeholder="Notes (optional)"
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Product URL <span className="font-normal">(optional)</span></label>
        <input
          type="url"
          value={productUrl}
          onChange={(e) => setProductUrl(e.target.value)}
          placeholder="https://…"
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={saving}
        className="w-full py-3 bg-indigo-600 text-white rounded-xl font-semibold text-sm disabled:opacity-50 hover:bg-indigo-700 active:bg-indigo-800 transition-colors"
      >
        {saving ? 'Saving…' : 'Save purchase'}
      </button>
    </form>
  )
}
