import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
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

  it.each(['Home', 'Purchases', 'Stores', 'Items'])('renders %s without a redundant home link', (title) => {
    render(<PageHeader title={title} />)

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(title)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByRole('button', { name: 'Sign out' }).closest('form')?.getAttribute('action')).toBe(ROUTES.authSignout)
    expect(screen.getByRole('button', { name: 'Sign out' }).closest('form')?.getAttribute('method')).toBe('POST')
  })

  it('places the title before the sign-out action', () => {
    render(<PageHeader title="Edit Purchase" />)
    const title = screen.getByRole('heading', { name: 'Edit Purchase' })
    const signout = screen.getByRole('button', { name: 'Sign out' })

    expect(title.compareDocumentPosition(signout) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('offers Scout beside Sign out only where requested, returning to the page', () => {
    render(<PageHeader title="Purchases" scout="/purchases" />)
    const scout = screen.getByRole('link', { name: 'Scout' })
    const signout = screen.getByRole('button', { name: 'Sign out' })

    expect(scout.getAttribute('href')).toBe('/scout?returnTo=%2Fpurchases')
    expect(scout.closest('form')).toBeNull()
    expect(scout.compareDocumentPosition(signout) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('shows a contextual return action before the title', () => {
    render(<PageHeader title="Scout" back={<button type="button">‹ Home</button>} />)
    const back = screen.getByRole('button', { name: '‹ Home' })

    expect(back.compareDocumentPosition(screen.getByRole('heading', { name: 'Scout' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Scout' })).toBeNull()
  })
})
