import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCharacterStore } from '../../store/useCharacterStore'
import { useSessionStore } from '../../store/useSessionStore'
import { useSheetQueueStore } from '../../store/useSheetQueueStore'
import { checkBloodrageExitSafety } from '../../lib/stat-calc'
import { useEffectiveCharacter } from '../../hooks/useEffectiveCharacter'
import { TacticalHpPopover } from './TacticalHpPopover'
import { HudDefensesBar } from './HudDefensesBar'
import { HudActivePills } from './HudActivePills'
import { SettingsPanel } from './SettingsPanel'
import { CloudSyncBadge } from '../sync/CloudSyncBadge'
import { LanguageToggle } from './LanguageToggle'
import { CharacterDropdown } from '../character/CharacterDropdown'
import { CharacterEmblem } from '../character/CharacterEmblem'
import { getCharacterLore } from '../../lib/character-lore'
import { useTranslation, translateClassName } from '../../i18n'

export function TacticalHUD() {
  const navigate = useNavigate()
  const char = useCharacterStore((s) => s.activeCharacter())
  const characters = useCharacterStore((s) => s.characters)
  const setActiveCharacter = useCharacterStore((s) => s.setActiveCharacter)
  const session = useSessionStore((s) => (char ? s.getSession(char.id) : null))
  const initSession = useSessionStore((s) => s.initSession)
  const { locale, t } = useTranslation()

  const [settingsOpen, setSettingsOpen] = useState(false)
  const [hpPopoverOpen, setHpPopoverOpen] = useState(false)

  const newSheetsCount = useSheetQueueStore((s) => s.newCount())
  const fetchSheets = useSheetQueueStore((s) => s.fetchSheets)

  useEffect(() => {
    void fetchSheets()
  }, [fetchSheets])

  const idx = char ? characters.findIndex((c) => c.id === char.id) : -1
  const cycleTo = (offset: number) => {
    if (idx < 0 || characters.length < 2) return
    const next = characters[(idx + offset + characters.length) % characters.length]
    setActiveCharacter(next.id)
    const initialEquipped = (next.inventory ?? []).filter((i) => i.equipped).map((i) => i.id)
    initSession(next.id, next.maxHp, next.startingCoins, initialEquipped)
  }

  const effective = useEffectiveCharacter(char, session)
  const conditions = effective?.conditions ?? []
  const activeBuffs = effective?.activeBuffs ?? []
  const effectiveAc = effective?.effectiveAc ?? null
  const detailedAc = effective?.detailedAc ?? null
  const effectiveSaves = effective?.effectiveSaves ?? null

  if (!char) {
    return (
      <>
        <header
          className="sticky top-0 z-50 w-full backdrop-blur-md bg-surface/95 border-b border-white/[0.1] px-3 sm:px-6 py-2.5 md:h-16 md:py-0 flex flex-wrap justify-between items-center gap-2"
          style={{ boxShadow: '0 4px 24px -6px rgba(0,240,255,0.1)' }}
        >
          <span
            className="text-lg sm:text-2xl font-black tracking-tighter text-primary uppercase font-headline cursor-pointer neon-glow-cyan-soft whitespace-nowrap"
            onClick={() => navigate('/')}
          >
            NEON RELIQUARY
          </span>
          <span className="sr-only md:not-sr-only font-label text-xs text-tertiary">{t('hud.noActiveCharacter')}</span>
          <div className="flex items-center gap-2 sm:gap-3">
            <LanguageToggle />
            <CloudSyncBadge />
            <button
              onClick={() => navigate('/characters')}
              className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-1.5 sm:py-2 bg-surface-container/90 backdrop-blur-sm border border-white/15 text-white font-label text-xs sm:text-sm rounded-xl hover:border-primary/50 hover:bg-primary/10 hover:text-primary transition-all cursor-pointer"
            >
              <span className="material-symbols-outlined text-sm text-primary">account_circle</span>
              <span className="hidden sm:inline">{t('hud.characterSwitcher')}</span>
            </button>
            <button
              onClick={() => setSettingsOpen(true)}
              aria-label={t('hud.settings')}
              className="p-1.5 text-tertiary hover:text-primary transition-all duration-300 rounded-lg hover:bg-white/5 cursor-pointer relative"
            >
              <span className="material-symbols-outlined text-base md:text-lg">settings</span>
              {newSheetsCount > 0 && (
                <span
                  data-testid="sheets-notification-badge"
                  className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-primary text-black font-label text-[10px] font-black flex items-center justify-center shadow-[0_0_8px_rgba(0,240,255,0.6)] animate-pulse"
                >
                  {newSheetsCount}
                </span>
              )}
            </button>
          </div>
        </header>
        <SettingsPanel isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
      </>
    )
  }

  // Multi-track HP math (uses effective CON so Bloodrage/Bear's Endurance align with StatusPage)
  const hp = session?.currentHp ?? 0
  const conScore = effective?.effectiveAbilities.scores.con ?? char.abilities.con ?? 10
  const maxHp = effective?.effectiveMaxHp ?? (char.maxHp ?? 1)
  const tempHp = session?.tempHp ?? 0
  const nonlethalDamage = session?.nonlethalDamage ?? 0

  const isBloodraging = Boolean(
    session?.classMechanics?.bloodrager?.isRaging ??
    session?.classMechanics?.bloodrager?.isBloodraging
  )
  const exitSafety = isBloodraging
    ? checkBloodrageExitSafety(hp, char.level ?? 4, 4, char.abilities.con ?? 10)
    : null

  const scaleMax = Math.max(maxHp, Math.max(0, hp) + tempHp)
  const pctCurrent = Math.max(0, Math.min(100, (Math.max(0, hp) / scaleMax) * 100))
  const pctTemp = tempHp > 0 ? Math.min(100 - pctCurrent, (tempHp / scaleMax) * 100) : 0
  const pctNonlethal = nonlethalDamage > 0 ? Math.min(pctCurrent, (nonlethalDamage / scaleMax) * 100) : 0

  const isDead = hp <= -conScore
  const isDying = !isDead && hp < 0
  const isDisabled = hp === 0
  const isUnconscious = hp > 0 && nonlethalDamage > hp
  const isStaggered = hp > 0 && nonlethalDamage === hp

  return (
    <>
      <header
        className="sticky top-0 z-50 w-full backdrop-blur-md bg-surface/95 border-b border-white/[0.1] xl:min-h-16 flex flex-col justify-center"
        style={{ boxShadow: '0 4px 24px -6px rgba(0,240,255,0.1)' }}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 px-3 py-2 sm:px-4 xl:flex xl:flex-nowrap xl:justify-between xl:gap-4 xl:px-6 xl:py-2.5">
          {/* Left Cockpit: Branding & Character Identity */}
          <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-2 sm:gap-3 xl:flex-shrink-0">
            <button
              type="button"
              onClick={() => navigate('/')}
              aria-label="Home"
              className="lg:hidden w-7 h-7 rounded-lg bg-primary/10 border border-primary/30 text-primary flex items-center justify-center flex-shrink-0 hover:bg-primary/20 transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">hexagon</span>
            </button>
            <span
              className="hidden lg:inline text-xl xl:text-2xl font-black tracking-tighter text-primary uppercase font-headline cursor-pointer neon-glow-cyan-soft select-none whitespace-nowrap"
              onClick={() => navigate('/')}
            >
              NEON RELIQUARY
            </span>
            <div className="hidden lg:block h-7 w-px bg-white/10 mx-0.5 shrink-0" />
            <div className="flex items-center gap-2 sm:gap-2.5 select-none min-w-0">
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg overflow-hidden flex-shrink-0 border border-white/10">
                <CharacterEmblem
                  characterId={char.id}
                  lore={getCharacterLore(char.id)}
                  variant="avatar"
                  className="w-full h-full"
                />
              </div>
              <div className="min-w-0">
                <span className="block font-headline text-sm sm:text-base leading-tight text-white font-bold truncate">
                  {char.name}
                </span>
                <p className="font-label text-[11px] sm:text-xs tracking-wide text-on-surface-variant uppercase truncate">
                  {t('common.level')} {char.level} {translateClassName(char.class, locale)}
                </p>
              </div>
            </div>
          </div>

          {/* Center Cockpit: HP Bar, Defenses, and Active Pills */}
          <div className="col-span-2 row-start-2 flex w-full flex-col gap-1.5 xl:col-span-1 xl:row-start-auto xl:mx-2 xl:max-w-4xl xl:flex-1 xl:flex-row xl:flex-nowrap xl:items-center xl:justify-center xl:gap-3">
            {/* Multi-Track HP Bar Container with Popover Trigger */}
            <div className="relative w-full xl:flex-1 xl:min-w-[150px] xl:max-w-xs">
              <div
                role="button"
                tabIndex={0}
                data-testid="hp-popover-trigger"
                onClick={() => setHpPopoverOpen((prev) => !prev)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setHpPopoverOpen((prev) => !prev)
                }}
                aria-label={t('hud.manageHp')}
                className="cursor-pointer group py-1 px-2 rounded-xl bg-surface-container/50 xl:bg-transparent border border-white/[0.06] xl:border-transparent hover:bg-white/[0.05] transition-all"
              >
                <div className="h-2.5 w-full bg-surface-container-lowest rounded-full overflow-hidden border border-white/[0.1] relative">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${pctCurrent}%`,
                      background:
                        hp <= 0
                          ? '#ff4b60'
                          : hp < maxHp * 0.25
                          ? 'linear-gradient(90deg, #ff4b60 0%, #f59e0b 100%)'
                          : hp < maxHp * 0.5
                          ? 'linear-gradient(90deg, #f59e0b 0%, #d946ef 100%)'
                          : 'linear-gradient(90deg, #00f0ff 0%, #00b4d8 100%)',
                      boxShadow: hp > 0 ? '0 0 10px rgba(0,240,255,0.4)' : undefined,
                    }}
                  />
                  {tempHp > 0 && (
                    <div
                      className="h-full absolute top-0 rounded-r-full transition-all duration-300"
                      style={{
                        left: `${pctCurrent}%`,
                        width: `${pctTemp}%`,
                        background: 'linear-gradient(90deg, #f59e0b 0%, #00f0ff 100%)',
                        boxShadow: '0 0 10px rgba(0,240,255,0.6)',
                      }}
                    />
                  )}
                  {nonlethalDamage > 0 && (
                    <div
                      className="h-full absolute top-0 transition-all duration-300"
                      style={{
                        left: `${Math.max(0, pctCurrent - pctNonlethal)}%`,
                        width: `${pctNonlethal}%`,
                        background: '#ffb4ab',
                        boxShadow: '0 0 6px rgba(255,180,171,0.5)',
                      }}
                    />
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 mt-1 px-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-label text-xs font-bold text-primary">
                      {hp} / {maxHp} {t('hud.hp')}
                    </span>
                    {tempHp > 0 && (
                      <span className="font-label text-[11px] text-cyan-200 font-semibold bg-cyan-950/70 border border-cyan-400/35 px-1.5 rounded">
                        +{tempHp} {t('hud.temp').toUpperCase()}
                      </span>
                    )}
                    {nonlethalDamage > 0 && (
                      <span className="font-label text-[11px] text-[#ffb4ab] font-semibold bg-[#ffb4ab]/15 border border-[#ffb4ab]/35 px-1.5 rounded tabular-nums">
                        {nonlethalDamage} NL
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 flex-wrap justify-end">
                    {isDead && (
                      <span className="font-label text-[11px] font-black uppercase text-error bg-error/20 border border-error/50 px-1.5 py-0.5 rounded animate-pulse">
                        {locale === 'it' ? 'MORTO' : 'DEAD'}
                      </span>
                    )}
                    {isDying && (
                      <span className="font-label text-[11px] font-black uppercase text-error bg-error/20 border border-error/50 px-1.5 py-0.5 rounded animate-pulse">
                        {locale === 'it' ? 'MORENTE' : 'DYING'}
                      </span>
                    )}
                    {isDisabled && (
                      <span className="font-label text-[11px] font-bold uppercase text-amber-300 bg-amber-950/70 border border-amber-400/40 px-1.5 py-0.5 rounded">
                        {locale === 'it' ? 'INABILE' : 'DISABLED'}
                      </span>
                    )}
                    {isUnconscious && (
                      <span className="font-label text-[11px] font-bold uppercase text-[#ffb4ab] bg-[#ffb4ab]/15 border border-[#ffb4ab]/35 px-1.5 py-0.5 rounded animate-pulse">
                        {locale === 'it' ? 'PRIVO DI SENSI' : 'UNCONSCIOUS'}
                      </span>
                    )}
                    {isStaggered && (
                      <span className="font-label text-[11px] font-bold uppercase text-amber-300 bg-amber-950/70 border border-amber-400/40 px-1.5 py-0.5 rounded">
                        {locale === 'it' ? 'BARCOLLANTE' : 'STAGGERED'}
                      </span>
                    )}
                    {exitSafety && exitSafety.severity !== 'none' && (
                      <span
                        title={exitSafety.message}
                        className={`font-label text-[11px] font-black uppercase px-1.5 py-0.5 rounded animate-pulse cursor-help ${
                          exitSafety.severity === 'danger'
                            ? 'text-error bg-error/20 border border-error/50'
                            : 'text-amber-300 bg-amber-950/70 border border-amber-400/40'
                        }`}
                      >
                        {exitSafety.isInstantDeath ? 'RAGE: LETHAL' : 'RAGE: RISK'}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <TacticalHpPopover
                isOpen={hpPopoverOpen}
                onClose={() => setHpPopoverOpen(false)}
                characterId={char.id}
                currentHp={hp}
                maxHp={maxHp}
                tempHp={tempHp}
                nonlethalDamage={nonlethalDamage}
                conScore={conScore}
              />
            </div>

            <HudDefensesBar
              char={char}
              effectiveAc={effectiveAc}
              detailedAc={detailedAc}
              effectiveSaves={effectiveSaves}
            />

            <HudActivePills
              characterId={char.id}
              conditions={conditions}
              activeBuffs={activeBuffs}
            />
          </div>

          {/* Right Cockpit: Language, Sync, Mobile Character Switcher (desktop uses Sidebar), Settings */}
          <div className="col-start-2 row-start-1 flex flex-shrink-0 items-center gap-1.5 sm:gap-2 justify-self-end xl:gap-2.5">
            <div className="hidden sm:block">
              <LanguageToggle />
            </div>
            <CloudSyncBadge />

            {/* Mobile-only character cycler & dropdown; desktop uses Sidebar dropdown to avoid duplication */}
            {characters.length >= 2 && (
              <div className="hidden sm:flex md:hidden items-center gap-0.5">
                <button
                  onClick={() => cycleTo(-1)}
                  aria-label={t('hud.previousCharacter')}
                  className="p-1.5 text-tertiary hover:text-primary transition-all duration-300 rounded-lg hover:bg-white/5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-base md:text-lg">chevron_left</span>
                </button>
                <button
                  onClick={() => cycleTo(1)}
                  aria-label={t('hud.nextCharacter')}
                  className="p-1.5 text-tertiary hover:text-primary transition-all duration-300 rounded-lg hover:bg-white/5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-base md:text-lg">chevron_right</span>
                </button>
              </div>
            )}

            <div className="md:hidden">
              <CharacterDropdown align="right" variant="cockpit" />
            </div>

            <button
              onClick={() => setSettingsOpen(true)}
              aria-label={t('hud.settings')}
              className="p-1.5 text-tertiary hover:text-primary transition-all duration-300 rounded-lg hover:bg-white/5 cursor-pointer relative"
            >
              <span className="material-symbols-outlined text-base md:text-lg">settings</span>
              {newSheetsCount > 0 && (
                <span
                  data-testid="sheets-notification-badge"
                  className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-primary text-black font-label text-[10px] font-black flex items-center justify-center shadow-[0_0_8px_rgba(0,240,255,0.6)] animate-pulse"
                >
                  {newSheetsCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>
      <SettingsPanel isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  )
}
