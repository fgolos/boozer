import { createClient, getUser } from '@/lib/neon/server'
import { parseScoutSearchParams, ScoutRequestError, streamScoutSearch } from '@/lib/scout/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// Sources run in parallel; SmartAkcija gets 20 s for paced proxy requests, leaving room for cold starts.
export const maxDuration = 30

const noStore = {
  'Cache-Control': 'private, no-store, no-cache, must-revalidate, max-age=0',
  'Pragma': 'no-cache',
  'Expires': '0',
}

// Only the owner, identified by the verified owner profile, may trigger retailer requests or read cached results.
async function authorize(): Promise<Response | null> {
  const user = await getUser()
  if (!user) return Response.json({ error: 'Not authenticated' }, { status: 401, headers: noStore })
  const db = await createClient()
  const { data, error } = await db.from('profiles').select('id').eq('id', user.id).maybeSingle()
  if (error) {
    console.error('Scout owner check failed', error)
    return Response.json({ error: 'Unable to verify access' }, { status: 500, headers: noStore })
  }
  if (!data) return Response.json({ error: 'Forbidden' }, { status: 403, headers: noStore })
  return null
}

export async function GET(request: Request) {
  const denied = await authorize()
  if (denied) return denied

  let search
  try {
    search = parseScoutSearchParams(new URL(request.url).searchParams)
  } catch (err) {
    if (err instanceof ScoutRequestError) return Response.json({ error: err.message }, { status: 400, headers: noStore })
    throw err
  }

  const events = streamScoutSearch(search)
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await events.next()
      if (done) controller.close()
      else controller.enqueue(encoder.encode(JSON.stringify(value) + '\n'))
    },
    async cancel() {
      await events.return(undefined)
    },
  })

  return new Response(stream, {
    headers: { ...noStore, 'Content-Type': 'application/x-ndjson; charset=utf-8' },
  })
}
