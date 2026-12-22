import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

export type CacheEntry<T> = { value: T; storedAt: string }

export interface Cache {
  get<T>(key: string, maxAgeMs: number): Promise<CacheEntry<T> | null>
  set<T>(key: string, value: T): Promise<void>
  clear(): Promise<void>
}

/** JSON-file cache. On Vercel it lives in the per-instance temp dir, so it's best-effort; swap for Redis/Supabase for a shared cache. */
export class FileCache implements Cache {
  constructor(private readonly dir: string) {}

  private file(key: string) {
    return path.join(this.dir, `${createHash('sha1').update(key).digest('hex')}.json`)
  }

  async get<T>(key: string, maxAgeMs: number): Promise<CacheEntry<T> | null> {
    try {
      const entry = JSON.parse(await readFile(this.file(key), 'utf8')) as CacheEntry<T>
      if (Date.now() - Date.parse(entry.storedAt) > maxAgeMs) return null
      return entry
    } catch {
      return null
    }
  }

  async set<T>(key: string, value: T): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    const entry: CacheEntry<T> = { value, storedAt: new Date().toISOString() }
    await writeFile(this.file(key), JSON.stringify(entry), 'utf8')
  }

  async clear(): Promise<void> {
    await rm(this.dir, { recursive: true, force: true })
  }
}

export function defaultCacheDir(): string {
  if (process.env.SCOUT_CACHE_DIR) return process.env.SCOUT_CACHE_DIR
  // Serverless filesystems are read-only except the temp dir.
  if (process.env.VERCEL) return path.join(os.tmpdir(), 'boozer-scout-cache')
  return path.join(process.cwd(), '.cache', 'scout')
}

export function cacheTtlMs(): number {
  const hours = Number(process.env.SCOUT_CACHE_TTL_HOURS ?? 12)
  return (Number.isFinite(hours) && hours > 0 ? hours : 12) * 3_600_000
}
