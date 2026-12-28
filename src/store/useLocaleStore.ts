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

export const useLocaleStore = create<LocaleState>()(
  persist(
    (set): LocaleState => ({
      locale: readLegacyLanguage(),
      setLocale: (locale: Locale) => {
        set({ locale })
      },
      toggleLocale: () => {
        set((state) => ({
          locale: state.locale === 'en' ? 'it' : 'en',
        }))
      },
    }),
    {
      name: 'neon-reliquary-locale',
    }
  )
)
