import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDataRevisionPoller } from '@/lib/data-revision-poller'

describe('createDataRevisionPoller', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('refreshes only when the revision changes', async () => {
    const fetchRevision = vi.fn()
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(2)
    const onRevisionChange = vi.fn()

    const cleanup = createDataRevisionPoller({
      fetchRevision,
      onRevisionChange,
      initialRevision: 1,
      pollMs: 30_000,
      idleMs: 300_000,
    })

    await vi.advanceTimersByTimeAsync(0)
    expect(fetchRevision).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(30_000)
    expect(fetchRevision).toHaveBeenCalledTimes(2)
    expect(onRevisionChange).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(30_000)
    expect(fetchRevision).toHaveBeenCalledTimes(3)
    expect(onRevisionChange).toHaveBeenCalledTimes(1)
    cleanup()
  })

  it('stops while hidden and checks immediately when restored', async () => {
    const fetchRevision = vi.fn().mockResolvedValue(1)
    let visibility = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility as DocumentVisibilityState)

    const cleanup = createDataRevisionPoller({
      fetchRevision,
      onRevisionChange: vi.fn(),
      pollMs: 30_000,
      idleMs: 300_000,
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchRevision).toHaveBeenCalledTimes(1)

    visibility = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(90_000)
    expect(fetchRevision).toHaveBeenCalledTimes(1)

    visibility = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchRevision).toHaveBeenCalledTimes(2)
    cleanup()
  })

  it('stops after inactivity and resumes immediately on activity', async () => {
    const fetchRevision = vi.fn().mockResolvedValue(1)
    const cleanup = createDataRevisionPoller({
      fetchRevision,
      onRevisionChange: vi.fn(),
      pollMs: 30_000,
      idleMs: 300_000,
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchRevision).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(299_000)
    const callsBeforeIdle = fetchRevision.mock.calls.length
    await vi.advanceTimersByTimeAsync(1_000)
    await vi.advanceTimersByTimeAsync(90_000)
    expect(fetchRevision).toHaveBeenCalledTimes(callsBeforeIdle)

    window.dispatchEvent(new Event('keydown'))
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchRevision).toHaveBeenCalledTimes(callsBeforeIdle + 1)
    cleanup()
  })

  it('backs off failed checks without overlapping requests', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchRevision = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(1)
    const cleanup = createDataRevisionPoller({
      fetchRevision,
      onRevisionChange: vi.fn(),
      pollMs: 30_000,
      idleMs: 300_000,
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchRevision).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(30_000)
    expect(fetchRevision).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(fetchRevision).toHaveBeenCalledTimes(2)
    cleanup()
  })

  it('ignores a late response from a hidden page after resuming', async () => {
    let visibility: DocumentVisibilityState = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
    let resolveOld!: (revision: number) => void
    const fetchRevision = vi.fn()
      .mockImplementationOnce(() => new Promise<number>((resolve) => { resolveOld = resolve }))
      .mockResolvedValue(2)
    const onRevisionChange = vi.fn()
    const cleanup = createDataRevisionPoller({ fetchRevision, onRevisionChange, initialRevision: 1 })

    visibility = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    visibility = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchRevision).toHaveBeenCalledTimes(2)
    expect(onRevisionChange).toHaveBeenCalledTimes(1)

    resolveOld(3)
    await vi.advanceTimersByTimeAsync(0)
    expect(onRevisionChange).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(onRevisionChange).toHaveBeenCalledTimes(1)
    cleanup()
  })

  it('checks again after an idle in-flight request is cancelled', async () => {
    const fetchRevision = vi.fn()
      .mockImplementationOnce(() => new Promise<number>(() => {}))
      .mockResolvedValue(2)
    const onRevisionChange = vi.fn()
    const cleanup = createDataRevisionPoller({ fetchRevision, onRevisionChange, initialRevision: 1 })
    await vi.advanceTimersByTimeAsync(300_000)
    window.dispatchEvent(new Event('keydown'))
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchRevision).toHaveBeenCalledTimes(2)
    expect(onRevisionChange).toHaveBeenCalledTimes(1)
    cleanup()
  })
})
