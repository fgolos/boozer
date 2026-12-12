import { createClient, getUser } from '@/lib/neon/server'
import { parseDataRevision } from '@/lib/data-revision'

export const dynamic = 'force-dynamic'

const headers = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  'Pragma': 'no-cache',
  'Expires': '0',
  'Content-Type': 'application/json',
}

export async function GET() {
  const user = await getUser()
  if (!user) {
    return Response.json({ error: 'Not authenticated' }, { status: 401, headers })
  }

  const db = await createClient()
  const { data, error } = await db.rpc('get_data_revision', {})
  if (error) {
    console.error('Data revision query failed', error)
    return Response.json({ error: 'Unable to read data revision' }, { status: 500, headers })
  }

  const revision = parseDataRevision(data)
  if (revision === null) {
    console.error('Data revision query returned an invalid result')
    return Response.json({ error: 'Invalid data revision' }, { status: 500, headers })
  }

  return Response.json({ revision }, { status: 200, headers })
}
