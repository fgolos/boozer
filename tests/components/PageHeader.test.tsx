import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import PageHeader from '@/components/PageHeader'
import { ROUTES } from '@/lib/routes'

describe('PageHeader', () => {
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

  it('offers Scout beside Sign out only where requested', () => {
    render(<PageHeader title="Home" scout />)
    const scout = screen.getByRole('link', { name: 'Scout' })
    const signout = screen.getByRole('button', { name: 'Sign out' })

    expect(scout.getAttribute('href')).toBe('/scout?returnTo=%2F')
    expect(scout.closest('form')).toBeNull()
    expect(scout.compareDocumentPosition(signout) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
