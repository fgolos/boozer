export const DEV_DATA_API_URL = 'https://ep-plain-credit-bgvmb85k.apirest.c-9.eu-central-1.aws.neon.tech/neondb/rest/v1'

export function requireDataApiUrl(url: string | undefined, vercelEnv: string | undefined, nodeEnv: string | undefined): string {
  if (!url) throw new Error('Neon Data API is not configured')
  if ((vercelEnv === 'preview' || (nodeEnv === 'production' && vercelEnv !== 'production')) && url !== DEV_DATA_API_URL) {
    throw new Error('Non-production deployment must use the DEV Neon Data API')
  }
  return url
}
