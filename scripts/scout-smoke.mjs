#!/usr/bin/env node
// Manual Scout live smoke checks: `npm run scout:smoke` (all sources) or `npm run scout:smoke -- --source balticxl`.
// Translates --source into SMOKE_SOURCE and runs the Vitest smoke config, forwarding other arguments.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const forwarded = []
let source

for (let i = 0; i < args.length; i++) {
  const arg = args[i]
  if (arg === '--source') {
    source = args[++i]
    if (!source || source.startsWith('-')) fail('--source needs a source id, e.g. --source balticxl')
  } else if (arg.startsWith('--source=')) {
    source = arg.slice('--source='.length)
  } else {
    forwarded.push(arg)
  }
}

function fail(message) {
  console.error(`scout:smoke: ${message}`)
  process.exit(2)
}

if (source !== undefined) {
  // The approved catalogue covers every registered source, so it doubles as the list of valid ids
  // (the health check itself also rejects ids missing from the source registry).
  const catalogue = JSON.parse(readFileSync(path.join(root, 'tests/scout/live/canaries.json'), 'utf8'))
  const ids = [...new Set(catalogue.controls.map((c) => c.sourceId))]
  if (!ids.includes(source)) fail(`unknown source "${source}". Valid sources: ${ids.join(', ')}`)
}

const vitest = path.join(root, 'node_modules', 'vitest', 'vitest.mjs')
const summaryFile = path.join(os.tmpdir(), `scout-smoke-${process.pid}.txt`)
rmSync(summaryFile, { force: true })
const result = spawnSync(process.execPath, [vitest, 'run', '--config', 'vitest.scout-smoke.config.ts', ...forwarded], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, SMOKE_SUMMARY_FILE: summaryFile, ...(source ? { SMOKE_SOURCE: source } : {}) },
})
if (result.error) fail(result.error.message)
if (existsSync(summaryFile)) {
  console.log(`\n${readFileSync(summaryFile, 'utf8')}`)
  rmSync(summaryFile, { force: true })
}
process.exit(result.status ?? 1)
