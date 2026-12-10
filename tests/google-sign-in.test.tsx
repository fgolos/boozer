import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LoginPage from '@/app/login/page'

const { signInSocial } = vi.hoisted(() => ({
  signInSocial: vi.fn(),
}))

vi.mock('@/lib/neon/client', () => ({
  authClient: { signIn: { social: signInSocial } },
}))

describe('Boozer login', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    window.history.replaceState({}, '', '/login')
  })
  afterEach(cleanup)

  it('starts Google OAuth with a local callback', async () => {
    signInSocial.mockResolvedValue({ error: null })
    render(<LoginPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }))
    await waitFor(() => expect(signInSocial).toHaveBeenCalledWith({
      provider: 'google',
      callbackURL: `${window.location.origin}/`,
    }))
    expect(screen.queryByLabelText('Email address')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Send magic link' })).toBeNull()
  })

  it('preserves a purchase destination for Google', async () => {
    const next = '/purchases/12345678-1234-1234-1234-123456789abc/edit'
    window.history.replaceState({}, '', '/login?next=' + encodeURIComponent(next))
    const expected = new URL(next, window.location.origin)
    signInSocial.mockResolvedValue({ error: null })
    render(<LoginPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }))
    await waitFor(() => expect(signInSocial).toHaveBeenCalledWith({ provider: 'google', callbackURL: expected.toString() }))
  })

  it('shows an OAuth error and allows retrying', async () => {
    signInSocial.mockResolvedValue({ error: { message: 'Provider unavailable' } })
    render(<LoginPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Provider unavailable')
    expect((screen.getByRole('button', { name: 'Continue with Google' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('shows an error and allows retrying when Google sign-in fails unexpectedly', async () => {
    signInSocial.mockRejectedValue(new Error('Network unavailable'))
    render(<LoginPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Google sign-in failed')
    expect((screen.getByRole('button', { name: 'Continue with Google' }) as HTMLButtonElement).disabled).toBe(false)
  })
})
