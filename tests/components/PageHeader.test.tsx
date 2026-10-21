import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import PageHeader from '@/components/PageHeader'
import CancelLink from '@/components/CancelLink'
import { ROUTES } from '@/lib/routes'

describe('PageHeader', () => {
  it.each(['Home', 'Purchases', 'Stores', 'Items'])('renders %s without a redundant home link', (title) => {
    render(<PageHeader title={title} />)

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(title)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByRole('button', { name: 'Sign out' }).closest('form')?.getAttribute('action')).toBe(ROUTES.authSignout)
    expect(screen.getByRole('button', { name: 'Sign out' }).closest('form')?.getAttribute('method')).toBe('POST')
  })

  it('places Cancel before the title and sign-out action, outside the sign-out form', () => {
    render(
      <PageHeader
        title="Edit Purchase"
        leadingAction={<CancelLink href="/purchases?q=wine" />}
      />
    )

    const cancel = screen.getByRole('link', { name: 'Cancel' })
    const title = screen.getByRole('heading', { name: 'Edit Purchase' })
    const signout = screen.getByRole('button', { name: 'Sign out' })

    expect(cancel.getAttribute('href')).toBe('/purchases?q=wine')
    expect(cancel.closest('form')).toBeNull()
    expect(cancel.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(title.compareDocumentPosition(signout) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
