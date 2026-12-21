export const DEV_DATA_API_URL = 'https://ep-plain-credit-bgvmb85k.apirest.c-9.eu-central-1.aws.neon.tech/neondb/rest/v1'

export function requireConsistentEnvironment(vercelEnv: string | undefined, nodeEnv: string | undefined): void {
  if ((vercelEnv !== undefined && !['production', 'preview', 'development'].includes(vercelEnv)) ||
      (nodeEnv !== undefined && !['production', 'development', 'test'].includes(nodeEnv)) ||
      ((vercelEnv === 'production' || vercelEnv === 'preview') && nodeEnv !== 'production') ||
      (vercelEnv === 'development' && nodeEnv !== 'development')) {
    throw new Error('Vercel and Node environments are inconsistent')
  }
}

export function requireDataApiUrl(url: string | undefined, vercelEnv: string | undefined, nodeEnv: string | undefined): string {
  requireConsistentEnvironment(vercelEnv, nodeEnv)
  if (!url) throw new Error('Neon Data API is not configured')
  if ((vercelEnv === 'preview' || (nodeEnv === 'production' && vercelEnv !== 'production')) && url !== DEV_DATA_API_URL) {
    throw new Error('Non-production deployment must use the DEV Neon Data API')
  }
  return url
}
