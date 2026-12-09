import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, expect, it } from 'vitest'

const script = resolve('scripts/neon-backup-crypt.mjs')
const dirs: string[] = []
const key = randomBytes(32).toString('base64url')

function directory() {
  const dir = mkdtempSync(join(tmpdir(), 'boozer-crypt-test-'))
  dirs.push(dir)
  return dir
}

function run(mode: string, input: string, output: string, backupKey = key) {
  const result = spawnSync(process.execPath, [script, mode, input, output], {
    env: { ...process.env, BOOZER_BACKUP_KEY: backupKey },
    encoding: 'utf8',
    timeout: 15_000,
  })
  if (result.error) throw result.error
  return result
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

it('encrypts and verifies an archive round trip', () => {
  const dir = directory()
  const input = join(dir, 'archive.tar')
  const encrypted = join(dir, 'archive.enc')
  const restored = join(dir, 'restored.tar')
  const content = randomBytes(1024 * 1024)
  writeFileSync(input, content)

  expect(run('encrypt', input, encrypted).status).toBe(0)
  expect(readFileSync(encrypted).includes(content)).toBe(false)
  expect(run('decrypt', encrypted, restored).status).toBe(0)
  expect(readFileSync(restored)).toEqual(content)
}, 30_000)

it('rejects a wrong key or modified ciphertext without retaining plaintext', () => {
  const dir = directory()
  const input = join(dir, 'archive.tar')
  const encrypted = join(dir, 'archive.enc')
  const restored = join(dir, 'restored.tar')
  writeFileSync(input, 'private fixture')
  expect(run('encrypt', input, encrypted).status).toBe(0)

  expect(run('decrypt', encrypted, restored, randomBytes(32).toString('base64url')).status).not.toBe(0)
  expect(existsSync(restored)).toBe(false)
  const damaged = readFileSync(encrypted)
  damaged[damaged.length - 1] ^= 1
  writeFileSync(encrypted, damaged)
  expect(run('decrypt', encrypted, restored).status).not.toBe(0)
  expect(existsSync(restored)).toBe(false)
}, 30_000)

it('never overwrites an existing output or accepts a weak key', () => {
  const dir = directory()
  const input = join(dir, 'archive.tar')
  const output = join(dir, 'existing.enc')
  writeFileSync(input, 'private fixture')
  writeFileSync(output, 'keep')

  expect(run('encrypt', input, output).status).not.toBe(0)
  expect(readFileSync(output, 'utf8')).toBe('keep')
  expect(run('encrypt', input, join(dir, 'weak.enc'), 'short').status).not.toBe(0)
  expect(existsSync(join(dir, 'weak.enc'))).toBe(false)
}, 30_000)

it('round-trips an empty file and rejects a truncated archive', () => {
  const dir = directory()
  const input = join(dir, 'empty.tar')
  const encrypted = join(dir, 'empty.enc')
  const restored = join(dir, 'restored.tar')
  writeFileSync(input, '')

  expect(run('encrypt', input, encrypted).status).toBe(0)
  expect(run('decrypt', encrypted, restored).status).toBe(0)
  expect(readFileSync(restored)).toHaveLength(0)
  writeFileSync(encrypted, readFileSync(encrypted).subarray(0, 10))
  const truncatedOutput = join(dir, 'truncated.tar')
  expect(run('decrypt', encrypted, truncatedOutput).status).not.toBe(0)
  expect(existsSync(truncatedOutput)).toBe(false)
}, 30_000)
