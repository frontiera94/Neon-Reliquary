// @vitest-environment jsdom
import { useRef, useState } from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { useFocusTrap } from './useFocusTrap'

function TestDialogHarness() {
  const [open, setOpen] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  useFocusTrap(dialogRef, open)

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open Dialog
      </button>
      {open && (
        <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Test Dialog">
          <button type="button">First</button>
          <button type="button">Middle</button>
          <button type="button" onClick={() => setOpen(false)}>
            Last
          </button>
        </div>
      )}
    </div>
  )
}

describe('useFocusTrap', () => {
  it('moves focus into dialog, wraps Tab and Shift+Tab, and restores focus on close', async () => {
    render(<TestDialogHarness />)

    const trigger = screen.getByRole('button', { name: 'Open Dialog' })
    trigger.focus()
    expect(document.activeElement).toBe(trigger)

    fireEvent.click(trigger)

    const first = screen.getByRole('button', { name: 'First' })
    const last = screen.getByRole('button', { name: 'Last' })

    await waitFor(() => {
      expect(document.activeElement).toBe(first)
    })

    // Shift+Tab from first wraps to last
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)

    // Tab from last wraps back to first
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: false })
    expect(document.activeElement).toBe(first)

    // Closing dialog restores focus to trigger button
    fireEvent.click(last)
    expect(document.activeElement).toBe(trigger)
  })
})
