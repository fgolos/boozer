/**
 * Boozer import script — reads sample-data.csv and inserts into Supabase.
 *
 * Usage:
 *   SUPABASE_SERVICE_ROLE_KEY=<key> NEXT_PUBLIC_SUPABASE_URL=<url> npx ts-node --esm scripts/import-excel.ts
 *
 * Requires:
 *   npm install -D ts-node @types/node csv-parse
 *
 * The CSV must have headers:
 *   store_name, raw_name, purchased_at, quantity, unit_volume_ml, unit_price_eur, notes
 */

import fs from 'fs'
import path from 'path'
import { createClient } from '@supabase/supabase-js'
import { parse } from 'csv-parse/sync'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!
const USER_ID = process.env.IMPORT_USER_ID! // The UUID of the user to import for

if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !USER_ID) {
  console.error(
    'Missing env vars: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, IMPORT_USER_ID'
  )
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

type Row = {
  store_name: string
  raw_name: string
  purchased_at: string
  quantity: string
  unit_volume_ml: string
  unit_price_eur: string
  notes: string
}

async function run() {
  const csvPath = path.join(process.cwd(), 'scripts', 'sample-data.csv')
  const content = fs.readFileSync(csvPath, 'utf-8')
  const rows: Row[] = parse(content, { columns: true, skip_empty_lines: true })

  const storeCache: Record<string, string> = {}

  for (const row of rows) {
    // Upsert store
    if (!storeCache[row.store_name]) {
      const { data: existing } = await supabase
        .from('stores')
        .select('id')
        .eq('user_id', USER_ID)
        .eq('name', row.store_name)
        .single()

      if (existing) {
        storeCache[row.store_name] = existing.id
      } else {
        const { data, error } = await supabase
          .from('stores')
          .insert({ user_id: USER_ID, name: row.store_name })
          .select('id')
          .single()
        if (error) { console.error('Store insert error:', error.message); continue }
        storeCache[row.store_name] = data.id
      }
    }

    const store_id = storeCache[row.store_name]

    const { error } = await supabase.from('purchases').insert({
      user_id: USER_ID,
      store_id,
      raw_name: row.raw_name,
      purchased_at: row.purchased_at,
      quantity: parseInt(row.quantity) || 1,
      unit_volume_ml: row.unit_volume_ml ? parseInt(row.unit_volume_ml) : null,
      unit_price_eur: parseFloat(row.unit_price_eur),
      notes: row.notes || null,
    })

    if (error) {
      console.error(`Purchase insert error for "${row.raw_name}":`, error.message)
    } else {
      console.log(`✅ Imported: ${row.raw_name}`)
    }
  }

  console.log('\nImport complete.')
}

run().catch(console.error)
