'use client'

import { createAuthClient } from '@neon/auth/next'
import { createClient as createNeonClient } from '@neon/neon-js'

export const authClient = createAuthClient()

export function createClient() {
  const url = process.env.NEXT_PUBLIC_NEON_DATA_API_URL
  if (!url) throw new Error('Neon Data API is not configured')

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
