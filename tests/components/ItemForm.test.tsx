import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ItemForm from '@/components/ItemForm'
import type { ActionResult, Item } from '@/lib/types'

// Mock the CategoryTypeaheadInput component
vi.mock('@/components/CategoryTypeaheadInput', () => ({
  default: function MockCategoryTypeaheadInput({
    value,
    onChange,
    placeholder,
  }: {
    value: string
    onChange: (value: string) => void
    placeholder: string
  }) {
    return (
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        data-testid="category-input"
      />
    )
  },
}))

// Mock ErrorAlert component
vi.mock('@/components/ErrorAlert', () => ({
  default: function MockErrorAlert({ message }: { message: string }) {
    return <div data-testid="error-alert">{message}</div>
  },
}))

// Mock FormActions component
vi.mock('@/components/FormActions', () => ({
  default: function MockFormActions({
    submitLabel,
    saving,
    cancelHref,
  }: {
    submitLabel: string
    submittingLabel: string
    saving: boolean
    cancelHref: string
  }) {
    return (
      <>
        <button type="submit" disabled={saving} data-testid="submit-button">
          {submitLabel}
        </button>
        <a href={cancelHref}>Cancel</a>
      </>
    )
  },
}))

describe('ItemForm', () => {
  const mockItem: Item = {
    id: '1',
    user_id: 'user-1',
    name: 'Test Item',
    category: 'Test Category',
    manufacturer_url: null,
    diffords_url: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }

  const mockOnSubmit = vi.fn<
    (values: { name: string; category: string }) => Promise<ActionResult<Item>>
  >(() =>
    Promise.resolve({
      success: true,
      data: mockItem,
    })
  )

  const mockOnSuccess = vi.fn()

  it('passes the return destination to its actions', () => {
    render(<ItemForm submitLabel="Save" submittingLabel="Saving" onSubmit={mockOnSubmit} cancelHref="/purchases?q=wine" />)
    expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe('/purchases?q=wine')
  })

  describe('Form Validation', () => {
    it('rejects empty item name', async () => {
      const user = userEvent.setup()
      render(
        <ItemForm
          submitLabel="Create"
          submittingLabel="Creating..."
          onSubmit={mockOnSubmit}
          onSuccess={mockOnSuccess}
        />
      )

      const categoryInput = screen.getByTestId('category-input')
      const submitButton = screen.getByTestId('submit-button')

      // Fill category but leave name empty
      await user.type(categoryInput, 'Whiskey')
      await user.click(submitButton)

      // Should show validation error
      const errorAlert = screen.getByTestId('error-alert')
      expect(errorAlert.textContent).toContain('Item name is required.')

      // Should not call onSubmit
      expect(mockOnSubmit).not.toHaveBeenCalled()
    })

    it('rejects empty category', async () => {
      const user = userEvent.setup()
      render(
        <ItemForm
          submitLabel="Create"
          submittingLabel="Creating..."
          onSubmit={mockOnSubmit}
          onSuccess={mockOnSuccess}
        />
      )

      const nameInputs = screen.getAllByRole('textbox')
      const nameInput = nameInputs[0] // First textbox is name input
      const submitButton = screen.getByTestId('submit-button')

      // Fill name but leave category empty
      await user.type(nameInput, 'Jameson')
      await user.click(submitButton)

      // Should show validation error
      const errorAlert = screen.getByTestId('error-alert')
      expect(errorAlert.textContent).toContain('Category is required.')

      // Should not call onSubmit
      expect(mockOnSubmit).not.toHaveBeenCalled()
    })

    it('rejects whitespace-only name', async () => {
      const user = userEvent.setup()
      render(
        <ItemForm
          submitLabel="Create"
          submittingLabel="Creating..."
          onSubmit={mockOnSubmit}
          onSuccess={mockOnSuccess}
        />
      )

      const nameInputs = screen.getAllByRole('textbox')
      const nameInput = nameInputs[0] // First textbox is name input
      const categoryInput = screen.getByTestId('category-input')
      const submitButton = screen.getByTestId('submit-button')

      // Fill with only whitespace
      await user.type(nameInput, '   ')
      await user.type(categoryInput, 'Whiskey')
      await user.click(submitButton)

      // Should show validation error
      const errorAlert = screen.getByTestId('error-alert')
      expect(errorAlert.textContent).toContain('Item name is required.')

      // Should not call onSubmit
      expect(mockOnSubmit).not.toHaveBeenCalled()
    })

    it('rejects whitespace-only category', async () => {
      const user = userEvent.setup()
      render(
        <ItemForm
          submitLabel="Create"
          submittingLabel="Creating..."
          onSubmit={mockOnSubmit}
          onSuccess={mockOnSuccess}
        />
      )

      const nameInputs = screen.getAllByRole('textbox')
      const nameInput = nameInputs[0] // First textbox is name input
      const categoryInput = screen.getByTestId('category-input')
      const submitButton = screen.getByTestId('submit-button')

      // Fill with only whitespace in category
      await user.type(nameInput, 'Jameson')
      await user.type(categoryInput, '   ')
      await user.click(submitButton)

      // Should show validation error
      const errorAlert = screen.getByTestId('error-alert')
      expect(errorAlert.textContent).toContain('Category is required.')

      // Should not call onSubmit
      expect(mockOnSubmit).not.toHaveBeenCalled()
    })
  })

  describe('Successful submission', () => {
    it('submits form when name and category are provided', async () => {
      const user = userEvent.setup()
      mockOnSubmit.mockClear()
      mockOnSuccess.mockClear()

      render(
        <ItemForm
          submitLabel="Create"
          submittingLabel="Creating..."
          onSubmit={mockOnSubmit}
          onSuccess={mockOnSuccess}
        />
      )

      const nameInputs = screen.getAllByRole('textbox')
      const nameInput = nameInputs[0] // First textbox is name input
      const categoryInput = screen.getByTestId('category-input')
      const submitButton = screen.getByTestId('submit-button')

      // Fill form
      await user.type(nameInput, 'Jameson')
      await user.type(categoryInput, 'Whiskey')
      await user.click(submitButton)

      // Should call onSubmit with trimmed values
      await waitFor(() => {
        expect(mockOnSubmit).toHaveBeenCalledWith({
          name: 'Jameson',
          category: 'Whiskey',
          manufacturer_url: null,
          diffords_url: null,
        })
      })

      // Should call onSuccess with returned data
      await waitFor(() => {
        expect(mockOnSuccess).toHaveBeenCalledWith(mockItem)
      })
    })

    it('trims whitespace from name and category', async () => {
      const user = userEvent.setup()
      mockOnSubmit.mockClear()
      mockOnSuccess.mockClear()

      render(
        <ItemForm
          submitLabel="Create"
          submittingLabel="Creating..."
          onSubmit={mockOnSubmit}
          onSuccess={mockOnSuccess}
        />
      )

      const nameInputs = screen.getAllByRole('textbox')
      const nameInput = nameInputs[0] // First textbox is name input
      const categoryInput = screen.getByTestId('category-input')
      const submitButton = screen.getByTestId('submit-button')

      // Fill form with leading/trailing whitespace
      await user.type(nameInput, '  Jameson  ')
      await user.type(categoryInput, '  Whiskey  ')
      await user.click(submitButton)

      // Should call onSubmit with trimmed values
      await waitFor(() => {
        expect(mockOnSubmit).toHaveBeenCalledWith({
          name: 'Jameson',
          category: 'Whiskey',
          manufacturer_url: null,
          diffords_url: null,
        })
      })
    })

    it('handles server-side validation errors', async () => {
      const user = userEvent.setup()
      mockOnSubmit.mockClear()
      mockOnSuccess.mockClear()

      const serverError = 'Item already exists'
      mockOnSubmit.mockResolvedValueOnce({
        success: false,
        error: serverError,
      })

      render(
        <ItemForm
          submitLabel="Create"
          submittingLabel="Creating..."
          onSubmit={mockOnSubmit}
          onSuccess={mockOnSuccess}
        />
      )

      const nameInputs = screen.getAllByRole('textbox')
      const nameInput = nameInputs[0] // First textbox is name input
      const categoryInput = screen.getByTestId('category-input')
      const submitButton = screen.getByTestId('submit-button')

      // Fill form
      await user.type(nameInput, 'Jameson')
      await user.type(categoryInput, 'Whiskey')
      await user.click(submitButton)

      // Should display server error
      await waitFor(() => {
        const errorAlert = screen.getByTestId('error-alert')
        expect(errorAlert.textContent).toContain(serverError)
      })

      // Should not call onSuccess
      expect(mockOnSuccess).not.toHaveBeenCalled()
    })
  })

  it('submits direct item links and rejects other Difford pages', async () => {
    const user = userEvent.setup()
    mockOnSubmit.mockClear()
    render(<ItemForm initialValues={{ name: 'Jameson', category: 'Whiskey' }}
      submitLabel="Save" submittingLabel="Saving" onSubmit={mockOnSubmit} />)
    const manufacturer = screen.getByLabelText('Manufacturer URL')
    const diffords = screen.getByLabelText("Difford's Guide URL")
    await user.type(manufacturer, 'https://example.com/products/jameson')
    await user.type(diffords, 'https://example.com/product')
    await user.click(screen.getByTestId('submit-button'))
    expect(mockOnSubmit).not.toHaveBeenCalled()
    await user.clear(diffords)
    await user.type(diffords, 'https://www.diffordsguide.com/beer-wine-spirits/123/example')
    await user.click(screen.getByTestId('submit-button'))
    await waitFor(() => expect(mockOnSubmit).toHaveBeenCalledWith({
      name: 'Jameson', category: 'Whiskey',
      manufacturer_url: 'https://example.com/products/jameson',
      diffords_url: 'https://www.diffordsguide.com/beer-wine-spirits/123/example',
    }))
  })

  it('renders the current URL domain inside each input and updates links as URLs change', async () => {
    const user = userEvent.setup()
    render(<ItemForm initialValues={{
      name: 'Jameson', category: 'Whiskey',
      manufacturer_url: 'https://www.example.com/products/jameson',
      diffords_url: 'https://www.diffordsguide.com/beer-wine-spirits/123/example',
    }} submitLabel="Save" submittingLabel="Saving" onSubmit={mockOnSubmit} />)

    const manufacturer = screen.getByLabelText('Manufacturer URL')
    const diffords = screen.getByLabelText("Difford's Guide URL")
    const makerLink = screen.getByRole('link', { name: 'example.com' })
    const diffordsLink = screen.getByRole('link', { name: 'diffordsguide.com' })
    expect(makerLink.parentElement).toBe(manufacturer.parentElement)
    expect(diffordsLink.parentElement).toBe(diffords.parentElement)
    expect(makerLink.classList.contains('ml-auto')).toBe(true)
    expect(makerLink.classList.contains('shrink-0')).toBe(true)
    expect(manufacturer.classList.contains('min-w-0')).toBe(true)
    expect(manufacturer.classList.contains('truncate')).toBe(true)
    expect(manufacturer.classList.contains('focus:text-clip')).toBe(true)
    expect((manufacturer as HTMLInputElement).value).toBe('https://www.example.com/products/jameson')
    expect((diffords as HTMLInputElement).value).toBe('https://www.diffordsguide.com/beer-wine-spirits/123/example')
    expect(makerLink.getAttribute('href')).toBe('https://www.example.com/products/jameson')
    expect(diffordsLink.getAttribute('target')).toBe('_blank')
    expect(diffordsLink.getAttribute('rel')).toBe('noopener noreferrer')

    await user.clear(manufacturer)
    expect(screen.queryByRole('link', { name: 'example.com' })).toBeNull()
    await user.type(manufacturer, 'https://new.example/product')
    expect(screen.getByRole('link', { name: 'new.example' }).getAttribute('href')).toBe('https://new.example/product')

    await user.clear(diffords)
    await user.type(diffords, 'not-a-url')
    expect(screen.queryByRole('link', { name: 'diffordsguide.com' })).toBeNull()
  })

  describe('Initial values', () => {
    it('populates form with initial values', () => {
      render(
        <ItemForm
          initialValues={{
            name: 'Jameson',
            category: 'Whiskey',
          }}
          submitLabel="Update"
          submittingLabel="Updating..."
          onSubmit={mockOnSubmit}
          onSuccess={mockOnSuccess}
        />
      )

      const nameInputs = screen.getAllByRole('textbox')
      const nameInput = nameInputs[0] as HTMLInputElement
      const categoryInput = screen.getByTestId('category-input') as HTMLInputElement

      expect(nameInput.value).toBe('Jameson')
      expect(categoryInput.value).toBe('Whiskey')
    })
  })
})
