import { Component, type ErrorInfo, type ReactNode } from 'react'
import { useLocaleStore } from '../../store/useLocaleStore'

interface ErrorBoundaryProps {
  children: ReactNode
  /** Compact variant used inside MainLayout so navigation remains accessible. */
  compact?: boolean
}

interface ErrorBoundaryState {
  hasError: boolean
  errorMessage: string | null
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected error',
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, info.componentStack)
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: null })
  }

  private handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload()
    }
  }

  private handleResetCache = () => {
    if (typeof window === 'undefined') return
    try {
      const keysToRemove: string[] = []
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i)
        if (key && key.startsWith('neon-')) {
          keysToRemove.push(key)
        }
      }
      for (const key of keysToRemove) {
        window.localStorage.removeItem(key)
      }
    } catch {
      // Ignore storage access errors
    }
    window.location.reload()
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    const locale = useLocaleStore.getState().locale
    const isIt = locale === 'it'
    const { compact = false } = this.props

    return (
      <div
        role="alert"
        data-testid="error-boundary-fallback"
        className={
          compact
            ? 'm-4 md:m-8 rounded-2xl border border-error/40 bg-surface-container/90 backdrop-blur-md p-6 md:p-8 text-center max-w-xl mx-auto space-y-4 shadow-2xl'
            : 'min-h-screen bg-surface text-on-surface flex items-center justify-center p-6'
        }
      >
        <div
          className={
            compact
              ? 'space-y-4'
              : 'w-full max-w-lg rounded-2xl border border-error/40 bg-surface-container/95 backdrop-blur-md p-8 text-center space-y-5 shadow-2xl'
          }
        >
          <span aria-hidden="true" className="material-symbols-outlined text-4xl text-error">error</span>
          <div className="space-y-1.5">
            <h2 className="font-headline text-xl font-bold uppercase tracking-wider text-white">
              {isIt ? 'Qualcosa è andato storto' : 'Something went wrong'}
            </h2>
            <p className="font-body text-sm text-on-surface-variant">
              {isIt
                ? 'Si è verificato un errore imprevisto. I tuoi dati locali non sono stati eliminati.'
                : 'An unexpected error occurred. Your local data has not been erased.'}
            </p>
            {this.state.errorMessage && (
              <p className="font-mono text-xs text-error/90 bg-error/10 border border-error/25 rounded-lg px-3 py-2 break-words mt-2">
                {this.state.errorMessage}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="px-4 py-2 rounded-xl bg-primary text-black font-label text-xs font-bold uppercase tracking-wider hover:shadow-[0_0_16px_rgba(0,240,255,0.4)] transition cursor-pointer"
            >
              {isIt ? 'Riprova' : 'Try Again'}
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-4 py-2 rounded-xl bg-surface-container-high border border-white/15 text-on-surface font-label text-xs font-bold uppercase tracking-wider hover:border-primary/40 transition-colors cursor-pointer"
            >
              {isIt ? 'Ricarica Pagina' : 'Reload Page'}
            </button>
            <button
              type="button"
              onClick={this.handleResetCache}
              className="px-4 py-2 rounded-xl bg-error/15 border border-error/40 text-error font-label text-xs font-bold uppercase tracking-wider hover:bg-error/25 transition-colors cursor-pointer"
            >
              {isIt ? 'Ripristina Cache Locale' : 'Reset Local Cache'}
            </button>
          </div>
        </div>
      </div>
    )
  }
}
