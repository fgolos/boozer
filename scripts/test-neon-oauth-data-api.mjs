import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'

const branch = process.env.BOOZER_TEST_BRANCH
const clientId = process.env.BOOZER_TEST_CLIENT_ID
const host = process.env.PGHOST
const project = 'red-flower-26241035'
const resource = 'https://oauth-fixture.example.invalid/mcp'
const callback = 'http://localhost:3435/callback'
const origin = 'http://localhost:3000'

if (!/^br-[a-z0-9-]+$/.test(branch ?? '') ||
    ['br-soft-water-bg6s59qi', 'br-withered-boat-bg1x1qu8'].includes(branch) ||
    !/^[a-zA-Z0-9_-]+$/.test(clientId ?? '') ||
    !/^ep-[a-z0-9-]+\.c-[0-9]+\.[a-z0-9-]+\.aws\.neon\.tech$/.test(host ?? '') ||
    /-pooler\.c-/.test(host) ||
    process.env.PGUSER !== 'neondb_owner' || process.env.PGDATABASE !== 'neondb' ||
    process.env.PGPORT !== '5432' || process.env.PGSSLMODE !== 'require' ||
    !process.env.PGPASSWORD || process.env.PGHOSTADDR || process.env.PGSERVICE || process.env.PGOPTIONS) {
  throw new Error('An isolated Neon test branch and unpooled administrative connection are required')
}

function sql(query) {
  const result = spawnSync('psql', ['-X', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=terse'], {
    input: query,
    encoding: 'utf8',
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`Synthetic SQL failed: ${result.stderr.trim()}`)
  return result.stdout.trim()
}

if (sql("select current_setting('neon.project_id')||'|'||current_setting('neon.branch_id')||'|'||current_database()") !== `${project}|${branch}|neondb`) {
  throw new Error('Synthetic database identity mismatch')
}

const auth = `https://${host.replace('.c-', '.neonauth.c-')}/neondb/auth`
const api = `https://${host.replace('.c-', '.apirest.c-')}/neondb/rest/v1`
const email = `oauth-rls-${randomBytes(8).toString('hex')}@example.invalid`
const password = `Fixture9!${randomBytes(24).toString('base64url')}`
const itemId = randomUUID()
let userId

async function json(response, operation) {
  if (!response.ok) throw new Error(`${operation} failed with HTTP ${response.status}`)
  return response.json()
}

function claims(token) {
  const parts = token.split('.')
  if (parts.length !== 3) throw new Error('Expected a JWT')
  return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
}

async function apiRequest(token, method, suffix, body) {
  return fetch(`${api}${suffix}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}

try {
  const signupResponse = await fetch(`${auth}/sign-up/email`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, name: 'Synthetic OAuth RLS fixture' }),
  })
  const signup = await json(signupResponse, 'Synthetic sign-up')
  const candidateUserId = signup.user?.id
  if (typeof candidateUserId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(candidateUserId)) {
    throw new Error('Synthetic sign-up did not return a UUID')
  }
  userId = candidateUserId
  const cookie = signupResponse.headers.getSetCookie().map(value => value.split(';', 1)[0]).join('; ')
  if (!cookie) throw new Error('Synthetic sign-up returned no session cookie')
  sql(`insert into public.profiles(id) values ('${userId}');
       insert into public.items(id,user_id,name,category) values ('${itemId}','${userId}','Synthetic OAuth item','Test');`)

  const sessionResult = await json(await fetch(`${auth}/token`, { headers: { Origin: origin, Cookie: cookie } }), 'Session JWT')
  if (typeof sessionResult.token !== 'string') throw new Error('Session JWT missing')
  const sessionToken = sessionResult.token
  const sessionAudience = claims(sessionToken).aud
  console.log(`Synthetic session JWT audience: ${JSON.stringify(sessionAudience ?? '(missing)')}`)
  const own = await json(await apiRequest(sessionToken, 'GET', `/items?id=eq.${itemId}&select=id,name`), 'Owner Data API read')
  if (own.length !== 1 || own[0].name !== 'Synthetic OAuth item') throw new Error('Owner could not read fixture')
  const ownerUpdate = await json(await apiRequest(sessionToken, 'PATCH', `/items?id=eq.${itemId}`, { name: 'Owner update' }), 'Owner Data API update')
  if (ownerUpdate.length !== 1 || ownerUpdate[0].name !== 'Owner update') throw new Error('Owner update failed')

  async function oauthToken(audience) {
    const verifier = randomBytes(32).toString('base64url')
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    const state = randomBytes(16).toString('base64url')
    const query = new URLSearchParams({
      response_type: 'code', client_id: clientId, redirect_uri: callback, scope: 'openid email',
      resource: audience, code_challenge: challenge, code_challenge_method: 'S256', state,
    })
    const response = await fetch(`${auth}/oauth2/authorize?${query}`, {
      headers: { Origin: origin, Cookie: cookie },
      redirect: 'manual',
    })
    let locationValue = response.headers.get('location')
    if (response.status === 200) {
      const result = await response.json()
      if (result.redirect && typeof result.url === 'string') locationValue = result.url
      else throw new Error(`OAuth authorization returned an unexpected JSON response (${Object.keys(result).join(',')})`)
    } else if (response.status !== 302) {
      throw new Error(`OAuth authorization returned HTTP ${response.status}`)
    }
    if (!locationValue) throw new Error('OAuth authorization returned no redirect')
    const location = new URL(locationValue)
    if (`${location.origin}${location.pathname}` !== callback || location.searchParams.get('state') !== state ||
        !location.searchParams.get('code')) {
      throw new Error('OAuth authorization did not return the expected callback')
    }
    const tokenResponse = await fetch(`${auth}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code', client_id: clientId, redirect_uri: callback,
        code: location.searchParams.get('code'), code_verifier: verifier, resource: audience,
      }),
    })
    const token = (await json(tokenResponse, 'OAuth token exchange')).access_token
    if (typeof token !== 'string') throw new Error('OAuth access token missing')
    const payload = claims(token)
    if (payload.client_id !== clientId || payload.sub !== userId ||
        !(Array.isArray(payload.aud) ? payload.aud : [payload.aud]).includes(audience)) {
      throw new Error('OAuth token claims did not match the synthetic client')
    }
    return { token, role: typeof payload.role === 'string' ? payload.role : '(missing)' }
  }

  for (const audience of [resource, api]) {
    const { token, role } = await oauthToken(audience)
    const read = await apiRequest(token, 'GET', `/items?id=eq.${itemId}&select=id,name`)
    let readCode = ''
    if (read.ok) {
      const rows = await read.json()
      if (!Array.isArray(rows) || rows.length !== 0) throw new Error('OAuth token read protected data')
    } else if (![401, 403].includes(read.status)) {
      throw new Error(`OAuth Data API read returned unexpected HTTP ${read.status}`)
    } else {
      const error = await read.json()
      const message = typeof error.message === 'string' ? error.message.toLowerCase() : ''
      const categories = ['signature', 'algorithm', 'audience', 'issuer', 'expired', 'key', 'role']
        .filter(category => message.includes(category))
      readCode = `${typeof error.code === 'string' ? error.code : '(no code)'}${categories.length ? `:${categories.join(',')}` : ''}`
    }
    const update = await apiRequest(token, 'PATCH', `/items?id=eq.${itemId}`, { name: 'Forbidden OAuth update' })
    if (update.ok) {
      const body = await update.text()
      const rows = body ? JSON.parse(body) : []
      if (!Array.isArray(rows) || rows.length !== 0) throw new Error('OAuth token updated protected data')
    } else if (![401, 403].includes(update.status)) {
      throw new Error(`OAuth Data API update returned unexpected HTTP ${update.status}`)
    }
    const insert = await apiRequest(token, 'POST', '/items', {
      id: randomUUID(), user_id: userId, name: 'Forbidden OAuth insert', category: 'Test',
    })
    if (insert.ok || ![401, 403].includes(insert.status)) {
      throw new Error(`OAuth Data API insert was not denied (HTTP ${insert.status})`)
    }
    const remove = await apiRequest(token, 'DELETE', `/items?id=eq.${itemId}`)
    if (remove.ok) {
      const body = await remove.text()
      const rows = body ? JSON.parse(body) : []
      if (!Array.isArray(rows) || rows.length !== 0) throw new Error('OAuth token deleted protected data')
    } else if (![401, 403].includes(remove.status)) {
      throw new Error(`OAuth Data API delete returned unexpected HTTP ${remove.status}`)
    }
    console.log(`PASS: ${audience === resource ? 'MCP' : 'Data API'} audience denied direct OAuth CRUD (HTTP ${read.status}/${update.status}/${insert.status}/${remove.status}; read code ${readCode}; role ${role}).`)
  }

  const finalRows = await json(await apiRequest(sessionToken, 'GET', `/items?id=eq.${itemId}&select=id,name`), 'Final owner Data API read')
  if (finalRows.length !== 1 || finalRows[0].name !== 'Owner update') throw new Error('OAuth request changed the fixture')
  console.log('PASS: ordinary owner session can read and update its own fixture.')
} finally {
  if (userId) {
    sql(`do $$ begin
      if current_setting('neon.project_id') <> '${project}' or current_setting('neon.branch_id') <> '${branch}' then
        raise exception 'Incorrect cleanup branch';
      end if;
      delete from neon_auth."user" where id = '${userId}' and email = '${email}';
    end $$;`)
  }
}
