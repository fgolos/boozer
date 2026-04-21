'use client'

import { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { createPurchase } from '@/lib/actions/purchases'
import ErrorAlert from '@/components/ErrorAlert'
import StoreSelector from '@/components/StoreSelector'
import PurchaseNameInput from '@/components/PurchaseNameInput'
import CategoryTypeaheadInput from '@/components/CategoryTypeaheadInput'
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
  const [itemName, setItemName] = useState(preName)
  const [selectedItem, setSelectedItem] = useState<Item | null>(null)
  const [newItemCategory, setNewItemCategory] = useState('')
  const [price, setPrice] = useState('')
  const [volume, setVolume] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [notes, setNotes] = useState('')
  const [productUrl, setProductUrl] = useState('')
  const [fxCurrency, setFxCurrency] = useState('')
  const [fxPrice, setFxPrice] = useState('')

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
          setItemName(data.name)
          if (data.default_volume_ml) setVolume(String(data.default_volume_ml))
        }
      })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preItemId])

  const handleItemSelect = (item: Item) => {
    setSelectedItem(item)
    setItemName(item.name)
    setNewItemCategory(item.category)
    if (item.default_volume_ml) setVolume(String(item.default_volume_ml))
  }

  const handleItemNameChange = (value: string) => {
    setItemName(value)
    if (selectedItem && value.trim().toLowerCase() !== selectedItem.name.toLowerCase()) {
      setSelectedItem(null)
      setNewItemCategory('')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!store) { setError('Store is required.'); return }
    if (!itemName.trim()) { setError('Item is required.'); return }
    if (!quantity.trim()) { setError('Quantity is required.'); return }
    if (!date.trim()) { setError('Date is required.'); return }
    if (!price.trim()) { setError('Price is required.'); return }
    if (isNaN(Number(price))) { setError('Price must be a valid number.'); return }
    if (!selectedItem && !newItemCategory.trim()) {
      setError('Category is required for new items.');
      return
    }

    const itemId = selectedItem?.id

    setSaving(true)
    setError(null)

    const result = await createPurchase({
      store_id: store.id,
      purchased_at: date,
      quantity: parseInt(quantity) || 1,
      unit_volume_ml: volume ? parseInt(volume) : null,
      unit_price_eur: parseFloat(price),
      fx_currency: fxCurrency || null,
      fx_unit_price: fxPrice ? parseFloat(fxPrice) : null,
      product_url: productUrl || null,
      notes: notes || null,
      item_id: itemId,
      ...(!selectedItem
        ? {
            new_item_name: itemName.trim(),
            new_item_category: newItemCategory.trim(),
            new_item_default_volume_ml: volume ? parseInt(volume) : null,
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
      setSavedWishlistText(preName || selectedItem?.name || itemName || '')
    } else {
      router.push('/purchases')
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
          onClick={() => router.push('/purchases')}
        >
          Back to purchases
        </button>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="max-w-lg mx-auto px-4 pt-4 pb-8 space-y-5">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Store *</label>
        <StoreSelector value={store} onChange={setStore} />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Item *</label>
        <PurchaseNameInput
          value={itemName}
          onChange={handleItemNameChange}
          onItemSelect={handleItemSelect}
          placeholder="Search or create item…"
        />
      </div>

      {!selectedItem ? (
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
            type="number"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="0.00"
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
            onChange={(e) => setVolume(e.target.value)}
            placeholder="750"
            min="0"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Quantity *</label>
          <input
            type="number"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            min="1"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Date *</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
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
          placeholder="Add notes"
          className="block w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Product URL <span className="font-normal">(optional)</span></label>
        <input
          type="url"
          value={productUrl}
          onChange={(e) => setProductUrl(e.target.value)}
          placeholder="https://example.com"
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">FX Currency <span className="font-normal">(optional)</span></label>
          <input
            type="text"
            value={fxCurrency}
            onChange={(e) => setFxCurrency(e.target.value.toUpperCase())}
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
            onChange={(e) => setFxPrice(e.target.value)}
            placeholder="0.00"
            step="0.01"
            min="0"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {error && (
        <ErrorAlert message={error} />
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
