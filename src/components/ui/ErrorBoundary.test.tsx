// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ErrorBoundary } from './ErrorBoundary'
import { useLocaleStore } from '../../store/useLocaleStore'

function Crasher({ shouldCrash }: { shouldCrash: boolean }) {
  if (shouldCrash) {
    throw new Error('Boom test error')
  }
  return <div>Recovered content</div>
}

describe('ErrorBoundary', () => {
  beforeEach(() => {
    useLocaleStore.setState({ locale: 'en' })
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('renders fallback UI when a child throws and displays error message', () => {
    render(
      <ErrorBoundary>
        <Crasher shouldCrash={true} />
      </ErrorBoundary>
    )

    expect(screen.getByTestId('error-boundary-fallback')).toBeInTheDocument()
    expect(screen.getByText('Something went wrong')).toBeInTheDocument()
    expect(screen.getByText('Boom test error')).toBeInTheDocument()
  })

  it('recovers when Try Again is clicked and child stops throwing', () => {
    let crash = true
    function DynamicCrasher() {
      if (crash) throw new Error('Temp glitch')
      return <div>All good now</div>
    }

    render(
      <ErrorBoundary compact>
        <DynamicCrasher />
      </ErrorBoundary>
    )

    expect(screen.getByTestId('error-boundary-fallback')).toBeInTheDocument()
    crash = false
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
    expect(screen.getByText('All good now')).toBeInTheDocument()
  })

  it('renders Italian copy when locale is it', () => {
    useLocaleStore.setState({ locale: 'it' })
    render(
      <ErrorBoundary>
        <Crasher shouldCrash={true} />
      </ErrorBoundary>
    )

    expect(screen.getByText('Qualcosa è andato storto')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Riprova' })).toBeInTheDocument()
  })
})
