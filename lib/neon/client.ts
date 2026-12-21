'use client'

import { createAuthClient } from '@neon/auth/next'
import { createClient as createNeonClient } from '@neon/neon-js'
import { requireDataApiUrl } from './data-api'

export const authClient = createAuthClient()

export function createClient() {
  const url = requireDataApiUrl(process.env.NEXT_PUBLIC_NEON_DATA_API_URL, process.env.NEXT_PUBLIC_VERCEL_ENV, process.env.NODE_ENV)

  return createNeonClient({
    dataApi: {
      url,
      getToken: async () => {
        const { data, error } = await authClient.token()
        if (error) throw new Error(`Neon token request failed: ${error.message}`)
        return data?.token ?? null
      },
    },
  })
}
