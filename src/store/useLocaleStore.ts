import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Locale = 'en' | 'it'

export interface LocaleState {
  locale: Locale
  setLocale: (locale: Locale) => void
  toggleLocale: () => void
}

function readLegacyLanguage(): Locale {
  try {
    if (typeof localStorage === 'undefined') return 'en'
    const raw = localStorage.getItem('neon-reliquary-language')
    if (!raw) return 'en'
    const parsed = JSON.parse(raw) as { state?: { language?: string } }
    return parsed?.state?.language === 'it' ? 'it' : 'en'
  } catch {
    return 'en'
  }
}

function syncDocumentLang(locale: Locale) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale
  }
}

export const useLocaleStore = create<LocaleState>()(
  persist(
    (set): LocaleState => ({
      locale: readLegacyLanguage(),
      setLocale: (locale: Locale) => {
        syncDocumentLang(locale)
        set({ locale })
      },
      toggleLocale: () => {
        set((state) => {
          const next: Locale = state.locale === 'en' ? 'it' : 'en'
          syncDocumentLang(next)
          return { locale: next }
        })
      },
    }),
    {
      name: 'neon-reliquary-locale',
      onRehydrateStorage: () => (state) => {
        if (state?.locale) syncDocumentLang(state.locale)
      },
    }
  )
)
