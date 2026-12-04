import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LoginPage from '@/app/login/page'

const { signInWithOAuth, signInWithOtp } = vi.hoisted(() => ({
  signInWithOAuth: vi.fn(),
  signInWithOtp: vi.fn(),
}))

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { signInWithOAuth, signInWithOtp } }),
}))

describe('Boozer login', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    window.history.replaceState({}, '', '/login')
  })
  afterEach(cleanup)

  it('starts Google OAuth using the existing app callback', async () => {
    signInWithOAuth.mockResolvedValue({ error: null })
    render(<LoginPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }))
    await waitFor(() => expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    }))
    expect(signInWithOtp).not.toHaveBeenCalled()
  })

  it('preserves a purchase destination for Google and email', async () => {
    const next = '/purchases/12345678-1234-1234-1234-123456789abc/edit'
    window.history.replaceState({}, '', '/login?next=' + encodeURIComponent(next))
    const expected = new URL('/auth/callback', window.location.origin)
    expected.searchParams.set('next', next)
    signInWithOAuth.mockResolvedValue({ error: null })
    signInWithOtp.mockResolvedValue({ error: null })
    render(<LoginPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }))
    await waitFor(() => expect(signInWithOAuth).toHaveBeenCalledWith({ provider: 'google', options: { redirectTo: expected.toString() } }))
  })

  it('preserves a purchase destination for magic link', async () => {
    const next = '/purchases/12345678-1234-1234-1234-123456789abc/edit'
    window.history.replaceState({}, '', '/login?next=' + encodeURIComponent(next))
    const expected = new URL('/auth/callback', window.location.origin)
    expected.searchParams.set('next', next)
    signInWithOtp.mockResolvedValue({ error: null })
    render(<LoginPage />)
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'test@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send magic link' }))
    await waitFor(() => expect(signInWithOtp).toHaveBeenCalledWith({ email: 'test@example.com', options: { emailRedirectTo: expected.toString() } }))
  })

  it('shows an OAuth error and restores both login options', async () => {
    signInWithOAuth.mockResolvedValue({ error: { message: 'Provider unavailable' } })
    render(<LoginPage />)
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'test@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Provider unavailable')
    expect((screen.getByRole('button', { name: 'Continue with Google' }) as HTMLButtonElement).disabled).toBe(false)
    expect((screen.getByRole('button', { name: 'Send magic link' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('preserves email magic link sign-in', async () => {
    signInWithOtp.mockResolvedValue({ error: null })
    render(<LoginPage />)
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'test@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send magic link' }))
    await waitFor(() => expect(signInWithOtp).toHaveBeenCalledWith({
      email: 'test@example.com',
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    }))
    expect(await screen.findByText('Check your email')).toBeTruthy()
    expect(signInWithOAuth).not.toHaveBeenCalled()
  })
})
