import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DataRevisionRefresh from '@/components/DataRevisionRefresh'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  createPoller: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => router,
}))
const router = { refresh: mocks.refresh }
vi.mock('@/lib/data-revision-poller', () => ({
  createDataRevisionPoller: mocks.createPoller,
}))

afterEach(() => {
  vi.clearAllMocks()
})

describe('DataRevisionRefresh', () => {
  it('defers route refresh while preserving an unsaved edit', async () => {
    let change!: () => void
    const stop = vi.fn()
    mocks.createPoller.mockImplementation((options: { onRevisionChange: () => void }) => {
      change = options.onRevisionChange
      return stop
    })
    const { unmount } = render(<>
      <DataRevisionRefresh initialRevision={1} />
      <form data-unsaved-edit="true"><input defaultValue="my draft" /></form>
    </>)
    const onRevision = vi.fn()
    window.addEventListener('boozer:data-revision', onRevision)
    act(() => change())
    expect(onRevision).toHaveBeenCalledOnce()
    expect(mocks.refresh).not.toHaveBeenCalled()
    expect(screen.getByDisplayValue('my draft')).toBeTruthy()
    expect(screen.getByRole('status')).toBeTruthy()

    act(() => screen.getByDisplayValue('my draft').closest('form')?.setAttribute('data-unsaved-edit', 'false'))
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledOnce())
    window.removeEventListener('boozer:data-revision', onRevision)
    unmount()
    expect(stop).toHaveBeenCalledOnce()
  })
})
