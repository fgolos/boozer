'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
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
    if (!resolvedParsed) {
      return {
        success: false,
        error: 'Could not extract coordinates from the resolved Google Maps link',
      }
    }

    return {
      success: true,
      data: {
        ...resolvedParsed,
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
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data, error } = await supabase
    .from('stores')
    .insert({ user_id: user.id, name, geo_lat: geo_lat ?? null, geo_lng: geo_lng ?? null })
    .select()
    .single()

  if (error) return { success: false, error: error.message }
  revalidatePath(ROUTES.stores)
  revalidatePath(ROUTES.home)
  return { success: true, data }
}

export async function updateStore(
  id: string,
  updates: Partial<Pick<Store, 'name' | 'geo_lat' | 'geo_lng'>>
): Promise<ActionResult<Store>> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data, error } = await supabase
    .from('stores')
    .update(updates)
    .eq('id', id)
    .eq('user_id', user.id)
    .select()
    .single()

  if (error) return { success: false, error: error.message }
  revalidatePath(ROUTES.stores)
  revalidatePath(route.storeDetail(id))
  revalidatePath(ROUTES.home)
  return { success: true, data }
}

export async function deleteStore(id: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  // Check for purchases at this store
  const { count, error: countError } = await supabase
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

  const { error } = await supabase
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
