import type React from 'react'
import { useTranslation } from '../../../i18n'

interface MasterPasscodeGateProps {
  passcodeInput: string
  gmAuthError: string | null
  onPasscodeChange: (value: string) => void
  onSubmit: (e: React.FormEvent) => void
}

export function MasterPasscodeGate({
  passcodeInput,
  gmAuthError,
  onPasscodeChange,
  onSubmit,
}: MasterPasscodeGateProps) {
  const { t } = useTranslation()

  return (
    <div className="min-h-screen bg-surface text-on-surface dark flex items-center justify-center p-6">
      <form
        onSubmit={onSubmit}
        data-testid="gm-passcode-form"
        className="w-full max-w-sm rounded-2xl bg-surface-container/90 backdrop-blur-xl border border-white/10 p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-center gap-2 text-secondary">
          <span aria-hidden="true" className="material-symbols-outlined text-2xl">lock</span>
          <h1 className="font-headline text-base font-bold uppercase tracking-wider">
            {t('battlemap.gmPasscodeTitle')}
          </h1>
        </div>
        <p className="text-xs text-tertiary">{t('battlemap.gmPasscodeHint')}</p>
        <input
          type="password"
          aria-label={t('battlemap.gmPasscodePlaceholder')}
          value={passcodeInput}
          onChange={(e) => onPasscodeChange(e.target.value)}
          placeholder={t('battlemap.gmPasscodePlaceholder')}
          data-testid="gm-passcode-input"
          autoFocus
          className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-sm text-on-surface focus:outline-none focus:border-primary/60"
        />
        {gmAuthError && (
          <p className="text-xs text-error font-medium">{t('battlemap.gmPasscodeInvalid')}</p>
        )}
        <button
          type="submit"
          data-testid="gm-passcode-submit"
          className="w-full py-2 rounded-xl bg-primary/20 border border-primary/50 text-primary font-label text-xs font-bold uppercase tracking-wider hover:bg-primary/30 transition-colors cursor-pointer"
        >
          {t('battlemap.gmPasscodeSubmit')}
        </button>
      </form>
    </div>
  )
}
