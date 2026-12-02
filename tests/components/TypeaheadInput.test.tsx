import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TypeaheadInput from '@/components/TypeaheadInput'

describe('TypeaheadInput inline accessory', () => {
  const scrollIntoView = vi.fn()
  const originalScroll = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')

  beforeEach(() => {
    scrollIntoView.mockClear()
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, writable: true, value: scrollIntoView })
  })

  afterEach(() => {
    if (originalScroll) Object.defineProperty(Element.prototype, 'scrollIntoView', originalScroll)
    else Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  it('keeps status links beside the input and dropdown selection working', async () => {
    const user = userEvent.setup()
    const select = vi.fn()
    render(<TypeaheadInput value="A very long item name" onChange={vi.fn()}
      options={['Option one']} getOptionKey={(x) => x} renderOption={(x) => x}
      onSelect={select} onSearch={vi.fn()} statusText="Fruit Liqueur" statusLink="/items/123" />)
    const input = screen.getByRole('combobox')
    const status = screen.getByRole('link', { name: 'Fruit Liqueur' })
    expect(status.parentElement).toBe(input.parentElement)
    expect(status.getAttribute('href')).toBe('/items/123')
    expect(input.classList.contains('min-w-0')).toBe(true)
    await user.click(input)
    await user.keyboard('{ArrowDown}')
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
    await user.keyboard('{Enter}')
    expect(select).toHaveBeenCalledWith('Option one')
    expect(screen.queryByRole('listbox')).toBeNull()
  })
})
