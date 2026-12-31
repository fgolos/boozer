'use client'

import { useState, useEffect, useId, useRef } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/neon/client'
import { createPurchase, updatePurchase, deletePurchase } from '@/lib/actions/purchases'
import { getItemVolumeHistory } from '@/lib/actions/items'
import { deleteWishlistEntry } from '@/lib/actions/wishlist'
import FormActions from '@/components/FormActions'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { Field, Input, Label, Textarea } from '@/components/ui/Field'
import { InlineError, Notice } from '@/components/ui/States'
import StoreTypeaheadInput from '@/components/StoreTypeaheadInput'
import ItemTypeaheadInput from '@/components/ItemTypeaheadInput'
import CategoryTypeaheadInput from '@/components/CategoryTypeaheadInput'
import InlineUrlField from '@/components/InlineUrlField'
import InlineField, { inlineFieldTrailingClass } from '@/components/InlineField'
import type { Store, Purchase } from '@/lib/types'
import { useGeo } from '@/lib/context/GeoContext'
import { GEO_THRESHOLD_METRES, haversineDistance } from '@/lib/geo'
import { ROUTES, route } from '@/lib/routes'
import { parseLocalizedDecimal } from '@/lib/number-input'
import { itemNameKey, type PurchaseItem } from '@/lib/purchase-item'

type BaseProps = {
  lastStoreId?: string | null
  returnTo?: string | null
  cancelHref: string
}

type CreateProps = BaseProps & {
  mode: 'create'
  wishlist?: { id: string; name: string; matches: PurchaseItem[]; productUrl: string | null; priceHint: string | null }
}

type EditProps = BaseProps & {
  mode: 'edit'
  purchase: Purchase
  /** My Bar bottles linked to this purchase; deleting the purchase keeps them, unlinked. */
  linkedBottles?: number
}

type Props = CreateProps | EditProps
const QUANTITY_PRESETS = [1, 2, 3, 4, 5, 6]

export default function PurchaseForm(props: Props) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const db = createClient()
  const { nearbyStore, setNearbyStore } = useGeo()
  const id = useId()
  const moreDetails = useRef<HTMLDetailsElement>(null)

  const isEdit = props.mode === 'edit'
  const purchase = isEdit ? props.purchase : null
  const lastStoreId = props.lastStoreId ?? null
  const returnTo = props.returnTo ?? null

  const preStoreId = !isEdit ? searchParams.get('store_id') : null
  const wishlist = props.mode === 'create' ? props.wishlist : undefined
  const preItemId = !isEdit && !wishlist ? searchParams.get('item_id') : null
  const preName = wishlist?.name ?? searchParams.get('name') ?? ''
  const initialItem = purchase?.item ?? (wishlist?.matches.length === 1 ? wishlist.matches[0] : null)

  const [store, setStore] = useState<Store | null>(purchase?.store ?? null)
  const [useNearbyStorePrefill, setUseNearbyStorePrefill] = useState(true)
  const [pendingStoreName, setPendingStoreName] = useState<string | null>(null)
  const [newStoreCoords, setNewStoreCoords] = useState('')
  const [storeResolvingLocation, setStoreResolvingLocation] = useState(false)
  const [storeLocationError, setStoreLocationError] = useState<string | null>(null)
  const [itemName, setItemName] = useState(initialItem?.name ?? purchase?.legacy_name ?? (isEdit ? '' : preName))
  const [selectedItem, setSelectedItem] = useState<PurchaseItem | null>(initialItem)
  const [newItemCategory, setNewItemCategory] = useState(initialItem?.category ?? '')
  const [price, setPrice] = useState(purchase ? String(purchase.unit_price_eur) : '')
  const [volume, setVolume] = useState(isEdit ? String(purchase?.unit_volume_ml ?? '') : '')
  const [volumeChips, setVolumeChips] = useState<number[]>([])
  const [volumeChipsLoading, setVolumeChipsLoading] = useState(false)
  const [quantity, setQuantity] = useState(purchase ? String(purchase.quantity) : '1')
  const [customQuantity, setCustomQuantity] = useState(() => {
    if (!purchase) return ''
    return QUANTITY_PRESETS.includes(purchase.quantity) ? '' : String(purchase.quantity)
  })
  const [replaceCustomQuantityOnNextInput, setReplaceCustomQuantityOnNextInput] = useState(false)
  const [date, setDate] = useState(purchase?.purchased_at ?? new Date().toISOString().slice(0, 10))
  const [notes, setNotes] = useState(purchase?.notes ?? '')
  const [productUrl, setProductUrl] = useState(purchase?.product_url ?? wishlist?.productUrl ?? '')
  const [legacyName, setLegacyName] = useState(purchase?.legacy_name ?? '')
  const [fxCurrency, setFxCurrency] = useState(purchase?.fx_currency ?? '')
  const [fxPrice, setFxPrice] = useState(purchase?.fx_unit_price != null ? String(purchase.fx_unit_price) : '')

  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [baseVersion] = useState(purchase?.updated_at)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [wishlistRemovalError, setWishlistRemovalError] = useState<string | null>(null)
  const [removeFromWishlist, setRemoveFromWishlist] = useState(true)
  const [addToBar, setAddToBar] = useState(true)
  // Follows the purchase quantity until the owner sets a smaller number of bottles.
  const [barCount, setBarCount] = useState<string | null>(null)
  const purchaseId = useRef<string | null>(null)

  const effectiveNearbyStore =
    !isEdit && useNearbyStorePrefill && !preStoreId && !store && !pendingStoreName?.trim()
      ? nearbyStore
      : null

  const selectedStore = store ?? effectiveNearbyStore

  useEffect(() => {
    if (isEdit || !preStoreId) return
    db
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
    db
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
        const { data } = await db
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
  }, [isEdit, nearbyStore, pendingStoreName, preStoreId, setNearbyStore, store, db, useNearbyStorePrefill])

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
        setDirty(true)
        setStoreResolvingLocation(false)
      },
      () => {
        setStoreResolvingLocation(false)
        setStoreLocationError('Unable to get current location. You can still enter coordinates manually.')
      },
      { timeout: 10000, maximumAge: 60000, enableHighAccuracy: true }
    )
  }

  const handleItemSelect = (item: PurchaseItem) => {
    setDirty(true)
    setSelectedItem(item)
    setItemName(item.name)
    setNewItemCategory(item.category)
  }

  const handleItemNameChange = (value: string) => {
    setItemName(value)
    if (selectedItem && itemNameKey(value) !== itemNameKey(selectedItem.name)) {
      setSelectedItem(null)
      setNewItemCategory('')
      setVolumeChips([])
      if (!isEdit) {
        setVolume('')
      }
    }
  }

  const selectAllQuantityInput = (element: HTMLInputElement) => {
    // Mobile browsers often need a tick after focus/tap before selection is applied.
    window.setTimeout(() => {
      if (document.activeElement !== element) return
      element.select()
      element.setSelectionRange(0, element.value.length)
    }, 0)
  }

  const formatVolumeDisplay = (volumeMl: number): string => {
    if (volumeMl >= 1000) {
      const liters = volumeMl / 1000
      return liters % 1 === 0 ? `${liters.toFixed(0)}L` : `${liters.toFixed(1)}L`
    }
    return `${volumeMl}`
  }

  useEffect(() => {
    let cancelled = false

    const loadVolumeHistory = async () => {
      if (!selectedItem?.id) {
        setVolumeChipsLoading(false)
        setVolumeChips([])
        return
      }

      setVolumeChipsLoading(true)
      const result = await getItemVolumeHistory(selectedItem.id)
      if (cancelled) return

      setVolumeChipsLoading(false)
      if (!result.success) {
        setVolumeChips([])
        return
      }

      const { previousVolumes } = result.data
      setVolumeChips(previousVolumes)

      if (!isEdit && previousVolumes.length === 1) {
        setVolume(String(previousVolumes[0]))
      }
    }

    void loadVolumeHistory()

    return () => {
      cancelled = true
    }
  }, [isEdit, selectedItem?.id])

  const choices = !selectedItem && wishlist && itemNameKey(itemName) === itemNameKey(wishlist.name) ? wishlist.matches : []
  const itemStatusText = itemName.trim() && !choices.length
    ? (selectedItem ? (selectedItem.category || 'Existing') : 'New')
    : null
  const itemStatusTone = selectedItem ? 'muted' as const : 'new' as const
  const quantityValue = /^\d+$/.test(quantity.trim()) ? parseInt(quantity.trim(), 10) : 0

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving || deleting || wishlistRemovalError) return
    const locale = typeof navigator !== 'undefined' ? navigator.language : undefined
    const parsedPrice = parseLocalizedDecimal(price, locale)
    const parsedFxPrice = fxPrice.trim() ? parseLocalizedDecimal(fxPrice, locale) : null

    const invalid = (field: string, message: string) => {
      setError(message)
      const control = document.getElementById(`${id}-${field}`)
      control?.focus()
      control?.scrollIntoView?.({ block: 'center' })
    }

    if (!selectedStore && !pendingStoreName?.trim()) return invalid('store', 'Store is required.')
    let newStoreGeo: { geo_lat: number; geo_lng: number } | null = null
    if (!selectedStore && newStoreCoords.trim()) {
      newStoreGeo = parseCoords(newStoreCoords)
      if (!newStoreGeo) return invalid('coords', 'Invalid store coordinates. Use format: lat,lng (e.g. 48.8566,2.3522)')
    }
    if (!itemName.trim()) return invalid('item', 'Item is required.')
    if (choices.length) return invalid('choice', 'Select an existing item before saving.')
    if (!selectedItem && !newItemCategory.trim()) return invalid('category', 'Category is required for new items.')
    if (volume.trim() && (!/^\d+$/.test(volume.trim()) || parseInt(volume.trim(), 10) <= 0)) {
      return invalid('volume', 'Volume must be a positive whole number.')
    }
    if (!quantity.trim()) return invalid('quantity', 'Quantity is required.')
    if (!/^\d+$/.test(quantity.trim()) || parseInt(quantity.trim(), 10) <= 0) {
      return invalid('quantity', 'Quantity must be a positive whole number.')
    }
    if (!price.trim()) return invalid('price', 'Price is required.')
    if (!parsedPrice || parsedPrice.value <= 0) return invalid('price', 'Price must be a valid number greater than 0.')
    if (!date.trim()) return invalid('date', 'Date is required.')
    if (fxPrice.trim() && (!parsedFxPrice || parsedFxPrice.value < 0)) {
      if (moreDetails.current) moreDetails.current.open = true
      return invalid('fx-price', 'FX Price must be a valid non-negative decimal number.')
    }

    const parsedQuantity = parseInt(quantity.trim(), 10)
    const barQuantity = !isEdit && addToBar ? Number(barCount ?? parsedQuantity) : 0
    if (!isEdit && addToBar && (!/^\d+$/.test(String(barCount ?? parsedQuantity).trim()) || barQuantity > parsedQuantity)) {
      return invalid('bar-count', `My Bar bottles must be a whole number from 0 to ${parsedQuantity}.`)
    }

    setSaving(true)
    setError(null)

    if (!isEdit) {
      purchaseId.current ??= crypto.randomUUID()
      const result = await createPurchase({
        id: purchaseId.current,
        bar_quantity: barQuantity,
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
      }).catch((error: unknown) => {
        console.error('Could not confirm purchase save', error)
        return { success: false as const, error: 'Could not confirm the save. Saving again will not create a duplicate.' }
      })

      if (!result.success) {
        setSaving(false)
        setError(result.error)
        return
      }

      if (wishlist && removeFromWishlist) {
        const removal = await deleteWishlistEntry(wishlist.id).catch((error: unknown) => {
          console.error('Could not confirm Wishlist removal', error)
          return { success: false as const, error: 'Check the Wishlist on Home before trying again.' }
        })
        if (!removal.success) {
          setDirty(false)
          setWishlistRemovalError(`Purchase saved, but the Wishlist entry could not be removed: ${removal.error}`)
          return
        }
      }

      router.push(wishlist ? ROUTES.home : (returnTo ?? ROUTES.purchases))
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
    }, baseVersion)

    setSaving(false)

    if (!result.success) {
      setError(result.error)
      return
    }

    router.push(returnTo ?? ROUTES.purchases)
  }

  const handleDelete = async () => {
    if (!isEdit || !purchase || saving || deleting) return
    const linked = props.mode === 'edit' ? props.linkedBottles ?? 0 : 0
    if (!confirm(linked
      ? `Delete this purchase? Its ${linked} My Bar bottle${linked === 1 ? '' : 's'} will stay in My Bar without a purchase link.`
      : 'Delete this purchase?')) return
    setError(null)
    setDeleting(true)
    const result = await deletePurchase(purchase.id).catch((error: unknown) => {
      console.error('Could not confirm purchase deletion', error)
      return { success: false as const, error: 'Could not confirm deletion. Check Purchases before trying again.' }
    })
    if (!result.success) {
      setError(result.error)
      setDeleting(false)
      return
    }
    router.push(returnTo ?? ROUTES.purchases)
  }

  if (wishlistRemovalError) {
    return (
      <div className="ui-form">
        <InlineError message={wishlistRemovalError} />
        <ButtonLink href={ROUTES.home}>Back to Home</ButtonLink>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} onChangeCapture={() => setDirty(true)} data-unsaved-edit={dirty} noValidate className="ui-form">
      <Field id={`${id}-store`} label="Store *">
        <StoreTypeaheadInput
          id={`${id}-store`}
          value={selectedStore}
          prioritizedStoreId={lastStoreId}
          onChange={(s) => {
            setDirty(true)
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
      </Field>

      {!selectedStore && pendingStoreName ? (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <Label htmlFor={`${id}-coords`}>Coordinates <span className="font-normal">(optional)</span></Label>
            <Button
              variant="ghost"
              onClick={handleStoreUseCurrentLocation}
              disabled={storeResolvingLocation}
            >
              {storeResolvingLocation ? 'Locating…' : 'Use current location'}
            </Button>
          </div>
          <InlineField
            id={`${id}-coords`}
            type="text"
            value={newStoreCoords}
            onChange={(e) => {
              setNewStoreCoords(e.target.value)
              setStoreLocationError(null)
            }}
            placeholder="e.g. 48.8566,2.3522"
            trailing={(() => {
              const parsed = parseCoords(newStoreCoords)
              return parsed ? (
                <a href={`https://www.google.com/maps?q=${parsed.geo_lat},${parsed.geo_lng}`}
                  target="_blank" rel="noopener noreferrer"
                  className={`ui-focus ${inlineFieldTrailingClass} text-brand-strong underline`}>Map</a>
              ) : null
            })()}
          />
          {storeLocationError && <InlineError message={storeLocationError} className="mt-2" />}
        </div>
      ) : null}

      <Field id={`${id}-item`} label="Item *">
        <ItemTypeaheadInput
          id={`${id}-item`}
          value={itemName}
          onChange={handleItemNameChange}
          onItemSelect={handleItemSelect}
          placeholder="Search or create item…"
          statusText={itemStatusText}
          statusTone={itemStatusTone}
          statusLink={selectedItem ? route.itemDetail(selectedItem.id) : null}
        />
      </Field>

      {choices.length > 0 ? (
        <div className="space-y-1">
          <Notice tone="warning">Select the matching item before saving.</Notice>
          {choices.map((item, index) => (
            <Button key={item.id} id={index === 0 ? `${id}-choice` : undefined} variant="secondary" className="w-full" onClick={() => handleItemSelect(item)}>
              {item.name} · {item.category}
            </Button>
          ))}
        </div>
      ) : !selectedItem && itemName.trim() ? (
        <Field id={`${id}-category`} label="Category *">
          <CategoryTypeaheadInput
            id={`${id}-category`}
            value={newItemCategory}
            onChange={(value) => {
              setNewItemCategory(value)
              setDirty(true)
            }}
            placeholder="e.g. Whiskey, Wine, Beer"
          />
        </Field>
      ) : null}

      <div className="grid grid-cols-1 gap-3">
        <Field id={`${id}-volume`} label={<>Volume (mL) <span className="font-normal">(optional)</span></>}>
          <div className="flex flex-wrap gap-1">
            {volumeChips.map((chip) => {
              const selected = volume === String(chip)
              return (
                <Chip
                  key={chip}
                  selected={selected}
                  aria-label={`Volume ${chip} mL`}
                  onClick={() => {
                    setDirty(true)
                    setVolume(selected ? '' : String(chip))
                  }}
                >
                  {formatVolumeDisplay(chip)}
                </Chip>
              )
            })}
            <div className="min-w-16 flex-1">
              <Input
                id={`${id}-volume`}
                type="text"
                inputMode="numeric"
                value={volumeChips.some((chip) => volume === String(chip)) ? '' : volume}
                onChange={(e) => setVolume(e.target.value)}
                placeholder="mL"
              />
            </div>
          </div>
          {volumeChipsLoading && <p role="status" className="text-xs text-ink-subtle">Loading previous volumes…</p>}
        </Field>
        <Field id={`${id}-quantity`} label="Quantity *">
          <div className="flex flex-wrap gap-1">
            {QUANTITY_PRESETS.map((num) => (
              <Chip
                key={num}
                selected={!customQuantity.trim() && quantity === String(num)}
                aria-label={`Quantity ${num}`}
                onClick={() => {
                  setDirty(true)
                  setQuantity(String(num))
                  setCustomQuantity('')
                }}
              >
                {num}
              </Chip>
            ))}
            <div className="min-w-12 flex-1">
              <Input
                id={`${id}-quantity`}
                type="text"
                inputMode="numeric"
                value={customQuantity}
                onFocus={(e) => {
                  setReplaceCustomQuantityOnNextInput(customQuantity.trim().length > 0)
                  selectAllQuantityInput(e.currentTarget)
                }}
                onClick={(e) => {
                  selectAllQuantityInput(e.currentTarget)
                }}
                onBlur={() => {
                  setReplaceCustomQuantityOnNextInput(false)
                  const trimmed = customQuantity.trim()
                  if (!/^\d+$/.test(trimmed)) return
                  const parsed = parseInt(trimmed, 10)
                  if (!QUANTITY_PRESETS.includes(parsed)) return
                  setQuantity(String(parsed))
                  setCustomQuantity('')
                }}
                onChange={(e) => {
                  const nextValue = e.target.value

                  if (replaceCustomQuantityOnNextInput && customQuantity) {
                    const replacement = nextValue.startsWith(customQuantity)
                      ? nextValue.slice(customQuantity.length)
                      : nextValue
                    setCustomQuantity(replacement)
                    setQuantity(replacement)
                    setReplaceCustomQuantityOnNextInput(false)
                    return
                  }

                  setCustomQuantity(nextValue)
                  setQuantity(nextValue)
                }}
                placeholder="#"
                className="text-center"
              />
            </div>
          </div>
        </Field>
      </div>

      {wishlist?.priceHint && (
        <Notice id={`${id}-price-hint`} tone="brand">Previous Wishlist price: <strong>{wishlist.priceHint}</strong>. Enter the price you paid.</Notice>
      )}
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id={`${id}-price`} label="Price (€) *">
          <Input
            id={`${id}-price`}
            type="text"
            inputMode="decimal"
            required
            aria-describedby={wishlist?.priceHint ? `${id}-price-hint` : undefined}
            value={price}
            onChange={(e) => {
              setPrice(e.target.value)
            }}
            placeholder="0.00"
          />
        </Field>
        <Field id={`${id}-date`} label="Date *">
          <Input
            id={`${id}-date`}
            type="date"
            className="block box-border max-w-full [@supports(-webkit-touch-callout:none)]:appearance-none"
            required
            value={date}
            onChange={(e) => {
              setDate(e.target.value)
            }}
          />
        </Field>
      </div>

      <Field id={`${id}-url`} label={<>Product URL <span className="font-normal">(optional)</span></>}>
        <InlineUrlField id={`${id}-url`} value={productUrl} onChange={setProductUrl} />
      </Field>

      <Field id={`${id}-notes`} label={<>Notes <span className="font-normal">(optional)</span></>}>
        <Textarea
          id={`${id}-notes`}
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value)
          }}
          rows={2}
          placeholder="Add notes"
        />
      </Field>

      <details ref={moreDetails} open={!!(purchase?.legacy_name || purchase?.fx_currency || purchase?.fx_unit_price != null)}
        className="rounded-xl border border-line bg-surface">
        <summary className="ui-focus cursor-pointer rounded-xl px-3 py-3 text-sm font-semibold text-ink">More details</summary>
        <div className="space-y-3 px-3 pb-3">
          <div className="grid grid-cols-2 gap-3">
            <Field id={`${id}-fx-currency`} label="FX Currency">
              <Input
                id={`${id}-fx-currency`}
                value={fxCurrency}
                onChange={(e) => setFxCurrency(e.target.value.toUpperCase())}
                placeholder="e.g. USD"
                maxLength={10}
              />
            </Field>
            <Field id={`${id}-fx-price`} label="FX Price">
              <Input
                id={`${id}-fx-price`}
                inputMode="decimal"
                value={fxPrice}
                onChange={(e) => setFxPrice(e.target.value)}
                placeholder="0.00"
              />
            </Field>
          </div>
          {isEdit && (
            <Field id={`${id}-legacy-name`} label="Legacy name">
              <Input
                id={`${id}-legacy-name`}
                value={legacyName}
                onChange={(e) => setLegacyName(e.target.value)}
                placeholder="Legacy display name"
              />
            </Field>
          )}
        </div>
      </details>

      {!isEdit && (
        <div>
          <label htmlFor={`${id}-bar`} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink-muted">
            <input
              id={`${id}-bar`}
              type="checkbox"
              checked={addToBar}
              onChange={(e) => setAddToBar(e.target.checked)}
              className="ui-focus size-4 accent-brand"
            />
            Add to My Bar
          </label>
          {addToBar && (quantityValue > 1 || barCount !== null) && (
            <div className="flex items-center gap-2 pl-6 text-sm text-ink-muted">
              <Label htmlFor={`${id}-bar-count`}>Sealed bottles</Label>
              <div className="w-16 shrink-0">
                <Input
                  id={`${id}-bar-count`}
                  type="text"
                  inputMode="numeric"
                  value={barCount ?? String(quantityValue)}
                  onChange={(e) => setBarCount(e.target.value)}
                  className="text-center"
                />
              </div>
              <span className="whitespace-nowrap">of {quantityValue || '?'}</span>
            </div>
          )}
        </div>
      )}

      {wishlist && (
        <label htmlFor={`${id}-remove-wish`} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink-muted">
          <input
            id={`${id}-remove-wish`}
            type="checkbox"
            checked={removeFromWishlist}
            onChange={(e) => setRemoveFromWishlist(e.target.checked)}
            className="ui-focus size-4 accent-brand"
          />
          Remove from wishlist
        </label>
      )}

      <FormActions
        submitLabel={isEdit ? 'Save changes' : 'Save purchase'}
        submittingLabel="Saving…"
        saving={saving}
        actionError={error}
        cancelHref={props.cancelHref}
        secondaryAction={
          isEdit
            ? {
                label: 'Delete',
                busyLabel: 'Deleting…',
                busy: deleting,
                onClick: handleDelete,
              }
            : undefined
        }
        sticky
      />
    </form>
  )
}
