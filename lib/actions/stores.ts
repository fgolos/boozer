'use server'

import { revalidatePath } from 'next/cache'
import { createClient, getUser } from '@/lib/neon/server'
import type { ActionResult, Store } from '@/lib/types'
import { ROUTES, route } from '@/lib/routes'

type ParsedCoordinates = {
  geo_lat: number
  geo_lng: number
  resolved_url: string
}

function tryParseCoordinates(value: string): { geo_lat: number; geo_lng: number } | null {
  const [latRaw, lngRaw] = value.split(',').map((x) => x.trim())
  const geo_lat = Number(latRaw)
  const geo_lng = Number(lngRaw)
  if (!Number.isFinite(geo_lat) || !Number.isFinite(geo_lng)) return null
  if (geo_lat < -90 || geo_lat > 90) return null
  if (geo_lng < -180 || geo_lng > 180) return null
  return { geo_lat, geo_lng }
}

function extractCoordinatesFromUrl(urlValue: string): { geo_lat: number; geo_lng: number } | null {
  let url: URL
  try {
    url = new URL(urlValue)
  } catch {
    return null
  }

  const full = `${url.pathname}${url.search}${url.hash}`

  // Google place URLs commonly encode the actual place pin as !3d<lat>!4d<lng>.
  const dataMatch = full.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/)
  if (dataMatch) {
    const parsed = tryParseCoordinates(`${dataMatch[1]},${dataMatch[2]}`)
    if (parsed) return parsed
  }

  const destinationKeys = ['daddr', 'saddr']
  for (const key of destinationKeys) {
    const raw = url.searchParams.get(key)
    if (!raw) continue
    const parsed = tryParseCoordinates(raw)
    if (parsed) return parsed
  }

  const queryKeys = ['q', 'query', 'll', 'center', 'destination', 'origin']
  for (const key of queryKeys) {
    const raw = url.searchParams.get(key)
    if (!raw) continue
    const parsed = tryParseCoordinates(raw)
    if (parsed) return parsed
  }

  const pathMatch = url.pathname.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/)
  if (pathMatch) {
    const parsed = tryParseCoordinates(`${pathMatch[1]},${pathMatch[2]}`)
    if (parsed) return parsed
  }

  // Fallback for map URLs that include coordinates directly in path/query/hash text.
  const looseMatch = full.match(/(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/)
  if (looseMatch) {
    const parsed = tryParseCoordinates(`${looseMatch[1]},${looseMatch[2]}`)
    if (parsed) return parsed
  }

  return null
}

async function geocodeFromMapsQuery(urlValue: string): Promise<{ geo_lat: number; geo_lng: number } | null> {
  let url: URL
  try {
    url = new URL(urlValue)
  } catch {
    return null
  }

  const queryKeys = ['q', 'query', 'destination']
  let query: string | null = null
  for (const key of queryKeys) {
    const raw = url.searchParams.get(key)
    if (!raw) continue
    // Skip values that are already direct coordinates.
    if (tryParseCoordinates(raw)) continue
    query = raw.trim()
    if (query) break
  }

  if (!query) return null

  const normalizedQueries = (() => {
    const candidates: string[] = []
    const push = (value: string | null | undefined) => {
      if (!value) return
      const compact = value.replace(/\s+/g, ' ').trim()
      if (!compact) return
      if (!candidates.includes(compact)) candidates.push(compact)
    }

    push(query)
    push(query.replace(/\+/g, ' '))
    push(query.replace(/(\d)\s*\/\s*([A-Za-z0-9])/g, '$1$2'))
    push(query.replace(/\//g, ' '))

    const commaParts = query.split(',').map((x) => x.trim()).filter(Boolean)
    if (commaParts.length > 1) {
      const withoutFirst = commaParts.slice(1).join(', ')
      push(withoutFirst)
      push(withoutFirst.replace(/(\d)\s*\/\s*([A-Za-z0-9])/g, '$1$2'))
      push(withoutFirst.replace(/\//g, ' '))
    }

    return candidates
  })()

  try {
    for (const candidate of normalizedQueries) {
      const nominatimEndpoint = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(candidate)}`
      const nominatimResponse = await fetch(nominatimEndpoint, {
        method: 'GET',
        headers: {
          'user-agent': 'Boozer/1.0 (+maps-parser)',
          accept: 'application/json',
        },
        cache: 'no-store',
      })

      if (nominatimResponse.ok) {
        const nominatimData = await nominatimResponse.json() as Array<{ lat?: string; lon?: string }>
        const nominatimFirst = nominatimData?.[0]
        if (nominatimFirst?.lat && nominatimFirst?.lon) {
          const parsed = tryParseCoordinates(`${nominatimFirst.lat},${nominatimFirst.lon}`)
          if (parsed) return parsed
        }
      }

      // Secondary fallback for addresses that Nominatim does not match as-is.
      const photonEndpoint = `https://photon.komoot.io/api/?limit=1&q=${encodeURIComponent(candidate)}`
      const photonResponse = await fetch(photonEndpoint, {
        method: 'GET',
        headers: {
          'user-agent': 'Boozer/1.0 (+maps-parser)',
          accept: 'application/json',
        },
        cache: 'no-store',
      })

      if (!photonResponse.ok) continue
      const photonData = await photonResponse.json() as {
        features?: Array<{ geometry?: { coordinates?: [number, number] } }>
      }
      const coords = photonData.features?.[0]?.geometry?.coordinates
      if (!coords || coords.length < 2) continue

      const [lon, lat] = coords
      const parsed = tryParseCoordinates(`${lat},${lon}`)
      if (parsed) return parsed
    }

    return null
  } catch {
    return null
  }
}

export async function parseGoogleMapsUrl(rawUrl: string): Promise<ActionResult<ParsedCoordinates>> {
  const trimmed = rawUrl.trim()
  if (!trimmed) return { success: false, error: 'URL is empty' }

  const urlCandidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  const directParsed = extractCoordinatesFromUrl(urlCandidate)
  if (directParsed) {
    return {
      success: true,
      data: {
        ...directParsed,
        resolved_url: urlCandidate,
      },
    }
  }

  let parsedUrl: URL
  try {
    parsedUrl = new URL(urlCandidate)
  } catch {
    return { success: false, error: 'Invalid URL format' }
  }

  const isShortMapsLink = parsedUrl.hostname === 'maps.app.goo.gl' || parsedUrl.hostname === 'goo.gl'
  if (!isShortMapsLink) {
    return { success: false, error: 'Could not detect coordinates in this URL' }
  }

  try {
    const response = await fetch(urlCandidate, {
      method: 'GET',
      redirect: 'follow',
      headers: { 'user-agent': 'Boozer/1.0 (+maps-parser)' },
      cache: 'no-store',
    })

    const resolvedUrl = response.url || urlCandidate
    const resolvedParsed = extractCoordinatesFromUrl(resolvedUrl)
    const geocodedParsed = resolvedParsed ?? await geocodeFromMapsQuery(resolvedUrl)
    if (!geocodedParsed) {
      return {
        success: false,
        error: 'Could not extract coordinates from the resolved Google Maps link',
      }
    }

    return {
      success: true,
      data: {
        ...geocodedParsed,
        resolved_url: resolvedUrl,
      },
    }
  } catch {
    return {
      success: false,
      error: 'Failed to resolve the Google Maps short URL',
    }
  }
}

export async function createStore(
  name: string,
  geo_lat?: number | null,
  geo_lng?: number | null
): Promise<ActionResult<Store>> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const trimmedName = name.trim()
  if (!trimmedName) {
    return { success: false, error: 'Store name is required.' }
  }

  // Check for duplicate store name (case-insensitive)
  const { count } = await db
    .from('stores')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .ilike('name', trimmedName)

  if (count && count > 0) {
    return { success: false, error: 'A store with this name already exists.' }
  }

  const { data, error } = await db
    .from('stores')
    .insert({ user_id: user.id, name: trimmedName, geo_lat: geo_lat ?? null, geo_lng: geo_lng ?? null })
    .select()
    .single()

  if (error) return { success: false, error: error.message }
  revalidatePath(ROUTES.stores)
  revalidatePath(ROUTES.home)
  return { success: true, data }
}

export async function updateStore(
  id: string,
  updates: Partial<Pick<Store, 'name' | 'geo_lat' | 'geo_lng'>>,
  expectedUpdatedAt?: string,
): Promise<ActionResult<Store>> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  let query = db
    .from('stores')
    .update(updates)
    .eq('id', id)
    .eq('user_id', user.id)
  if (expectedUpdatedAt) query = query.eq('updated_at', expectedUpdatedAt)
  const { data, error } = await query
    .select()
    .maybeSingle()

  if (error) return { success: false, error: error.message }
  if (!data) return { success: false, error: 'This store changed or was deleted elsewhere. Copy your edits before reloading.' }
  revalidatePath(ROUTES.stores)
  revalidatePath(route.storeDetail(id))
  revalidatePath(ROUTES.home)
  return { success: true, data }
}

export async function deleteStore(id: string): Promise<ActionResult> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  // Check for purchases at this store
  const { count, error: countError } = await db
    .from('purchases')
    .select('id', { count: 'exact', head: true })
    .eq('store_id', id)

  if (countError) return { success: false, error: countError.message }

  if (count && count > 0) {
    return {
      success: false,
      error: `Cannot delete: this store has ${count} purchase(s). Reassign them first.`,
    }
  }

  const { error } = await db
    .from('stores')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) {
    const isReferenceError = error.message.toLowerCase().includes('foreign key')
      || error.message.toLowerCase().includes('violates')
      || error.message.toLowerCase().includes('constraint')
    if (isReferenceError) {
      return {
        success: false,
        error: 'Cannot delete: this store is still referenced by purchases. Reassign those purchases first.',
      }
    }
    return { success: false, error: error.message }
  }
  revalidatePath(ROUTES.stores)
  revalidatePath(ROUTES.home)
  return { success: true, data: undefined }
}
