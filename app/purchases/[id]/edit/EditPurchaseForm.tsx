'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { updatePurchase, deletePurchase } from '@/lib/actions/purchases'
import ErrorAlert from '@/components/ErrorAlert'
import PurchaseNameInput from '@/components/PurchaseNameInput'
import CategoryTypeaheadInput from '@/components/CategoryTypeaheadInput'
import StoreSelector from '@/components/StoreSelector'
import type { Item, Purchase, Store } from '@/lib/types'

type Props = {
  purchase: Purchase
}

export default function EditPurchaseForm({ purchase }: Props) {
  const router = useRouter()
  const [store, setStore] = useState<Store | null>(purchase.store ?? null)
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

  const handleItemSelect = (item: Item) => {
    setSelectedItem(item)
    setItemName(item.name)
    setNewItemCategory(item.category)
    if (item.default_volume_ml) {
      setVolume(String(item.default_volume_ml))
    }
  }

  const handleItemNameChange = (value: string) => {
    setItemName(value)
    if (selectedItem && value.trim().toLowerCase() !== selectedItem.name.toLowerCase()) {
      setSelectedItem(null)
      setNewItemCategory('')
    }
  }

  const handleSave = async (e: React.FormEvent) => {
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
    setSaving(true)
    setError(null)
    const result = await updatePurchase(purchase.id, {
      store_id: store.id,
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
            new_item_default_volume_ml: volume ? parseInt(volume) : null,
          }
        : {}),
    })
    setSaving(false)
    if (!result.success) { setError(result.error); return }
    router.push('/purchases')
  }

  const handleDelete = async () => {
    if (!confirm('Delete this purchase?')) return
    setDeleting(true)
    await deletePurchase(purchase.id)
    router.push('/purchases')
  }

  return (
    <form onSubmit={handleSave} noValidate className="max-w-lg mx-auto px-4 pt-4 pb-8 space-y-5">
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

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Notes <span className="font-normal">(optional)</span></label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="block w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Product URL <span className="font-normal">(optional)</span></label>
        <input
          type="url"
          value={productUrl}
          onChange={(e) => setProductUrl(e.target.value)}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Legacy name <span className="font-normal text-gray-500">(optional)</span></label>
        <input
          type="text"
          value={legacyName}
          onChange={(e) => setLegacyName(e.target.value)}
          placeholder="Legacy display name"
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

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
