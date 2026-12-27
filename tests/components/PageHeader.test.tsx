import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PageHeader from '@/components/PageHeader'
import { ROUTES } from '@/lib/routes'

describe('PageHeader', () => {
  it.each([
    ['preview', 'dev', true],
    ['preview', 'feature/ui-foundation', false],
    ['production', 'dev', false],
  ])('renders the DEV badge only for the DEV branch deployment (%s, %s)', (environment, branch, visible) => {
    vi.stubEnv('VERCEL_ENV', environment)
    vi.stubEnv('VERCEL_GIT_COMMIT_REF', branch)
    try {
      render(<PageHeader title="Home" />)
      expect(Boolean(screen.queryByText('DEV'))).toBe(visible)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('opens the Account fallback by keyboard, retains POST and returns focus on Escape', async () => {
    const user = userEvent.setup()
    render(<PageHeader title="Catalog" email="test@example.org" />)
    const account = screen.getByRole('button', { name: 'Account' })
    account.focus()
    await user.keyboard('{Enter}')
    expect(account.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('test@example.org')).toBeTruthy()
    const signout = screen.getByText('Sign out')
    expect(signout.closest('form')?.getAttribute('action')).toBe(ROUTES.authSignout)
    expect(signout.closest('form')?.getAttribute('method')).toBe('POST')
    signout.focus()
    await user.keyboard('{Escape}')
    expect(document.activeElement).toBe(account)
    expect(account.getAttribute('aria-expanded')).not.toBe('true')
  })

  it('shows a contextual return action before the title', () => {
    render(<PageHeader title="Scout" back={<button type="button">‹ Home</button>} />)
    const back = screen.getByRole('button', { name: '‹ Home' })

    expect(back.compareDocumentPosition(screen.getByRole('heading', { name: 'Scout' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Scout' })).toBeNull()
  })
})
