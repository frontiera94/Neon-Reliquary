import type { FullCharacter } from '../../store/useCharacterStore'
import { useSessionStore } from '../../store/useSessionStore'
import { WILD_SHAPE_PRESETS, type WildShapeFormId } from '../../data/wild-shape-presets'
import {
  calcHexDc,
  calcStunningFistDc,
  calcBloodrageHpShift,
  checkBloodrageExitSafety,
} from '../../lib/class-mechanics'
import { getCharacterClassFlags } from '../../lib/class-flags'
import { useTranslation } from '../../i18n'
import type { WildShapePreset } from '../../types/class-mechanics'
import type { ClassMechanicsEffectiveAbilities } from './class-mechanics/types'
import { DruidMechanicsCard } from './class-mechanics/DruidMechanicsCard'
import { MagusMechanicsCard } from './class-mechanics/MagusMechanicsCard'
import { BloodragerMechanicsCard } from './class-mechanics/BloodragerMechanicsCard'
import { WitchMechanicsCard } from './class-mechanics/WitchMechanicsCard'
import { MonkMechanicsCard } from './class-mechanics/MonkMechanicsCard'
import { RogueMechanicsCard } from './class-mechanics/RogueMechanicsCard'

interface ClassMechanicsPanelProps {
  char: FullCharacter
  effectiveAbilities: ClassMechanicsEffectiveAbilities
}

export function ClassMechanicsPanel({ char, effectiveAbilities }: ClassMechanicsPanelProps) {
  const { locale } = useTranslation()
  const isIt = locale === 'it'

  const session = useSessionStore((s) => s.getSession(char.id))
  const resetCombatRound = useSessionStore((s) => s.resetCombatRound)

  if (!session) return null

  const mechanics = session.classMechanics

  const {
    isDruid,
    isMagus,
    isBloodrager,
    isWitch,
    isMonk,
    isRogue,
    hasNaturalSpell,
  } = getCharacterClassFlags(char)

  // Druid State
  const druidState = mechanics?.druid ?? mechanics?.wildShape
  const isWildShapeActive = Boolean(druidState?.active ?? druidState?.wildShapeActive)
  const activeWildShapeFormId = druidState?.formId ?? druidState?.currentFormId
  const activeWildShapePreset: WildShapePreset | null =
    isWildShapeActive && activeWildShapeFormId
      ? WILD_SHAPE_PRESETS[activeWildShapeFormId as WildShapeFormId] ?? null
      : null

  // Magus State
  const magusState = mechanics?.magus
  const heldSpellstrike = magusState?.heldSpellstrike
  const isSpellCombatActive = Boolean(magusState?.spellCombatActive)
  const defensiveSacrifice = magusState?.defensiveCastingSacrifice ?? 0
  const arcaneEnhancement = 1 + Math.floor(Math.max(0, (char.level ?? 1) - 1) / 4)
  const arcanePoolActive = Boolean(
    magusState?.arcanePoolWeapon?.active ||
      (magusState?.arcaneWeaponActive && (magusState?.arcaneWeaponRoundsLeft ?? 0) > 0) ||
      session.activeBuffIds.includes('arcane-pool-weapon')
  )

  // Bloodrager State
  const bloodragerState = mechanics?.bloodrager
  const isBloodraging = Boolean(bloodragerState?.isRaging ?? bloodragerState?.isBloodraging)
  const fatigueCountdown = bloodragerState?.fatigueCountdown ?? bloodragerState?.fatigueRoundsLeft ?? 0
  const isFatigued = session.conditions.includes('fatigued') || fatigueCountdown > 0
  const bloodrageHpShift = calcBloodrageHpShift(char.level ?? 4)
  const exitSafety = isBloodraging
    ? checkBloodrageExitSafety(session.currentHp, char.level ?? 4, 4, char.abilities.con ?? 16)
    : null

  // Witch State
  const witchState = mechanics?.witch
  const witchHexDc = calcHexDc(char.level ?? 4, effectiveAbilities.mods.int)
  const activeHexes = witchState?.activeHexes ?? []
  const targetImmunities = Array.isArray(witchState?.immuneTargets)
    ? witchState.immuneTargets
    : Array.isArray(witchState?.targetImmunities)
      ? witchState.targetImmunities
      : []

  // Monk State
  const monkState = mechanics?.monk
  const stunningFistDc = calcStunningFistDc(char.level ?? 4, effectiveAbilities.mods.wis)
  const kiExtraAttackActive = Boolean(monkState?.kiExtraAttackActive ?? monkState?.kiExtraAttack)
  const kiDefenseRounds = monkState?.kiDefenseRounds ?? monkState?.kiDefenseRoundsLeft ?? 0
  const kiSpeedRounds = monkState?.kiSpeedRounds ?? monkState?.kiSpeedRoundsLeft ?? 0
  const stunningFistDeclared = monkState?.stunningFistDeclared ?? monkState?.stunningFistCondition ?? null

  // Dynamic daily resource totals from character JSON
  const wildShapeMax = char.dailyResources?.find((r) => r.id === 'wild-shape')?.total ?? 1
  const arcanePoolMax = char.dailyResources?.find((r) => r.id === 'arcane-pool')?.total ?? 5
  const kiPoolMax = char.dailyResources?.find((r) => r.id === 'ki-pool')?.total ?? 6
  const kiPoolSpent = session.spentResources?.['ki-pool'] ?? 0
  const kiRemaining = kiPoolMax - kiPoolSpent
  const stunningFistMax = char.dailyResources?.find((r) => r.id === 'stunning-fist')?.total ?? 5

  const monkFlurryWeapon = char.weapons?.find(
    (w) => /unarmed|colpo senz'armi/i.test(w.name) || w.tags?.includes('Flurry of Blows')
  )
  const monkFlurryBonus = monkFlurryWeapon?.attackBonus?.[0] ?? 10
  const monkFlurryLabel = `+${monkFlurryBonus}/+${monkFlurryBonus}/+${monkFlurryBonus}`

  // Rogue State
  const rogueState = mechanics?.rogue
  const debilitatingInjury = rogueState?.debilitatingInjury
  const underhandedAvailable = rogueState?.underhandedAvailable ?? true

  // Summary badges for active effects
  const activeSummaryBadges: { label: string; color: 'primary' | 'secondary' | 'error' | 'amber' }[] = []
  if (isBloodraging) {
    activeSummaryBadges.push({ label: isIt ? 'Ira di Sangue Attiva' : 'Bloodrage Active', color: 'error' })
  }
  if (isFatigued) {
    activeSummaryBadges.push({ label: isIt ? 'Affaticato' : 'Fatigued', color: 'amber' })
  }
  if (isWildShapeActive && activeWildShapePreset) {
    activeSummaryBadges.push({ label: `Wild Shape: ${activeWildShapePreset.name}`, color: 'primary' })
  }
  if (heldSpellstrike) {
    activeSummaryBadges.push({
      label: `Spellstrike: ${heldSpellstrike.spellName} (${heldSpellstrike.chargesRemaining})`,
      color: 'secondary',
    })
  }
  if (arcanePoolActive) {
    activeSummaryBadges.push({
      label: isIt ? `Arma Arcana +${arcaneEnhancement}` : `Arcane Weapon +${arcaneEnhancement}`,
      color: 'primary',
    })
  }
  if (activeHexes.length > 0) {
    activeSummaryBadges.push({
      label: isIt ? `${activeHexes.length} Fatture Attive` : `${activeHexes.length} Active Hexes`,
      color: 'secondary',
    })
  }
  if (kiDefenseRounds > 0) {
    activeSummaryBadges.push({ label: isIt ? 'Ki Defense +4 CA' : 'Ki Defense +4 AC', color: 'primary' })
  }
  if (kiSpeedRounds > 0) {
    activeSummaryBadges.push({ label: isIt ? 'Ki Speed +6m' : 'Ki Speed +20 ft', color: 'primary' })
  }
  if (kiExtraAttackActive) {
    activeSummaryBadges.push({ label: `Ki Extra Flurry (${monkFlurryLabel})`, color: 'secondary' })
  }
  if (debilitatingInjury && (debilitatingInjury.remainingRounds ?? debilitatingInjury.roundsLeft ?? 0) > 0) {
    activeSummaryBadges.push({
      label: `Debilitating: ${debilitatingInjury.type ?? debilitatingInjury.mode}`,
      color: 'amber',
    })
  }

  return (
    <section
      aria-label={isIt ? 'Pannello Meccaniche di Classe' : 'Class Mechanics Panel'}
      className="rounded-2xl border border-white/10 bg-surface-container/80 p-3.5 sm:p-4 backdrop-blur-md shadow-[0_0_25px_rgba(0,0,0,0.4)] space-y-3"
    >
      {/* Panel Header & Reset Combat */}
      <div className="flex items-center justify-between pb-2 border-b border-white/10">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-base">psychology</span>
          <h2 className="font-headline text-xs uppercase tracking-widest text-white font-bold">
            {isIt ? 'Meccaniche di Classe' : 'Class Mechanics'}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => resetCombatRound(char.id)}
          title={
            isIt
              ? 'Riporta il combattimento al Round 1 e azzera le azioni'
              : 'Reset combat to Round 1 and clear actions'
          }
          aria-label={isIt ? 'Fine Scontro / Reset Round' : 'End Encounter / Reset Round'}
          className="flex items-center gap-1.5 rounded-lg bg-surface-container-high border border-white/10 hover:border-amber-400/40 text-tertiary hover:text-amber-300 font-label text-[11px] uppercase tracking-wider px-2.5 py-1 transition-colors active:scale-95 cursor-pointer"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-xs">restart_alt</span>
          <span>{isIt ? 'Fine Scontro / Reset' : 'End Combat / Reset'}</span>
        </button>
      </div>

      {/* Active Badges Summary Bar */}
      {activeSummaryBadges.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pb-1 border-b border-white/10">
          <span className="font-label text-[10px] uppercase tracking-wider text-tertiary mr-1">
            {isIt ? 'Attivi:' : 'Active:'}
          </span>
          {activeSummaryBadges.map((badge, idx) => {
            const colorCls =
              badge.color === 'error'
                ? 'border-error/40 bg-error/15 text-error shadow-[0_0_8px_rgba(255,75,96,0.25)]'
                : badge.color === 'secondary'
                  ? 'border-secondary/40 bg-secondary/15 text-secondary shadow-[0_0_8px_rgba(217,70,239,0.25)]'
                  : badge.color === 'amber'
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    : 'border-primary/40 bg-primary/15 text-primary shadow-[0_0_8px_rgba(0,240,255,0.25)]'
            return (
              <span
                key={idx}
                className={`rounded-full border px-2 py-0.5 font-label text-[10px] font-bold tracking-wide ${colorCls}`}
              >
                {badge.label}
              </span>
            )
          })}
        </div>
      )}

      {isDruid && (
        <DruidMechanicsCard
          char={char}
          effectiveAbilities={effectiveAbilities}
          isIt={isIt}
          isWildShapeActive={isWildShapeActive}
          activeWildShapePreset={activeWildShapePreset}
          hasNaturalSpell={hasNaturalSpell}
          wildShapeMax={wildShapeMax}
        />
      )}

      {isMagus && (
        <MagusMechanicsCard
          char={char}
          isIt={isIt}
          heldSpellstrike={heldSpellstrike}
          isSpellCombatActive={isSpellCombatActive}
          defensiveSacrifice={defensiveSacrifice}
          arcaneEnhancement={arcaneEnhancement}
          arcanePoolActive={arcanePoolActive}
          arcanePoolMax={arcanePoolMax}
          preparedSpells={session.preparedSpells}
          spentPreparedSpells={session.spentPreparedSpells}
        />
      )}

      {isBloodrager && (
        <BloodragerMechanicsCard
          char={char}
          isIt={isIt}
          isBloodraging={isBloodraging}
          isFatigued={isFatigued}
          bloodrageHpShift={bloodrageHpShift}
          exitSafety={exitSafety}
        />
      )}

      {isWitch && (
        <WitchMechanicsCard
          char={char}
          effectiveAbilities={effectiveAbilities}
          isIt={isIt}
          witchHexDc={witchHexDc}
          activeHexes={activeHexes}
          targetImmunities={targetImmunities}
        />
      )}

      {isMonk && (
        <MonkMechanicsCard
          char={char}
          isIt={isIt}
          stunningFistDc={stunningFistDc}
          kiExtraAttackActive={kiExtraAttackActive}
          kiDefenseRounds={kiDefenseRounds}
          kiSpeedRounds={kiSpeedRounds}
          stunningFistDeclared={stunningFistDeclared}
          kiPoolMax={kiPoolMax}
          kiRemaining={kiRemaining}
          stunningFistMax={stunningFistMax}
          monkFlurryLabel={monkFlurryLabel}
        />
      )}

      {isRogue && (
        <RogueMechanicsCard
          char={char}
          isIt={isIt}
          debilitatingInjury={debilitatingInjury}
          underhandedAvailable={underhandedAvailable}
        />
      )}
    </section>
  )
}
