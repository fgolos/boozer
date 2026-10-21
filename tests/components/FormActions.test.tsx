import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormActions from '@/components/FormActions'

describe('FormActions', () => {
  it.each([false, true])('submits the parent form with sticky=%s', async (sticky) => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    const { container } = render(
      <form onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}>
        <FormActions
          submitLabel="Save purchase"
          submittingLabel="Saving..."
          saving={false}
          sticky={sticky}
        />
      </form>
    )

    expect(container.querySelector('.fixed') !== null).toBe(sticky)
    await user.click(screen.getByRole('button', { name: 'Save purchase' }))
    expect(onSubmit).toHaveBeenCalledOnce()
  })

  it('disables Save and shows progress while saving', () => {
    render(
      <FormActions
        submitLabel="Save changes"
        submittingLabel="Saving..."
        saving
        sticky
      />
    )

    const button = screen.getByRole('button', { name: 'Saving...' })
    expect(button.hasAttribute('disabled')).toBe(true)
  })

  it('runs Delete without submitting the form and shows its busy state', async () => {
    const user = userEvent.setup()
    const onDelete = vi.fn()
    const onSubmit = vi.fn()
    const props = {
      submitLabel: 'Save changes',
      submittingLabel: 'Saving...',
      saving: false,
      sticky: true,
      secondaryAction: {
        label: 'Delete',
        busyLabel: 'Deleting...',
        busy: false,
        onClick: onDelete,
      },
    }
    const { rerender } = render(
      <form onSubmit={onSubmit}>
        <FormActions {...props} />
      </form>
    )

    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onDelete).toHaveBeenCalledOnce()
    expect(onSubmit).not.toHaveBeenCalled()

    rerender(
      <form onSubmit={onSubmit}>
        <FormActions {...props} secondaryAction={{ ...props.secondaryAction, busy: true }} />
      </form>
    )

    const button = screen.getByRole('button', { name: 'Deleting...' })
    expect(button.hasAttribute('disabled')).toBe(true)
    await user.click(button)
    expect(onDelete).toHaveBeenCalledOnce()
  })
})
