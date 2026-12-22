import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { fetchTextMock } = vi.hoisted(() => ({ fetchTextMock: vi.fn() }))

vi.mock('@/lib/scout/sources/http', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/scout/sources/http')>()
  return { ...actual, fetchText: fetchTextMock }
})

import { smartakcija } from '@/lib/scout/sources/smartakcija'

const fixture = (name: string) => readFileSync(path.join(__dirname, 'fixtures', name), 'utf8')

describe('SmartAkcija proxy requests', () => {
  afterEach(() => {
    vi.useRealTimers()
    fetchTextMock.mockReset()
  })

  it('uses the shared residential proxy and reports direct fallback', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T12:00:00.000Z'))
    fetchTextMock.mockImplementation(async (url, _signal, _accept, options) => {
      options.onFallback(new Error('HTTP 403'))
      return url.includes('?q=')
        ? fixture('smartakcija-search.html')
        : fixture('smartakcija-product.html')
    })

    const signal = new AbortController().signal
    const resultPromise = smartakcija.search('Aperol 700 ml', signal)
    await vi.advanceTimersByTimeAsync(1_500)
    const result = await resultPromise

    expect(fetchTextMock).toHaveBeenCalledTimes(2)
    expect(fetchTextMock).toHaveBeenNthCalledWith(
      1,
      'https://smartakcija.lt/?q=Aperol%20700%20ml',
      signal,
      'text/html',
      expect.objectContaining({ viaProxy: true, onFallback: expect.any(Function) }),
    )
    expect(fetchTextMock).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('https://smartakcija.lt/product/'),
      signal,
      'text/html',
      expect.objectContaining({ viaProxy: true, onFallback: expect.any(Function) }),
    )
    expect(result).toMatchObject({
      warning: 'Residential proxy failed (HTTP 403); used a direct connection instead.',
      offers: expect.arrayContaining([
        expect.objectContaining({ storeId: 'vynoteka' }),
        expect.objectContaining({ storeId: 'epromo' }),
      ]),
    })
  })

  it('does not request another product page after the source signal expires during throttling', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T12:00:00.000Z'))
    const controller = new AbortController()
    fetchTextMock.mockImplementation(async () => {
      controller.abort(new DOMException('Timed out', 'TimeoutError'))
      return fixture('smartakcija-search.html')
    })

    const resultPromise = smartakcija.search('Aperol', controller.signal)
    const expectTimeout = expect(resultPromise).rejects.toMatchObject({ name: 'TimeoutError' })
    await vi.advanceTimersByTimeAsync(1_500)

    await expectTimeout
    expect(fetchTextMock).toHaveBeenCalledTimes(1)
  })
})
