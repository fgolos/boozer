import { createClient as createNeonClient } from '@neon/neon-js'
import { cookies } from 'next/headers'
import { getNeonAuth } from './auth-server'
import { requireDataApiUrl } from './data-api'

export async function getUser() {
  // Let Next.js mark this route dynamic before the Auth SDK reads cookies.
  await cookies()
  const { data, error } = await getNeonAuth().getSession()
  if (error) throw new Error(`Neon session failed: ${error.message}`)
  return data?.user ?? null
}

export function createClient() {
  const url = requireDataApiUrl(process.env.NEON_DATA_API_URL, process.env.VERCEL_ENV, process.env.NODE_ENV)

  return createNeonClient({
    dataApi: {
      url,
      getToken: async () => {
        const requestToken = getNeonAuth().token
        if (typeof requestToken !== 'function') throw new Error('Neon token API is unavailable')
        const result: unknown = await requestToken()
        if (!result || typeof result !== 'object' || !('data' in result)) {
          throw new Error('Neon token request failed')
        }
        const data = result.data
        if (!data || typeof data !== 'object' || !('token' in data) || typeof data.token !== 'string') {
          throw new Error('Neon token request returned no token')
        }
        return data.token
      },
    },
  })
}
