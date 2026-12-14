export const DATA_REVISION_POLL_MS = 30_000
export const DATA_REVISION_IDLE_MS = 5 * 60_000

type PollerOptions = {
  fetchRevision: (signal: AbortSignal) => Promise<number>
  onRevisionChange: () => void
  pollMs?: number
  idleMs?: number
  initialRevision?: number | null
  documentRef?: Document
  windowRef?: Window
}

export function createDataRevisionPoller({
  fetchRevision,
  onRevisionChange,
  pollMs = DATA_REVISION_POLL_MS,
  idleMs = DATA_REVISION_IDLE_MS,
  initialRevision = null,
  documentRef = document,
  windowRef = window,
}: PollerOptions) {
  let pollTimer: ReturnType<typeof setTimeout> | null = null
  let idleTimer: ReturnType<typeof setTimeout> | null = null
  let abortController: AbortController | null = null
  let generation = 0
  let stopped = false
  let idle = false
  let hidden = documentRef.visibilityState === 'hidden'
  let failureCount = 0
  let baseline: number | null = initialRevision

  const clearPollTimer = () => {
    if (pollTimer) {
      clearTimeout(pollTimer)
      pollTimer = null
    }
  }

  const clearIdleTimer = () => {
    if (idleTimer) {
      clearTimeout(idleTimer)
      idleTimer = null
    }
  }

  const stop = () => {
    stopped = true
    generation++
    clearPollTimer()
    clearIdleTimer()
    abortController?.abort()
  }

  const scheduleNext = (delay = pollMs) => {
    clearPollTimer()
    if (stopped || idle || hidden) return
    pollTimer = setTimeout(() => {
      pollTimer = null
      void check()
    }, delay)
  }

  const resetIdleTimer = () => {
    clearIdleTimer()
    if (stopped || hidden) return
    idleTimer = setTimeout(() => {
      idle = true
      clearPollTimer()
      idleTimer = null
      generation++
      abortController?.abort()
      abortController = null
    }, idleMs)
  }

  const check = async () => {
    if (stopped || idle || hidden || abortController) return

    clearPollTimer()
    const request = new AbortController()
    const requestGeneration = generation
    abortController = request
    try {
      const revision = await fetchRevision(request.signal)
      if (stopped || idle || hidden || requestGeneration !== generation) return
      if (baseline === null) {
        baseline = revision
        onRevisionChange()
      } else if (revision !== baseline) {
        baseline = revision
        onRevisionChange()
      }
      failureCount = 0
      scheduleNext()
    } catch (error) {
      if (stopped || idle || hidden || requestGeneration !== generation) return
      console.error('Unable to check for external changes', error)
      failureCount = Math.min(failureCount + 1, 4)
      scheduleNext(Math.min(pollMs * (2 ** failureCount), 240_000))
    } finally {
      if (abortController === request) abortController = null
    }
  }

  const resume = () => {
    if (stopped || hidden) return
    idle = false
    resetIdleTimer()
    void check()
  }

  const handleVisibility = () => {
    if (documentRef.visibilityState === 'hidden') {
      hidden = true
      generation++
      clearPollTimer()
      clearIdleTimer()
      abortController?.abort()
      abortController = null
      return
    }
    hidden = false
    resume()
  }

  const handleActivity = () => {
    if (hidden) return
    if (idle) {
      resume()
      return
    }
    resetIdleTimer()
  }

  const handleReconnect = () => {
    if (hidden) return
    resume()
  }

  const activityEvents = ['pointerdown', 'keydown', 'touchstart', 'focus', 'scroll', 'mousemove']
  activityEvents.forEach((eventName) => windowRef.addEventListener(eventName, handleActivity, { passive: true }))
  documentRef.addEventListener('visibilitychange', handleVisibility)
  windowRef.addEventListener('focus', handleReconnect)
  windowRef.addEventListener('pageshow', handleReconnect)
  windowRef.addEventListener('online', handleReconnect)

  resume()

  return () => {
    stop()
    activityEvents.forEach((eventName) => windowRef.removeEventListener(eventName, handleActivity))
    documentRef.removeEventListener('visibilitychange', handleVisibility)
    windowRef.removeEventListener('focus', handleReconnect)
    windowRef.removeEventListener('pageshow', handleReconnect)
    windowRef.removeEventListener('online', handleReconnect)
  }
}
