import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import type { FullCharacter } from '../../store/useCharacterStore'
import { useSessionStore } from '../../store/useSessionStore'
import { useDiceStore } from '../../store/useDiceStore'
import type { SessionState } from '../../types/session'
import type { BuffToggle } from '../../types/combat'
import type { SpellAvailability } from '../../lib/spell-availability'
import type { BloodrageExitSafety } from '../../lib/stat-calc'
import type { WildShapePreset } from '../../types/class-mechanics'
import { WILD_SHAPE_PRESETS, type WildShapeFormId } from '../../data/wild-shape-presets'
import { buffModifierTokens, modifierColor } from '../../lib/buff-summary'
import { DailyResourcePips } from './BuffResourceToggle'
import { SpellUsePips } from '../spells/SpellUsePips'
import { DefensiveBadges } from './ContextualCombatFeatures'
import { useTranslation } from '../../i18n'
import { STAGGER_ITEM } from '../../lib/motion-presets'

interface CombatBuffsSidebarProps {
  char: FullCharacter
  session: SessionState
  allBuffs: BuffToggle[]
  activeBuffIds: string[]
  onToggleBuff: (buffId: string) => void
  onOpenBuffModal: () => void
  spellAvailability: SpellAvailability
  isDruid: boolean
  isMagus: boolean
  isMonk: boolean
  isWildShapeActive: boolean
  activeWildShapePreset: WildShapePreset | null
  wildShapeMax: number
  isBloodraging: boolean
  isFatigued: boolean
  bloodrageHpShift: number
  exitSafety: BloodrageExitSafety | null
  isSpellCombatActive: boolean
  magusSacrifice: number
  arcanePoolMax: number
  kiPoolMax: number
}

export function CombatBuffsSidebar({
  char,
  session,
  allBuffs,
  activeBuffIds,
  onToggleBuff,
  onOpenBuffModal,
  spellAvailability,
  isDruid,
  isMagus,
  isMonk,
  isWildShapeActive,
  activeWildShapePreset,
  wildShapeMax,
  isBloodraging,
  isFatigued,
  bloodrageHpShift,
  exitSafety,
  isSpellCombatActive,
  magusSacrifice,
  arcanePoolMax,
  kiPoolMax,
}: CombatBuffsSidebarProps) {
  const { locale, t } = useTranslation()
  const isIt = locale === 'it'
  const openRoll = useDiceStore((s) => s.openRoll)
  const {
    spendSpellSlot,
    setSpellSlotSpent,
    spendPreparedSpell,
    recoverPreparedSpell,
    setPreparedSpellSpent,
    spendResource,
    setWildShape,
    setSpellCombat,
    useWholenessOfBody: triggerWholenessOfBody,
    toggleCondition,
  } = useSessionStore()

  const [selectedWildShapePreset, setSelectedWildShapePreset] = useState<WildShapeFormId>('wolf')
  const [resourcesOpen, setResourcesOpen] = useState(true)

  return (
    <motion.section
      variants={STAGGER_ITEM}
      aria-labelledby="buffs-heading"
      className="rounded-2xl border border-white/10 bg-surface-container/70 p-4 backdrop-blur-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <h2 id="buffs-heading" className="font-headline text-lg sm:text-xl font-bold uppercase tracking-wider text-white">
            {isIt ? 'Buff ed Effetti' : 'Buffs & Effects'}
          </h2>
          <span className="font-label text-[10px] text-tertiary">
            {activeBuffIds.length} {isIt ? 'attivi' : 'active'}
          </span>
        </div>
        <button
          onClick={onOpenBuffModal}
          className="flex min-h-[32px] items-center gap-1.5 rounded-lg border border-primary/25 px-2.5 font-label text-[10px] uppercase tracking-wider text-primary transition-colors hover:border-primary/60 hover:bg-primary/10 cursor-pointer"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-sm">tune</span>
          {isIt ? 'Gestisci' : 'Manage'}
        </button>
      </div>

      {/* Druid Wild Shape native activator & active form chip */}
      {isDruid && (
        <div className="mt-3">
          {isWildShapeActive && activeWildShapePreset ? (
            <div className="rounded-xl border border-primary/40 bg-primary/10 p-2.5 shadow-[0_0_12px_rgba(0,240,255,0.15)]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span aria-hidden="true" className="material-symbols-outlined text-primary text-base">nature</span>
                  <span className="font-label text-xs font-bold text-white truncate">
                    Wild Shape: {activeWildShapePreset.name} ({activeWildShapePreset.size})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setWildShape(char.id, null)}
                  className="rounded border border-white/20 bg-surface-container px-2 py-0.5 font-label text-[10px] font-bold text-white hover:bg-white/10 transition-colors cursor-pointer flex-shrink-0"
                >
                  {isIt ? 'Ritorna Umanoide' : 'Revert Form'}
                </button>
              </div>
              <p className="mt-1 font-label text-[10px] text-tertiary">
                {isIt ? 'Vel' : 'Spd'} {activeWildShapePreset.speed} ft · {t('hud.ac')} Nat +{activeWildShapePreset.naturalArmorBonus}
                {activeWildShapePreset.strBonus ? ` · +${activeWildShapePreset.strBonus} ${isIt ? 'FOR' : 'STR'}` : ''}
                {activeWildShapePreset.dexBonus ? ` · +${activeWildShapePreset.dexBonus} ${isIt ? 'DES' : 'DEX'}` : ''}
                {isIt ? ' · Sensi: ' : ' · Senses: '}
                {activeWildShapePreset.senses.join(', ')}
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-surface-container/60 p-2">
              <span aria-hidden="true" className="material-symbols-outlined text-primary text-base flex-shrink-0">nature</span>
              <select
                aria-label="Preset Wild Shape"
                value={selectedWildShapePreset}
                onChange={(e) => setSelectedWildShapePreset(e.target.value as WildShapeFormId)}
                className="flex-1 min-w-0 rounded border border-white/10 bg-surface-container-high px-2 py-1 font-label text-[11px] text-white focus:outline-none"
              >
                {Object.values(WILD_SHAPE_PRESETS).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.size} · +{p.strBonus ?? 0} {isIt ? 'FOR' : 'STR'}, +{p.naturalArmorBonus} {t('hud.ac')})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  const preset = WILD_SHAPE_PRESETS[selectedWildShapePreset]
                  if (preset) {
                    setWildShape(char.id, preset)
                    spendResource(char.id, 'wild-shape', wildShapeMax)
                  }
                }}
                className="rounded border border-primary/40 bg-primary/20 px-2.5 py-1 font-label text-[10px] font-bold uppercase text-primary hover:bg-primary/30 transition-colors cursor-pointer flex-shrink-0"
              >
                {isIt ? 'Attiva' : 'Activate'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Buff Toggles */}
      <div className="mt-3 space-y-1.5">
        {allBuffs.map((buff) => {
          const isActive = activeBuffIds.includes(buff.id)
          const hex =
            { primary: '#00f0ff', secondary: '#d946ef', error: '#ff4b60' }[buff.color ?? 'primary'] ??
            '#00f0ff'
          const tokens = buffModifierTokens(buff)

          return (
            <div key={buff.id} className="space-y-1">
              <button
                type="button"
                onClick={() => onToggleBuff(buff.id)}
                aria-pressed={isActive}
                title={isActive ? `${isIt ? 'Disattiva' : 'Disable'} ${buff.name}` : `${isIt ? 'Attiva' : 'Enable'} ${buff.name}`}
                className="flex w-full items-center gap-2.5 rounded-xl border bg-surface-container/80 px-2.5 py-2 text-left backdrop-blur-sm transition hover:bg-surface-container-high active:scale-[0.99] cursor-pointer"
                style={
                  isActive
                    ? {
                        borderColor: hex,
                        backgroundColor: `${hex}14`,
                        boxShadow: `0 0 16px ${hex}35`,
                      }
                    : { borderColor: 'rgba(255,255,255,0.07)' }
                }
              >
                <span
                  className="h-1.5 w-1.5 flex-shrink-0 rounded-full transition-colors"
                  style={
                    isActive
                      ? { backgroundColor: hex, boxShadow: `0 0 8px ${hex}` }
                      : { backgroundColor: 'rgba(255,255,255,0.18)' }
                  }
                />
                <span className="min-w-0 flex-1">
                  <span
                    className="block truncate font-label text-[11px] font-bold tracking-wide"
                    style={{ color: isActive ? hex : 'rgba(241,245,249,0.72)' }}
                  >
                    {buff.name}
                  </span>
                  {tokens.length > 0 && (
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      {tokens.map((token, index) => (
                        <span key={`${token.label}-${index}`} className="contents">
                          {index > 0 && <span className="font-label text-[10px] text-tertiary/60">|</span>}
                          <span className={`font-label text-[11px] tabular-nums ${isActive ? `font-bold ${modifierColor(token.value)}` : 'text-tertiary'}`}>
                            {token.value !== null ? `${token.value > 0 ? '+' : ''}${token.value} ${token.label}` : `+${token.label}`}
                          </span>
                        </span>
                      ))}
                    </span>
                  )}
                  <span className="sr-only">
                    {[
                      buff.attackMod !== 0 ? `${buff.attackMod > 0 ? '+' : ''}${buff.attackMod} Att` : '',
                      buff.damageMod !== 0 ? `${buff.damageMod > 0 ? '+' : ''}${buff.damageMod} Dmg` : '',
                      buff.acMod !== 0 ? `${buff.acMod > 0 ? '+' : ''}${buff.acMod} ${t('hud.ac')}` : '',
                      buff.extraDamageDice ? `+${buff.extraDamageDice}` : '',
                      ...(typeof buff.saveMod === 'number' && buff.saveMod !== 0
                        ? [`${buff.saveMod > 0 ? '+' : ''}${buff.saveMod} Saves`]
                        : typeof buff.saveMod === 'object' && buff.saveMod !== null
                          ? Object.entries(buff.saveMod)
                              .filter(([, v]) => v !== undefined && v !== 0)
                              .map(([k, v]) => `${(v as number) > 0 ? '+' : ''}${v} ${k === 'fort' ? 'Fort' : k === 'ref' ? 'Ref' : k === 'will' ? 'Will' : k}`)
                          : []),
                      buff.meleeOnly ? (isIt ? 'Solo mischia' : 'Melee only') : '',
                    ]
                      .filter(Boolean)
                      .join(' / ')}
                  </span>
                </span>
                <span
                  className="flex-shrink-0 font-label text-[11px] font-bold uppercase tracking-wider"
                  style={{ color: isActive ? hex : '#adbdd1' }}
                >
                  {isActive ? 'On' : 'Off'}
                </span>
              </button>

              {buff.id === 'bloodrage' && isBloodraging && (
                <div className="space-y-1.5 rounded-xl border border-error/40 bg-error/10 p-2 text-[10px] font-label">
                  <p className="text-white">
                    <strong>{isIt ? 'Bonus attivi:' : 'Active bonuses:'}</strong> +4 {isIt ? 'FOR' : 'STR'}, +4 {isIt ? 'COS' : 'CON'} (+{bloodrageHpShift} HP), +2 {isIt ? 'Tempra/Volontà' : 'Fort/Will'}, -2 {t('hud.ac')}, <strong>{isIt ? 'Portata 3m (Aberrante)' : '10 ft Reach (Aberrant)'}</strong>.
                  </p>
                  <div className="flex items-center gap-1.5 text-secondary font-bold">
                    <span aria-hidden="true" className="material-symbols-outlined text-xs">pets</span>
                    <span>
                      {isIt
                        ? 'Morso (Ring of Rat Fangs) sbloccato come attacco secondario a -5 (0.5x FOR)!'
                        : 'Bite (Ring of Rat Fangs) unlocked as secondary attack at -5 (0.5x STR)!'}
                    </span>
                  </div>
                  {exitSafety && exitSafety.severity !== 'none' && (
                    <div
                      className={`flex items-start gap-1.5 rounded border p-1.5 font-bold ${
                        exitSafety.severity === 'danger'
                          ? 'border-error bg-error/20 text-error animate-pulse'
                          : 'border-amber-500/50 bg-amber-950/60 text-amber-300'
                      }`}
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-xs shrink-0 mt-0.5">warning</span>
                      <span>{exitSafety.message}</span>
                    </div>
                  )}
                </div>
              )}

              {buff.id === 'bloodrage' && isFatigued && !isBloodraging && (
                <div className="flex items-center justify-between rounded-lg border border-amber-500/40 bg-amber-500/15 p-2 font-label text-[10px]">
                  <span className="text-amber-300 font-bold">
                    {isIt ? 'Affaticato: impossibile rientrare in Ira' : 'Fatigued: cannot re-enter Bloodrage'}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleCondition(char.id, 'fatigued')}
                    className="rounded border border-amber-500/50 bg-amber-500/20 px-2 py-0.5 font-bold uppercase text-amber-200 hover:bg-amber-500/30 transition-colors cursor-pointer"
                  >
                    {isIt ? 'Rimuovi Affaticato' : 'Clear Fatigued'}
                  </button>
                </div>
              )}

              {buff.id === 'spell-combat' && isSpellCombatActive && (
                <div className="space-y-1 rounded-xl border border-secondary/30 bg-secondary/10 p-2 font-label">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-secondary font-bold">
                      {isIt ? 'Sacrificio Difensivo:' : 'Defensive Sacrifice:'}
                    </span>
                    <span className="text-tertiary">
                      -{2 + magusSacrifice} {isIt ? 'TxC' : 'Atk'} / +{magusSacrifice} Conc
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {[0, 1, 2, 3, 4].map((pts) => (
                      <button
                        key={pts}
                        type="button"
                        onClick={() => setSpellCombat(char.id, true, pts)}
                        className={`flex-1 rounded py-0.5 text-[10px] font-bold transition-colors cursor-pointer ${
                          magusSacrifice === pts
                            ? 'border border-secondary bg-secondary text-black'
                            : 'border border-white/10 bg-surface-container-high text-tertiary hover:text-white'
                        }`}
                      >
                        -{pts}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Collapsible Daily Resources & Active Spell Slots */}
      {(char.dailyResources.length > 0 || (char.spells && char.spells.length > 0)) && (
        <div className="mt-3 border-t border-white/5 pt-2">
          <button
            type="button"
            onClick={() => setResourcesOpen((v) => !v)}
            aria-expanded={resourcesOpen}
            className="flex w-full items-center justify-between py-1 font-label text-[10px] uppercase tracking-wider text-tertiary hover:text-primary transition-colors cursor-pointer"
          >
            <span>{isIt ? 'Risorse & Slot Incantesimi' : 'Resources & Spell Slots'}</span>
            <span aria-hidden="true" className="material-symbols-outlined text-sm">
              {resourcesOpen ? 'expand_less' : 'expand_more'}
            </span>
          </button>

          {resourcesOpen && (
            <div className="mt-1.5 space-y-2">
              {char.dailyResources.length > 0 && (
                <div className="space-y-1">
                  {char.dailyResources.map((resource) => (
                    <DailyResourcePips
                      key={resource.id}
                      characterId={char.id}
                      resource={resource}
                      spent={session.spentResources[resource.id] ?? 0}
                      compact
                      extraAction={
                        isMonk && resource.id === 'ki-pool' ? (() => {
                          const kiSpent = session.spentResources['ki-pool'] ?? 0
                          const kiRemaining = (resource.total ?? 6) - kiSpent
                          const canUse = kiRemaining >= 2
                          return (
                            <button
                              type="button"
                              disabled={!canUse}
                              onClick={() => {
                                if (!canUse) return
                                const monkLv = char.level ?? 4
                                const rollD8 = Math.floor(Math.random() * 8) + 1
                                const totalHealed = rollD8 + monkLv
                                triggerWholenessOfBody(char.id, totalHealed)
                                spendResource(char.id, 'ki-pool', kiPoolMax)
                                spendResource(char.id, 'ki-pool', kiPoolMax)
                                openRoll({
                                  diceType: 8,
                                  count: 1,
                                  modifier: monkLv,
                                  label: `Wholeness of Body — ${isIt ? 'Cura' : 'Heal'} ${totalHealed} HP (1d8+${monkLv})`,
                                  breakdown: [
                                    { label: isIt ? 'Tiro Dado 1d8' : 'Dice Roll 1d8', value: rollD8 },
                                    { label: `${isIt ? 'Livello Monaco' : 'Monk Level'} (${char.name})`, value: monkLv },
                                  ],
                                })
                              }}
                              className={`rounded border px-2 py-0.5 font-label text-[10px] font-bold transition-colors ${
                                canUse
                                  ? 'border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 cursor-pointer'
                                  : 'border-white/10 bg-white/5 text-tertiary opacity-50 cursor-not-allowed'
                              }`}
                              title={
                                canUse
                                  ? (isIt ? `Cura 1d8+${char.level ?? 4} HP spendendo 2 Ki` : `Heal 1d8+${char.level ?? 4} HP for 2 Ki`)
                                  : (isIt ? 'Ki insufficiente (servono 2 Ki)' : 'Insufficient Ki (requires 2 Ki)')
                              }
                            >
                              Wholeness (2 Ki)
                            </button>
                          )
                        })() : undefined
                      }
                    />
                  ))}
                </div>
              )}

              {char.spells && char.spells.length > 0 && (
                <div className="space-y-1.5 border-t border-white/5 pt-2">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-label text-[10px] uppercase tracking-wider text-secondary font-bold">
                      {spellAvailability.profile.mode === 'prepared'
                        ? isIt ? 'Incantesimi Preparati' : 'Prepared Spells'
                        : isIt ? 'Slot Incantesimo' : 'Spell Slots'}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-label text-[10px] text-tertiary tabular-nums">
                        {spellAvailability.remainingSlots}/{spellAvailability.totalSlots}
                      </span>
                      <Link
                        to="/spells"
                        className="font-label text-[10px] text-primary hover:underline uppercase tracking-wider flex items-center gap-0.5"
                        title={isIt ? 'Gestisci incantesimi nel Grimorio' : 'Manage prepared spells in Repository'}
                      >
                        <span>{t('nav.spells')}</span>
                        <span aria-hidden="true" className="material-symbols-outlined text-[11px] leading-none">arrow_forward</span>
                      </Link>
                    </div>
                  </div>

                  {spellAvailability.profile.mode === 'prepared' ? (
                    spellAvailability.activeSpellUses.length > 0 ? (
                      <div className="space-y-1">
                        {spellAvailability.activeSpellUses.map((item) => (
                          <SpellUsePips
                            key={item.id}
                            label={item.name}
                            prefix={item.prefix}
                            total={item.total}
                            spent={item.spent}
                            compact
                            onSpend={() => spendPreparedSpell(char.id, item.id, item.total)}
                            onSetSpent={(amount) => setPreparedSpellSpent(char.id, item.id, amount)}
                          />
                        ))}

                        {isMagus && char.dailyResources.some((r) => r.id === 'arcane-pool') && spellAvailability.activeSpellUses.some((u) => u.spent > 0) && (
                          <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-white/5">
                            <span className="font-label text-[10px] uppercase tracking-wider text-secondary font-bold">Recall:</span>
                            {spellAvailability.activeSpellUses
                              .filter((u) => u.spent > 0)
                              .map((spUse) => {
                                const sp = char.spells.find((s) => s.id === spUse.id)
                                const cost = Math.max(1, sp?.level ?? 1)
                                return (
                                  <button
                                    key={`recall-${spUse.id}`}
                                    type="button"
                                    onClick={() => {
                                      recoverPreparedSpell(char.id, spUse.id)
                                      for (let i = 0; i < cost; i++) {
                                        spendResource(char.id, 'arcane-pool', arcanePoolMax)
                                      }
                                    }}
                                    title={isIt ? `Riprepara ${spUse.name} spendendo ${cost} pt Arcane Pool` : `Recall ${spUse.name} for ${cost} Arcane Pool pts`}
                                    className="rounded border border-secondary/30 bg-secondary/15 px-1.5 py-0.5 font-label text-[10px] font-bold text-secondary hover:bg-secondary/25 transition-colors cursor-pointer"
                                  >
                                    {spUse.name} ({cost} pt)
                                  </button>
                                )
                              })}
                          </div>
                        )}
                        {spellAvailability.levels
                          .filter((lvl) => (lvl.unpreparedCount ?? 0) > 0)
                          .map((lvl) => (
                            <div
                              key={`unprep-${lvl.level}`}
                              className="flex items-center justify-between text-tertiary font-label text-[11px] uppercase tracking-wider px-1 py-0.5"
                            >
                              <span className="flex items-center gap-1.5">
                                <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] text-on-surface-variant font-bold">
                                  L{lvl.level}
                                </span>
                                <span>
                                  {lvl.unpreparedCount}{' '}
                                  {isIt
                                    ? lvl.unpreparedCount > 1 ? 'Slot Non Preparati' : 'Slot Non Preparato'
                                    : `Unprepared Slot${lvl.unpreparedCount > 1 ? 's' : ''}`}
                                </span>
                              </span>
                              <Link
                                to="/spells"
                                className="text-primary hover:underline text-[11px] capitalize font-semibold"
                              >
                                {isIt ? 'prepara +' : 'prepare +'}
                              </Link>
                            </div>
                          ))}
                      </div>
                    ) : (
                      <div className="flex items-center justify-between px-1 py-1 text-tertiary font-label text-[11px]">
                        <span>
                          {spellAvailability.totalSlots}{' '}
                          {isIt ? 'slot liberi da preparare' : 'slots free to prepare'}
                        </span>
                        <Link
                          to="/spells"
                          className="text-primary hover:underline font-bold uppercase text-[10px]"
                        >
                          {isIt ? 'Prepara Incantesimi →' : 'Prepare Spells →'}
                        </Link>
                      </div>
                    )
                  ) : (
                    <div className="space-y-1">
                      {spellAvailability.levels
                        .filter((level) => level.total > 0)
                        .map((level) => (
                          <SpellUsePips
                            key={`slot-lvl-${level.level}`}
                            label={`${t('common.level')} ${level.level}`}
                            prefix="SLOT"
                            total={level.total}
                            spent={level.spent}
                            compact
                            onSpend={() => spendSpellSlot(char.id, level.level, level.total)}
                            onSetSpent={(amount) => setSpellSlotSpent(char.id, level.level, amount)}
                          />
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <DefensiveBadges compact />
    </motion.section>
  )
}
