import { useState, useEffect, useRef } from 'react'
import { useDiceStore } from '../../store/useDiceStore'
import { useChatStore } from '../../store/useChatStore'
import { useCharacterStore } from '../../store/useCharacterStore'
import { useSyncStore } from '../../store/useSyncStore'
import { useSheetQueueStore } from '../../store/useSheetQueueStore'
import { syncSessionsNow } from '../../lib/session-sync'
import { SheetUploadForm } from '../sheets/SheetUploadForm'
import { SheetQueueList } from '../sheets/SheetQueueList'
import { LanguageToggle } from './LanguageToggle'
import { useTranslation } from '../../i18n'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import type { DiceType } from '../../types/dice'

const DICE_TYPES: DiceType[] = [4, 6, 8, 10, 12, 20, 100]

interface SettingsPanelProps {
  isOpen: boolean
  onClose: () => void
  initialTab?: 'tools' | 'sheets'
}

export function SettingsPanel({ isOpen, onClose, initialTab = 'tools' }: SettingsPanelProps) {
  const { t, locale } = useTranslation()
  const language = locale
  const { history, clearHistory, openRoll } = useDiceStore()
  const clearChat = useChatStore((s) => s.clearChat)
  const chats = useChatStore((s) => s.chats)
  const activeCharacterId = useCharacterStore((s) => s.activeCharacterId)
  const activeChar = useCharacterStore((s) => s.activeCharacter())
  const syncStatus = useSyncStore((s) => s.status)
  const lastSyncedAt = useSyncStore((s) => s.lastSyncedAt)
  const chatCount = activeCharacterId ? (chats[activeCharacterId]?.length ?? 0) : 0

  const newSheetsCount = useSheetQueueStore((s) => s.newCount())
  const fetchSheets = useSheetQueueStore((s) => s.fetchSheets)

  const [activeTab, setActiveTab] = useState<'tools' | 'sheets'>(initialTab)
  const [sheetSubView, setSheetSubView] = useState<'queue' | 'upload'>('queue')

  const [diceType, setDiceType] = useState<DiceType>(20)
  const [diceCount, setDiceCount] = useState(1)
  const [modifier, setModifier] = useState(0)
  const [rollLabel, setRollLabel] = useState('')
  const panelRef = useRef<HTMLDivElement>(null)
  useFocusTrap(panelRef, isOpen)

  useEffect(() => {
    if (isOpen) {
      void fetchSheets()
    }
  }, [isOpen, fetchSheets])

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  return (
    <>
      {/* Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-sm"
          onClick={onClose}
        />
      )}

      {/* Slide-in panel — z-[75] renders cleanly above sticky TopBar and BottomNav on mobile & desktop */}
      <div
        ref={panelRef}
        role={isOpen ? 'dialog' : undefined}
        aria-modal={isOpen ? true : undefined}
        aria-label={t('settings.title')}
        aria-hidden={!isOpen}
        className={`fixed top-0 right-0 bottom-0 z-[75] w-full max-w-sm sm:max-w-md bg-surface-container/98 backdrop-blur-xl border-l border-white/15 flex flex-col transition duration-300 ${
          isOpen ? 'visible pointer-events-auto' : 'invisible pointer-events-none'
        }`}
        style={{
          transform: isOpen ? 'translateX(0)' : 'translateX(100%)',
          boxShadow: isOpen ? '-10px 0 40px rgba(0,0,0,0.8), -4px 0 30px -10px rgba(0,240,255,0.15)' : 'none',
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 flex-shrink-0 bg-surface-container-high/40">
          <div className="flex items-center gap-2">
            <h2 className="font-headline text-secondary text-sm uppercase tracking-widest neon-glow-accent font-bold">
              {t('settings.title')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-white/10 text-tertiary hover:text-white hover:bg-white/10 hover:border-white/20 transition-colors cursor-pointer"
            aria-label={t('settings.close')}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-xl">close</span>
          </button>
        </div>

        {/* Tab switcher: Tools vs Sheet Queue */}
        <div className="px-6 py-3 border-b border-white/10 flex items-center gap-2 bg-surface-container/50 flex-shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('tools')}
            className={`flex-1 py-2 px-3 rounded-xl font-label text-xs uppercase tracking-wider font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'tools'
                ? 'bg-primary/20 text-primary border border-primary/40 shadow-[0_0_12px_rgba(0,240,255,0.2)]'
                : 'text-tertiary hover:text-white bg-surface-container-high/40 border border-white/5'
            }`}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-sm">casino</span>
            <span>{t('settings.tools')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('sheets')}
            className={`flex-1 py-2 px-3 rounded-xl font-label text-xs uppercase tracking-wider font-bold transition flex items-center justify-center gap-1.5 cursor-pointer relative ${
              activeTab === 'sheets'
                ? 'bg-primary/20 text-primary border border-primary/40 shadow-[0_0_12px_rgba(0,240,255,0.2)]'
                : 'text-tertiary hover:text-white bg-surface-container-high/40 border border-white/5'
            }`}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-sm">folder_shared</span>
            <span>{t('settings.sheetQueue')}</span>
            {newSheetsCount > 0 && (
              <span
                data-testid="settings-sheets-badge"
                className="ml-1 px-1.5 py-0.5 rounded-full bg-primary text-black font-label text-[10px] font-black"
              >
                {newSheetsCount}
              </span>
            )}
          </button>
        </div>

        {/* Tab Content */}
        {activeTab === 'sheets' ? (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Sub-view toggle: Archive vs Upload */}
            <div className="px-6 py-3 flex items-center gap-2 border-b border-white/5 bg-surface-container-high/20 flex-shrink-0">
              <button
                type="button"
                onClick={() => setSheetSubView('queue')}
                className={`flex-1 py-1.5 px-2 rounded-lg font-label text-[11px] uppercase tracking-wider font-semibold transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                  sheetSubView === 'queue'
                    ? 'bg-white/10 text-white border border-white/20'
                    : 'text-tertiary hover:text-white'
                }`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-xs">inventory_2</span>
                <span>{t('settings.queueArchive')}</span>
              </button>

              <button
                type="button"
                onClick={() => setSheetSubView('upload')}
                className={`flex-1 py-1.5 px-2 rounded-lg font-label text-[11px] uppercase tracking-wider font-semibold transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                  sheetSubView === 'upload'
                    ? 'bg-primary/15 text-primary border border-primary/30'
                    : 'text-tertiary hover:text-white'
                }`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-xs">upload_file</span>
                <span>{t('settings.uploadNewSheet')}</span>
              </button>
            </div>

            {/* Scrollable sheet body */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {sheetSubView === 'queue' ? (
                <SheetQueueList />
              ) : (
                <SheetUploadForm onSuccess={() => setSheetSubView('queue')} />
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto">
            {/* Language Selector */}
            <div className="px-6 py-4 border-b border-white/10 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-label text-xs text-secondary uppercase tracking-widest block font-bold">
                    {t('settings.language')}
                  </span>
                  <span className="font-label text-[10px] text-tertiary/70 mt-0.5 block">
                    {t('settings.languageDesc')}
                  </span>
                </div>
              </div>
              <LanguageToggle variant="full" />
            </div>
            {/* Freeform Dice Roller */}
            <div className="px-6 py-4 border-b border-white/10 space-y-3">
              <span className="font-label text-xs text-tertiary uppercase tracking-widest">{t('settings.customRoll')}</span>
              <div className="flex flex-wrap gap-1.5">
                {DICE_TYPES.map((d) => (
                  <button
                    type="button"
                    key={d}
                    onClick={() => setDiceType(d)}
                    aria-pressed={diceType === d}
                    className={`px-2.5 py-1 font-label text-[10px] uppercase tracking-widest rounded-lg transition-colors cursor-pointer ${
                      diceType === d
                        ? 'bg-primary text-black font-bold shadow-[0_0_10px_rgba(0,240,255,0.4)]'
                        : 'bg-surface-container-high text-tertiary hover:text-white hover:bg-surface-container-highest border border-white/5'
                    }`}
                  >
                    d{d}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setDiceCount((c) => Math.max(1, c - 1))}
                    aria-label={locale === 'it' ? 'Riduci numero dadi' : 'Decrease dice count'}
                    className="w-7 h-7 bg-surface-container-high text-tertiary hover:text-primary font-label text-sm rounded-md transition-colors flex items-center justify-center cursor-pointer"
                  >−</button>
                  <span className="font-label text-sm text-on-surface w-6 text-center">{diceCount}</span>
                  <button
                    type="button"
                    onClick={() => setDiceCount((c) => Math.min(10, c + 1))}
                    aria-label={locale === 'it' ? 'Aumenta numero dadi' : 'Increase dice count'}
                    className="w-7 h-7 bg-surface-container-high text-tertiary hover:text-primary font-label text-sm rounded-md transition-colors flex items-center justify-center cursor-pointer"
                  >+</button>
                </div>
                <span className="font-label text-xs text-tertiary">d{diceType}</span>
                <div className="flex items-center gap-1 ml-auto">
                  <button
                    type="button"
                    onClick={() => setModifier((m) => m - 1)}
                    aria-label={locale === 'it' ? 'Riduci modificatore' : 'Decrease modifier'}
                    className="w-7 h-7 bg-surface-container-high text-tertiary hover:text-primary font-label text-sm rounded-md transition-colors flex items-center justify-center cursor-pointer"
                  >−</button>
                  <span className="font-label text-sm text-on-surface w-10 text-center">
                    {modifier >= 0 ? `+${modifier}` : modifier}
                  </span>
                  <button
                    type="button"
                    onClick={() => setModifier((m) => m + 1)}
                    aria-label={locale === 'it' ? 'Aumenta modificatore' : 'Increase modifier'}
                    className="w-7 h-7 bg-surface-container-high text-tertiary hover:text-primary font-label text-sm rounded-md transition-colors flex items-center justify-center cursor-pointer"
                  >+</button>
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={rollLabel}
                  onChange={(e) => setRollLabel(e.target.value)}
                  aria-label={locale === 'it' ? 'Etichetta lancio (opzionale)' : 'Roll label (optional)'}
                  placeholder={locale === 'it' ? 'Etichetta (opzionale)' : 'Label (optional)'}
                  className="flex-1 bg-surface-container-high px-3 py-2 font-label text-xs text-on-surface placeholder:text-tertiary/50 rounded-xl border border-white/10 focus:border-primary/50 focus:outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => openRoll({
                    diceType,
                    count: diceCount,
                    modifier,
                    label: rollLabel.trim() || `${diceCount}d${diceType}${modifier !== 0 ? (modifier > 0 ? `+${modifier}` : modifier) : ''}`,
                  })}
                  className="px-4 py-2 bg-primary text-black font-bold font-label text-xs uppercase tracking-widest rounded-xl hover:shadow-[0_0_15px_rgba(0,240,255,0.4)] transition active:scale-95 cursor-pointer"
                >
                  Roll
                </button>
              </div>
            </div>

            {/* Cloud Persistence */}
            {syncStatus !== 'idle' && (
              <div className="px-6 py-4 flex items-center justify-between border-b border-white/10">
                <div>
                  <span className="font-label text-xs text-tertiary uppercase tracking-widest block">
                    {t('settings.syncCloud')}
                  </span>
                  <span className="font-label text-[10px] text-tertiary/70 mt-0.5 block">
                    {syncStatus === 'synced' && lastSyncedAt
                      ? `${t('settings.lastSynced')} ${new Date(lastSyncedAt).toLocaleTimeString(language === 'it' ? 'it-IT' : 'en-US', { hour: '2-digit', minute: '2-digit' })}`
                      : syncStatus === 'syncing' || syncStatus === 'loading'
                      ? t('settings.syncing')
                      : syncStatus === 'unconfigured'
                      ? (language === 'it' ? 'Solo locale (DATABASE_URL assente)' : 'Local only (DATABASE_URL missing)')
                      : (language === 'it' ? 'Offline — salvato in locale' : 'Offline — saved locally')}
                  </span>
                </div>
                {syncStatus !== 'unconfigured' && (
                  <button
                    type="button"
                    onClick={() => {
                      void syncSessionsNow()
                    }}
                    className="font-label text-[10px] uppercase tracking-widest text-primary hover:text-white transition-colors cursor-pointer"
                  >
                    {t('settings.syncNow')}
                  </button>
                )}
              </div>
            )}

            {/* Chat AI */}
            <div className="px-6 py-4 flex items-center justify-between border-b border-white/10">
              <span className="font-label text-xs text-tertiary uppercase tracking-widest">
                Chat AI ({chatCount})
              </span>
              {chatCount > 0 && activeCharacterId && (
                <button
                  onClick={() => clearChat(activeCharacterId)}
                  className="font-label text-[10px] uppercase tracking-widest text-tertiary hover:text-error transition-colors cursor-pointer"
                >
                  {language === 'it' ? 'Cancella' : 'Clear'}
                </button>
              )}
            </div>

            {/* Character Sheet PDF */}
            {activeChar?.pdfPath && (
              <div className="px-6 py-4 flex items-center justify-between border-b border-white/10">
                <span className="font-label text-xs text-tertiary uppercase tracking-widest">
                  Character Sheet
                </span>
                <button
                  onClick={() => window.open(activeChar.pdfPath, '_blank', 'noopener,noreferrer')}
                  className="flex items-center gap-1.5 font-label text-[10px] uppercase tracking-widest text-tertiary hover:text-primary transition-colors cursor-pointer"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-base">picture_as_pdf</span>
                  Open PDF
                </button>
              </div>
            )}

            {/* Roll History */}
            <div>
              <div className="px-6 py-4 flex items-center justify-between border-b border-white/10">
                <span className="font-label text-xs text-tertiary uppercase tracking-widest">
                  {t('settings.diceRollLog')} ({history.length})
                </span>
                {history.length > 0 && (
                  <button
                    onClick={clearHistory}
                    className="font-label text-[10px] uppercase tracking-widest text-tertiary hover:text-error transition-colors cursor-pointer"
                  >
                    {t('settings.clearRollHistory')}
                  </button>
                )}
              </div>

              {history.length === 0 ? (
                <div className="px-6 py-10 text-center">
                  <p className="font-label text-xs text-tertiary uppercase tracking-widest">{t('settings.noRolls')}</p>
                </div>
              ) : (
                <ul className="divide-y divide-white/5">
                  {history.map((roll) => (
                    <li key={roll.id} className="px-6 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-label text-xs text-on-surface truncate">{roll.label}</p>
                        <p className="font-label text-[10px] text-tertiary mt-0.5">{roll.formula}</p>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        {roll.isCriticalThreat && (
                          <span className="font-label text-[10px] uppercase tracking-widest text-secondary border border-secondary/50 bg-secondary/15 px-2 py-0.5 rounded-full font-bold">
                            CRIT
                          </span>
                        )}
                        <span
                          className="font-label text-2xl font-black"
                          style={{ color: roll.isCriticalThreat ? '#d946ef' : '#00f0ff' }}
                        >
                          {roll.total}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  )
}

