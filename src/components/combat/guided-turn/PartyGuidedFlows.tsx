import { useMemo, useState } from 'react'
import { useCharacterStore } from '../../../store/useCharacterStore'
import { useSessionStore } from '../../../store/useSessionStore'
import type { DiceType, RollResult } from '../../../types/dice'
import type {
  DebilitatingInjuryType,
  EvilEyeTargetStat,
  HexType,
} from '../../../types/class-mechanics'
import { WILD_SHAPE_PRESETS, type WildShapeFormId } from '../../../data/wild-shape-presets'
import {
  calcEffectiveWeaponStats,
  calcSpellDc,
  getSpellFocusBonus,
} from '../../../lib/stat-calc'
import {
  buildWildShapeWeapons,
  calcFuriousFocusBonus,
  calcHalflingDaggerCritConfirm,
  calcHexDuration,
  getActiveWildShapePreset,
  hasFeatNamed,
  isTwoHandedWeapon,
} from '../../../lib/class-combat'
import {
  calcBloodrageHpShift,
  calcHexDc,
  calcStunningFistDc,
  calcUnderhandedDamage,
  checkBloodrageExitSafety,
  FORTUNE_HEX_BUFF_ID,
  isTargetImmuneToHex,
} from '../../../lib/class-mechanics'
import { parseDiceFormula } from '../../../lib/dice-engine'
import { formatDamage } from '../../../lib/combat-calc'
import {
  calcCharacterConcentration,
  calcDefensiveCastingDc,
  formatSigned,
} from '../../../lib/guided-turn'
import type { GuidedFlowProps } from './MagusGuidedFlow'
import { StepCard, InlineRollResultBadge, type StepStatus } from './StepCard'
import { rollInlineAndLog } from './roll-inline'

/* ========================================================================== */
/* 1. MONK (Agelmund) — Flurry of Blows + Stunning Fist + Defensive Spin      */
/* ========================================================================== */
export function MonkGuidedFlow({
  char,
  session,
  effectiveAbilities,
  allBuffs,
  activeBuffIds,
  isIt,
}: GuidedFlowProps) {
  const {
    activateKiExtraAttack,
    activateKiDefense,
    declareStunningFist,
    spendResource,
    recoverResource,
    toggleBuff,
    markRoundActionUsed,
  } = useSessionStore()

  const monkState = session.classMechanics?.monk
  const kiMax = char.dailyResources?.find((r) => r.id === 'ki-pool')?.total ?? 6
  const kiSpent = session.spentResources?.['ki-pool'] ?? 0
  const kiRemaining = Math.max(0, kiMax - kiSpent)
  const sfMax = char.dailyResources?.find((r) => r.id === 'stunning-fist')?.total ?? 5
  const sfSpent = session.spentResources?.['stunning-fist'] ?? 0
  const sfRemaining = Math.max(0, sfMax - sfSpent)
  const stunningDc = calcStunningFistDc(char.level ?? 5, effectiveAbilities.mods.wis)

  const kiExtraActive = Boolean(monkState?.kiExtraAttackActive ?? monkState?.kiExtraAttack)
  const kiDefRounds = monkState?.kiDefenseRounds ?? monkState?.kiDefenseRoundsLeft ?? 0
  const sfDeclared = monkState?.stunningFistDeclared ?? null
  const defensiveSpinActive = activeBuffIds.includes('defensive-spin')

  const [swiftDone, setSwiftDone] = useState(false)
  const [declareDone, setDeclareDone] = useState(false)
  const [rolls, setRolls] = useState<Record<number, RollResult>>({})
  const [hitsOnSameTarget, setHitsOnSameTarget] = useState(0)
  const [dmgRoll, setDmgRoll] = useState<RollResult | null>(null)
  const [jabbingRoll, setJabbingRoll] = useState<RollResult | null>(null)

  const unarmed =
    char.weapons.find((w) => /unarmed|colpo senz'armi/i.test(w.name) || w.tags?.includes('Flurry of Blows')) ??
    char.weapons[0]

  const effective = useMemo(() => {
    if (!unarmed) return null
    return calcEffectiveWeaponStats(
      unarmed,
      char.abilities,
      effectiveAbilities,
      session.conditions,
      allBuffs,
      activeBuffIds
    )
  }, [unarmed, char.abilities, effectiveAbilities, session.conditions, allBuffs, activeBuffIds])

  const attackBonuses = useMemo(() => {
    const base = effective?.attackBonus ?? [10, 10]
    return kiExtraActive ? [...base, base[0] ?? 10] : base
  }, [effective, kiExtraActive])

  const step1Status: StepStatus = kiExtraActive || kiDefRounds > 0 || swiftDone ? 'done' : 'active'
  const step2Status: StepStatus =
    declareDone || sfDeclared !== null || defensiveSpinActive
      ? 'done'
      : step1Status === 'done'
      ? 'active'
      : 'pending'
  const step3Status: StepStatus =
    Object.keys(rolls).length > 0 || hitsOnSameTarget > 0
      ? 'done'
      : step2Status === 'done'
      ? 'active'
      : 'pending'
  const step4Status: StepStatus =
    dmgRoll || jabbingRoll
      ? 'done'
      : step3Status === 'done'
      ? 'active'
      : 'pending'

  return (
    <div className="space-y-3">
      {/* STEP 1: KI SWIFT ACTION */}
      <StepCard
        stepNumber={1}
        title={isIt ? 'Azione Veloce: Punti Ki' : 'Swift Action: Ki Pool'}
        actionBadge={isIt ? `Veloce · Ki ${kiRemaining}/${kiMax}` : `Swift · Ki ${kiRemaining}/${kiMax}`}
        actionColor="secondary"
        status={step1Status}
        onSkip={() => setSwiftDone(true)}
        skipLabel={isIt ? 'Salta' : 'Skip'}
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!kiExtraActive && kiRemaining <= 0}
            onClick={() => {
              if (kiExtraActive) {
                activateKiExtraAttack(char.id, false)
                recoverResource(char.id, 'ki-pool')
              } else {
                activateKiExtraAttack(char.id, true)
                spendResource(char.id, 'ki-pool', kiMax)
                setSwiftDone(true)
              }
            }}
            className={`rounded-xl border px-3 py-1.5 font-label text-xs font-bold cursor-pointer disabled:opacity-40 ${
              kiExtraActive
                ? 'border-secondary bg-secondary text-black'
                : 'border-secondary/40 bg-secondary/15 text-secondary hover:bg-secondary/25'
            }`}
          >
            {kiExtraActive
              ? isIt
                ? '✓ +1 Attacco Raffica (Annulla)'
                : '✓ +1 Flurry Attack (Undo)'
              : isIt
              ? '+1 Attacco in Raffica (1 Ki)'
              : '+1 Flurry Attack (1 Ki)'}
          </button>

          <button
            type="button"
            disabled={kiDefRounds <= 0 && kiRemaining <= 0}
            onClick={() => {
              if (kiDefRounds > 0) {
                activateKiDefense(char.id, false)
                recoverResource(char.id, 'ki-pool')
              } else {
                activateKiDefense(char.id, true)
                spendResource(char.id, 'ki-pool', kiMax)
                setSwiftDone(true)
              }
            }}
            className={`rounded-xl border px-3 py-1.5 font-label text-xs font-bold cursor-pointer disabled:opacity-40 ${
              kiDefRounds > 0
                ? 'border-primary bg-primary text-black'
                : 'border-primary/40 bg-primary/15 text-primary hover:bg-primary/25'
            }`}
          >
            {kiDefRounds > 0
              ? isIt
                ? '✓ Ki Defense +4 CA (Annulla)'
                : '✓ Ki Defense +4 AC (Undo)'
              : isIt
              ? 'Ki Defense +4 CA (1 Ki)'
              : 'Ki Defense +4 AC (1 Ki)'}
          </button>

          {kiSpent > 0 && (
            <button
              type="button"
              onClick={() => recoverResource(char.id, 'ki-pool')}
              className="rounded-lg border border-white/15 bg-surface-container px-2 py-1 font-label text-[10px] font-bold text-tertiary hover:text-white cursor-pointer"
            >
              +1 Ki
            </button>
          )}
        </div>
      </StepCard>

      {/* STEP 2: PRE-ROLL DECLARATIONS */}
      <StepCard
        stepNumber={2}
        title={isIt ? 'Dichiarazioni Prima di Tirare' : 'Declare Before Rolling'}
        actionBadge={isIt ? 'Gratuita · Pre-Tiro' : 'Free · Pre-Roll'}
        actionColor="amber"
        status={step2Status}
        onSkip={() => setDeclareDone(true)}
        skipLabel={isIt ? 'Salta' : 'Skip'}
      >
        <p className="font-label text-[11px] text-tertiary">
          {isIt
            ? `Pugno Stordente va dichiarato PRIMA del TxC (Tempra CD ${stunningDc} · ${sfRemaining}/${sfMax} usi).`
            : `Stunning Fist must be declared BEFORE rolling attack (Fort DC ${stunningDc} · ${sfRemaining}/${sfMax} left).`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {(['stunned', 'fatigued'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              disabled={sfDeclared !== mode && sfRemaining <= 0}
              onClick={() => {
                if (sfDeclared === mode) {
                  declareStunningFist(char.id, null)
                  recoverResource(char.id, 'stunning-fist')
                } else {
                  if (!sfDeclared) spendResource(char.id, 'stunning-fist', sfMax)
                  declareStunningFist(char.id, mode)
                  setDeclareDone(true)
                }
              }}
              className={`rounded-xl border px-2.5 py-1.5 font-label text-xs font-bold cursor-pointer disabled:opacity-40 ${
                sfDeclared === mode
                  ? 'border-primary bg-primary text-black'
                  : 'border-primary/35 bg-primary/10 text-primary hover:bg-primary/20'
              }`}
            >
              {mode === 'stunned'
                ? `Stunning Fist: Stunned (CD ${stunningDc})`
                : `Stunning Fist: Fatigued (CD ${stunningDc})`}
            </button>
          ))}

          {char.buffs.some((b) => b.id === 'defensive-spin') && (
            <button
              type="button"
              onClick={() => {
                toggleBuff(char.id, 'defensive-spin')
                setDeclareDone(true)
              }}
              className={`rounded-xl border px-2.5 py-1.5 font-label text-xs font-bold cursor-pointer ${
                defensiveSpinActive
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                  : 'border-white/15 bg-surface-container text-tertiary hover:text-white'
              }`}
            >
              {defensiveSpinActive
                ? isIt
                  ? '✓ Defensive Spin (+4 CA)'
                  : '✓ Defensive Spin (+4 AC)'
                : isIt
                ? 'Style Strike: Defensive Spin (+4 CA se colpisci)'
                : 'Style Strike: Defensive Spin (+4 AC on hit)'}
            </button>
          )}

          {char.buffs.some((b) => b.id === 'axe-to-grind') && (
            <button
              type="button"
              onClick={() => toggleBuff(char.id, 'axe-to-grind')}
              className={`rounded-xl border px-2.5 py-1.5 font-label text-xs font-bold cursor-pointer ${
                activeBuffIds.includes('axe-to-grind')
                  ? 'border-amber-400 bg-amber-400 text-black'
                  : 'border-white/15 bg-surface-container text-tertiary hover:text-white'
              }`}
            >
              {activeBuffIds.includes('axe-to-grind')
                ? '✓ Axe to Grind (+1 dmg)'
                : isIt
                ? 'Axe to Grind (+1 dmg vs unico nemico)'
                : 'Axe to Grind (+1 dmg vs sole foe)'}
            </button>
          )}
        </div>
      </StepCard>

      {/* STEP 3: FLURRY ATTACK ROLLS */}
      <StepCard
        stepNumber={3}
        title={isIt ? `Raffica di Colpi (${attackBonuses.length} attacchi)` : `Flurry of Blows (${attackBonuses.length} attacks)`}
        actionBadge={isIt ? 'Round Completo' : 'Full-Round'}
        actionColor="primary"
        status={step3Status}
      >
        <div className="flex flex-wrap gap-2">
          {attackBonuses.map((bonus, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                markRoundActionUsed(char.id, 'fullRound')
                const res = rollInlineAndLog({
                  diceType: 20,
                  count: 1,
                  modifier: bonus,
                  label: `${unarmed?.name ?? 'Unarmed'} — ${idx + 1}° Flurry`,
                  critRange: unarmed?.critRange ?? 20,
                  critMultiplier: unarmed?.critMultiplier ?? 2,
                  breakdown: effective?.attackBreakdown,
                })
                setRolls((prev) => ({ ...prev, [idx]: res }))
              }}
              className="flex items-center gap-1.5 rounded-xl border border-primary/45 bg-primary/15 px-3 py-2 font-label text-xs font-black text-primary hover:bg-primary/25 cursor-pointer"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-sm">sports_martial_arts</span>
              {idx + 1}° ({formatSigned(bonus)})
            </button>
          ))}
        </div>

        {Object.entries(rolls).map(([idx, res]) => (
          <InlineRollResultBadge key={idx} result={res} isIt={isIt} />
        ))}

        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/10">
          <span className="font-label text-[11px] text-tertiary">
            {isIt ? 'Colpi a segno sullo stesso bersaglio:' : 'Hits on same target:'}
          </span>
          {[0, 1, 2, 3].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setHitsOnSameTarget(n)}
              className={`rounded-lg border px-2.5 py-1 font-label text-xs font-bold cursor-pointer ${
                hitsOnSameTarget === n
                  ? 'border-secondary bg-secondary text-black'
                  : 'border-white/10 bg-surface-container text-tertiary hover:text-white'
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </StepCard>

      {/* STEP 4: DAMAGE & JABBING STYLE */}
      <StepCard
        stepNumber={4}
        title={isIt ? 'Danni & Rider (Jabbing Style)' : 'Damage & Riders (Jabbing Style)'}
        actionBadge={isIt ? 'Risoluzione' : 'Resolution'}
        actionColor="secondary"
        status={step4Status}
      >
        <div className="flex flex-wrap items-center gap-2">
          {unarmed && effective && (
            <button
              type="button"
              onClick={() => {
                const { count, sides, bonus } = parseDiceFormula(unarmed.damageDice)
                const res = rollInlineAndLog({
                  diceType: sides as DiceType,
                  count,
                  modifier: effective.damageBonus + bonus,
                  label: `${unarmed.name} ${isIt ? 'Danni' : 'Damage'}`,
                  breakdown: effective.damageBreakdown,
                })
                setDmgRoll(res)
              }}
              className="rounded-xl border border-primary/40 bg-primary/15 px-3 py-1.5 font-label text-xs font-bold text-primary hover:bg-primary/25 cursor-pointer"
            >
              {isIt ? 'Danni Colpo' : 'Strike Damage'} ({formatDamage(unarmed.damageDice, effective.damageBonus)})
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const res = rollInlineAndLog({
                diceType: 6,
                count: 1,
                modifier: 0,
                label: 'Jabbing Style (+1d6)',
              })
              setJabbingRoll(res)
            }}
            className={`rounded-xl border px-3 py-1.5 font-label text-xs font-bold cursor-pointer ${
              hitsOnSameTarget >= 2
                ? 'border-secondary bg-secondary/25 text-secondary shadow-[0_0_12px_rgba(217,70,239,0.25)]'
                : 'border-secondary/35 bg-secondary/10 text-secondary hover:bg-secondary/20'
            }`}
          >
            +1d6 Jabbing Style {hitsOnSameTarget >= 2 ? (isIt ? '✓ Attivato!' : '✓ Triggered!') : ''}
          </button>
        </div>

        {dmgRoll && <InlineRollResultBadge result={dmgRoll} isIt={isIt} />}
        {jabbingRoll && <InlineRollResultBadge result={jabbingRoll} isIt={isIt} />}

        <p className="font-label text-[10px] text-tertiary">
          {isIt
            ? 'Promemoria: Axe to Grind (+1 danni se sei l\'unico a minacciare il nemico) · Combat Stamina disponibile per bonus extra.'
            : 'Reminder: Axe to Grind (+1 dmg if sole threat) · Combat Stamina available for extra attack bonuses.'}
        </p>
      </StepCard>
    </div>
  )
}

/* ========================================================================== */
/* 2. BLOODRAGER (Knam) — Bloodrage + Power Attack/Furious Focus + Bite       */
/* ========================================================================== */
export function BloodragerGuidedFlow({
  char,
  session,
  effectiveAbilities,
  allBuffs,
  activeBuffIds,
  isIt,
}: GuidedFlowProps) {
  const {
    enterBloodrage,
    exitBloodrage,
    toggleBuff,
    toggleCondition,
    consumeFuriousFocus,
    markRoundActionUsed,
  } = useSessionStore()

  const brState = session.classMechanics?.bloodrager
  const isRaging = Boolean(brState?.isRaging ?? brState?.isBloodraging)
  const fatigueLeft = brState?.fatigueCountdown ?? brState?.fatigueRoundsLeft ?? 0
  const isFatigued = session.conditions.includes('fatigued') || fatigueLeft > 0
  const hpShift = calcBloodrageHpShift(char.level ?? 5)
  const exitSafety = isRaging
    ? checkBloodrageExitSafety(session.currentHp, char.level ?? 5, 4, char.abilities.con ?? 16)
    : null

  const paBuff = char.buffs.find((b) => /power attack/i.test(`${b.id} ${b.name}`))
  const dirtyBuff = char.buffs.find((b) => /dirty fighter/i.test(`${b.id} ${b.name}`))
  const isPaActive = paBuff ? activeBuffIds.includes(paBuff.id) : false
  const isDirtyActive = dirtyBuff ? activeBuffIds.includes(dirtyBuff.id) : false
  const hasFuriousFocus = hasFeatNamed(char.feats, /furious focus/i)

  const [rageStepDone, setRageStepDone] = useState(false)
  const [setupDone, setSetupDone] = useState(false)
  const [mainAtkRoll, setMainAtkRoll] = useState<RollResult | null>(null)
  const [mainConfirmRoll, setMainConfirmRoll] = useState<RollResult | null>(null)
  const [mainDmgRoll, setMainDmgRoll] = useState<RollResult | null>(null)
  const [biteAtkRoll, setBiteAtkRoll] = useState<RollResult | null>(null)
  const [biteDmgRoll, setBiteDmgRoll] = useState<RollResult | null>(null)

  const mainWeapon = char.weapons.find((w) => !/bite|morso/i.test(w.name)) ?? char.weapons[0]
  const biteWeapon = char.weapons.find((w) => /bite|morso/i.test(w.name))

  const effectiveMain = useMemo(() => {
    if (!mainWeapon) return null
    const base = calcEffectiveWeaponStats(
      mainWeapon,
      char.abilities,
      effectiveAbilities,
      session.conditions,
      allBuffs,
      activeBuffIds
    )
    const furiousBuffAlreadyActive = activeBuffIds.includes('furious-focus')
    const ffBonus = furiousBuffAlreadyActive
      ? 0
      : calcFuriousFocusBonus(
          hasFuriousFocus,
          isPaActive,
          isTwoHandedWeapon(mainWeapon),
          true
        )
    if (ffBonus <= 0) return base
    return {
      ...base,
      attackBonus: [(base.attackBonus[0] ?? 0) + ffBonus, ...base.attackBonus.slice(1)],
      attackBreakdown: [...base.attackBreakdown, { label: 'Furious Focus (1st Atk)', value: ffBonus }],
    }
  }, [mainWeapon, char.abilities, effectiveAbilities, session.conditions, allBuffs, activeBuffIds, hasFuriousFocus, isPaActive])

  const condAtkPenalty =
    (session.conditions.includes('shaken') || session.conditions.includes('frightened') ? -2 : 0) +
    (session.conditions.includes('sickened') ? -2 : 0) +
    (session.conditions.includes('prone') ? -4 : 0)
  const condDmgPenalty = session.conditions.includes('sickened') ? -2 : 0
  const bitePaAtk = isPaActive ? -2 : 0
  const bitePaDmg = isPaActive ? 2 : 0
  const biteBonus = (char.baseAttackBonus[0] ?? 5) - 5 + effectiveAbilities.mods.str + bitePaAtk + condAtkPenalty
  const biteDmgMod = Math.floor(effectiveAbilities.mods.str * 0.5) + bitePaDmg + condDmgPenalty

  const step1Status: StepStatus = isRaging || rageStepDone ? 'done' : 'active'
  const step2Status: StepStatus = setupDone || isPaActive ? 'done' : step1Status === 'done' ? 'active' : 'pending'
  const step3Status: StepStatus = mainDmgRoll || mainAtkRoll ? 'done' : step2Status === 'done' ? 'active' : 'pending'
  const step4Status: StepStatus = !isRaging
    ? 'skipped'
    : biteAtkRoll || biteDmgRoll
    ? 'done'
    : step3Status === 'done'
    ? 'active'
    : 'pending'

  return (
    <div className="space-y-3">
      {/* STEP 1: BLOODRAGE */}
      <StepCard
        stepNumber={1}
        title={isIt ? 'Ira di Sangue (Bloodrage)' : 'Bloodrage'}
        actionBadge={isIt ? 'Gratuita · Opz.' : 'Free · Opt.'}
        actionColor="error"
        status={step1Status}
        summary={
          isRaging
            ? isIt
              ? `Attiva: +4 FOR/COS (+${hpShift} PF), Portata 3m, Morso sbloccato`
              : `Active: +4 STR/CON (+${hpShift} HP), 10ft Reach, Bite unlocked`
            : undefined
        }
        onSkip={() => setRageStepDone(true)}
        skipLabel={isIt ? 'Salta' : 'Skip'}
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!isRaging && isFatigued}
            onClick={() => {
              if (isRaging) exitBloodrage(char.id, char)
              else {
                enterBloodrage(char.id, char)
                setRageStepDone(true)
              }
            }}
            className={`rounded-xl border px-3.5 py-2 font-label text-xs font-black uppercase cursor-pointer disabled:opacity-40 ${
              isRaging
                ? 'border-error bg-error/25 text-white'
                : 'border-error/45 bg-error/15 text-error hover:bg-error/25'
            }`}
          >
            {isRaging
              ? isIt
                ? 'Termina Ira di Sangue'
                : 'Exit Bloodrage'
              : isIt
              ? 'Entra in Ira di Sangue'
              : 'Enter Bloodrage'}
          </button>

          {isFatigued && !isRaging && (
            <button
              type="button"
              onClick={() => toggleCondition(char.id, 'fatigued')}
              className="rounded-lg border border-amber-500/50 bg-amber-500/20 px-2.5 py-1.5 font-label text-[10px] font-bold text-amber-200 cursor-pointer"
            >
              {isIt ? 'Correzione: Rimuovi Affaticato' : 'Correction: Clear Fatigued'}
            </button>
          )}
        </div>

        {exitSafety && exitSafety.severity !== 'none' && (
          <p className="flex items-center gap-1.5 rounded-lg border border-error/50 bg-error/15 px-2.5 py-1.5 font-label text-[11px] font-bold text-error">
            <span aria-hidden="true" className="material-symbols-outlined text-sm shrink-0">warning</span>
            <span>{exitSafety.message}</span>
          </p>
        )}
      </StepCard>

      {/* STEP 2: POWER ATTACK & FURIOUS FOCUS */}
      <StepCard
        stepNumber={2}
        title={isIt ? 'Setup Attacco: Power Attack & Furious Focus' : 'Attack Setup: Power Attack & Furious Focus'}
        actionBadge={isIt ? 'Gratuita' : 'Free'}
        actionColor="amber"
        status={step2Status}
        onSkip={() => setSetupDone(true)}
        skipLabel={isIt ? 'Salta' : 'Skip'}
      >
        <div className="flex flex-wrap items-center gap-2">
          {paBuff && (
            <button
              type="button"
              onClick={() => {
                toggleBuff(char.id, paBuff.id)
                setSetupDone(true)
              }}
              className={`rounded-xl border px-3 py-1.5 font-label text-xs font-bold cursor-pointer ${
                isPaActive
                  ? 'border-secondary bg-secondary text-black'
                  : 'border-secondary/40 bg-secondary/10 text-secondary hover:bg-secondary/20'
              }`}
            >
              {isPaActive ? '✓ Power Attack ON (+6 dmg 2H)' : 'Power Attack (−2 TxC / +6 dmg)'}
            </button>
          )}

          {dirtyBuff && (
            <button
              type="button"
              onClick={() => toggleBuff(char.id, dirtyBuff.id)}
              className={`rounded-xl border px-3 py-1.5 font-label text-xs font-bold cursor-pointer ${
                isDirtyActive
                  ? 'border-primary bg-primary text-black'
                  : 'border-white/15 bg-surface-container text-tertiary hover:text-white'
              }`}
            >
              {isDirtyActive
                ? isIt
                  ? '✓ Fiancheggio (+1 dmg)'
                  : '✓ Flanking (+1 dmg)'
                : isIt
                ? 'Dirty Fighter (+1 dmg fiancheggio)'
                : 'Dirty Fighter (+1 flank dmg)'}
            </button>
          )}
        </div>

        {hasFuriousFocus && isPaActive && (
          <p className="font-label text-[11px] text-primary">
            {isIt
              ? 'Furious Focus attivo: il 1° attacco a 2 mani ignora la penalità −2 di Power Attack!'
              : 'Furious Focus active: 1st two-handed attack ignores Power Attack −2 penalty!'}
          </p>
        )}
      </StepCard>

      {/* STEP 3: PRIMARY EARTH BREAKER ATTACK */}
      <StepCard
        stepNumber={3}
        title={isIt ? `Attacco Principale (${mainWeapon?.name ?? 'Arma'})` : `Primary Attack (${mainWeapon?.name ?? 'Weapon'})`}
        actionBadge={isIt ? 'Standard / Completo' : 'Standard / Full'}
        actionColor="primary"
        status={step3Status}
      >
        {mainWeapon && effectiveMain && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (hasFuriousFocus && isPaActive) consumeFuriousFocus(char.id)
                  markRoundActionUsed(char.id, 'standard')
                  const res = rollInlineAndLog({
                    diceType: 20,
                    count: 1,
                    modifier: effectiveMain.attackBonus[0] ?? 0,
                    label: `${mainWeapon.name} ${isIt ? 'Attacco' : 'Attack'}`,
                    critRange: mainWeapon.critRange,
                    critMultiplier: mainWeapon.critMultiplier,
                    breakdown: effectiveMain.attackBreakdown,
                  })
                  setMainAtkRoll(res)
                  setMainConfirmRoll(null)
                }}
                className="flex items-center gap-1.5 rounded-xl border border-primary/50 bg-primary/15 px-3 py-2 font-label text-xs font-black text-primary hover:bg-primary/25 cursor-pointer"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-sm">swords</span>
                TxC ({formatSigned(effectiveMain.attackBonus[0] ?? 0)})
              </button>

              <button
                type="button"
                onClick={() => {
                  const { count, sides, bonus } = parseDiceFormula(mainWeapon.damageDice)
                  const res = rollInlineAndLog({
                    diceType: sides as DiceType,
                    count,
                    modifier: effectiveMain.damageBonus + bonus,
                    label: `${mainWeapon.name} ${isIt ? 'Danni' : 'Damage'}`,
                    breakdown: effectiveMain.damageBreakdown,
                  })
                  setMainDmgRoll(res)
                }}
                className="rounded-xl border border-secondary/45 bg-secondary/15 px-3 py-2 font-label text-xs font-bold text-secondary hover:bg-secondary/25 cursor-pointer"
              >
                {isIt ? 'Danni' : 'Damage'} ({formatDamage(mainWeapon.damageDice, effectiveMain.damageBonus)})
              </button>

              {mainAtkRoll?.isCriticalThreat && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const res = rollInlineAndLog({
                        diceType: 20,
                        count: 1,
                        modifier: effectiveMain.attackBonus[0] ?? 0,
                        label: `${mainWeapon.name} ${isIt ? 'Conferma Critico' : 'Crit Confirm'}`,
                      })
                      setMainConfirmRoll(res)
                    }}
                    className="rounded-xl border border-secondary bg-secondary text-black px-3 py-2 font-label text-xs font-black cursor-pointer"
                  >
                    {isIt ? `Conferma Critico (×${mainWeapon.critMultiplier})` : `Confirm Crit (×${mainWeapon.critMultiplier})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const { count, sides, bonus } = parseDiceFormula(mainWeapon.damageDice)
                      const mult = mainWeapon.critMultiplier ?? 3
                      const res = rollInlineAndLog({
                        diceType: sides as DiceType,
                        count: count * mult,
                        modifier: (effectiveMain.damageBonus + bonus) * mult,
                        label: `${mainWeapon.name} ${isIt ? 'Danni Critico' : 'Crit Damage'} [×${mult}]`,
                        breakdown: effectiveMain.damageBreakdown,
                      })
                      setMainDmgRoll(res)
                    }}
                    className="rounded-xl border border-secondary/60 bg-secondary/20 text-secondary px-3 py-2 font-label text-xs font-black cursor-pointer"
                  >
                    {isIt ? `Danni Critico (×${mainWeapon.critMultiplier})` : `Crit Damage (×${mainWeapon.critMultiplier})`}
                  </button>
                </>
              )}
            </div>
            {mainAtkRoll && <InlineRollResultBadge result={mainAtkRoll} isIt={isIt} />}
            {mainConfirmRoll && <InlineRollResultBadge result={mainConfirmRoll} isIt={isIt} />}
            {mainDmgRoll && <InlineRollResultBadge result={mainDmgRoll} isIt={isIt} />}
          </div>
        )}
      </StepCard>

      {/* STEP 4: SECONDARY BITE (ONLY WHILE RAGING) */}
      <StepCard
        stepNumber={4}
        title={isIt ? 'Attacco Secondario: Morso (Ring of Rat Fangs)' : 'Secondary Attack: Bite (Ring of Rat Fangs)'}
        actionBadge={isIt ? 'Attacco Completo · Ira' : 'Full Attack · Rage'}
        actionColor="secondary"
        status={step4Status}
      >
        {!isRaging ? (
          <p className="font-label text-xs text-tertiary italic">
            {isIt ? 'Disponibile solo mentre l\'Ira di Sangue è attiva.' : 'Only unlocked while Bloodrage is active.'}
          </p>
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  markRoundActionUsed(char.id, 'fullRound')
                  const res = rollInlineAndLog({
                    diceType: 20,
                    count: 1,
                    modifier: biteBonus,
                    label: `${biteWeapon?.name ?? 'Bite'} (${isIt ? 'Secondario' : 'Secondary'})`,
                  })
                  setBiteAtkRoll(res)
                }}
                className="rounded-xl border border-secondary/50 bg-secondary/15 px-3 py-1.5 font-label text-xs font-bold text-secondary hover:bg-secondary/25 cursor-pointer"
              >
                {isIt ? `Tira Morso (${formatSigned(biteBonus)})` : `Roll Bite (${formatSigned(biteBonus)})`}
              </button>
              <button
                type="button"
                onClick={() => {
                  const { count, sides } = parseDiceFormula(biteWeapon?.damageDice ?? '1d4')
                  const res = rollInlineAndLog({
                    diceType: sides as DiceType,
                    count,
                    modifier: biteDmgMod,
                    label: `${biteWeapon?.name ?? 'Bite'} ${isIt ? 'Danni' : 'Damage'}`,
                  })
                  setBiteDmgRoll(res)
                }}
                className="rounded-xl border border-white/15 bg-surface-container px-3 py-1.5 font-label text-xs font-bold text-white hover:bg-white/10 cursor-pointer"
              >
                {isIt ? 'Danni Morso' : 'Bite Dmg'} ({formatDamage(biteWeapon?.damageDice ?? '1d4', biteDmgMod)})
              </button>
            </div>
            {biteAtkRoll && <InlineRollResultBadge result={biteAtkRoll} isIt={isIt} />}
            {biteDmgRoll && <InlineRollResultBadge result={biteDmgRoll} isIt={isIt} />}
          </div>
        )}
      </StepCard>
    </div>
  )
}

/* ========================================================================== */
/* 3. ROGUE (Mariano) — Sneak Attack + TWF + Underhanded + Debilitating Injury */
/* ========================================================================== */
export function RogueGuidedFlow({
  char,
  session,
  effectiveAbilities,
  allBuffs,
  activeBuffIds,
  isIt,
}: GuidedFlowProps) {
  const {
    toggleBuff,
    applyDebilitatingInjury,
    setUnderhanded,
    spendResource,
    recoverResource,
    markRoundActionUsed,
  } = useSessionStore()

  const sneakBuff = char.buffs.find((b) => /sneak/i.test(`${b.id} ${b.name}`))
  const flankBuff = char.buffs.find((b) => /flank/i.test(`${b.id} ${b.name}`))
  const twfBuff = char.buffs.find((b) => b.isTwf || /two.weapon/i.test(`${b.id} ${b.name}`))

  const isSneakActive = sneakBuff ? activeBuffIds.includes(sneakBuff.id) : false
  const isFlankActive = flankBuff ? activeBuffIds.includes(flankBuff.id) : false
  const isTwfActive = twfBuff ? activeBuffIds.includes(twfBuff.id) : false

  const underhandedRes = char.dailyResources?.find((r) => /underhanded/i.test(`${r.id} ${r.name}`))
  const underhandedMax = underhandedRes?.total ?? 3
  const underhandedSpent = underhandedRes ? (session.spentResources?.[underhandedRes.id] ?? 0) : 0
  const underhandedRemaining = Math.max(0, underhandedMax - underhandedSpent)

  const [useUnderhanded, setUseUnderhanded] = useState(false)
  const [acroRoll, setAcroRoll] = useState<RollResult | null>(null)
  const [setupDone, setSetupDone] = useState(false)
  const [atk1Roll, setAtk1Roll] = useState<RollResult | null>(null)
  const [atk2Roll, setAtk2Roll] = useState<RollResult | null>(null)
  const [confirmRoll, setConfirmRoll] = useState<RollResult | null>(null)
  const [dmgRoll, setDmgRoll] = useState<RollResult | null>(null)
  const [sneakRoll, setSneakRoll] = useState<RollResult | null>(null)
  const [debTarget, setDebTarget] = useState('')
  const [debApplied, setDebApplied] = useState<DebilitatingInjuryType | null>(
    session.classMechanics?.rogue?.debilitatingInjury?.type ?? null
  )

  const dagger = char.weapons.find((w) => w.type === 'melee') ?? char.weapons[0]
  const effectiveDagger = useMemo(() => {
    if (!dagger) return null
    return calcEffectiveWeaponStats(
      dagger,
      char.abilities,
      effectiveAbilities,
      session.conditions,
      allBuffs,
      activeBuffIds
    )
  }, [dagger, char.abilities, effectiveAbilities, session.conditions, allBuffs, activeBuffIds])

  const critConfirmBonus = dagger
    ? calcHalflingDaggerCritConfirm(char.race, [dagger.name, ...(dagger.tags ?? [])])
    : 0

  const acrobaticsSkill = char.skills.find((s) => /acrobatics/i.test(s.name))
  const acrobaticsBonus = acrobaticsSkill
    ? acrobaticsSkill.ranks +
      (acrobaticsSkill.classSkill && acrobaticsSkill.ranks > 0 ? 3 : 0) +
      effectiveAbilities.mods.dex +
      acrobaticsSkill.miscBonus
    : effectiveAbilities.mods.dex

  const step1Status: StepStatus = setupDone || isSneakActive || isFlankActive ? 'done' : 'active'
  const step2Status: StepStatus = atk1Roll || atk2Roll ? 'done' : step1Status === 'done' ? 'active' : 'pending'
  const step3Status: StepStatus = dmgRoll || sneakRoll ? 'done' : step2Status === 'done' ? 'active' : 'pending'
  const step4Status: StepStatus = !isSneakActive
    ? 'skipped'
    : debApplied
    ? 'done'
    : step3Status === 'done'
    ? 'active'
    : 'pending'

  return (
    <div className="space-y-3">
      {/* STEP 1: POSITIONING & SNEAK CONDITIONS */}
      <StepCard
        stepNumber={1}
        title={isIt ? 'Posizionamento & Condizioni Furtivo' : 'Positioning & Sneak Conditions'}
        actionBadge={isIt ? 'Setup · Movimento' : 'Setup · Move'}
        actionColor="amber"
        status={step1Status}
        onSkip={() => setSetupDone(true)}
        skipLabel={isIt ? 'Avanti' : 'Next'}
      >
        <div className="flex flex-wrap items-center gap-2">
          {flankBuff && (
            <button
              type="button"
              onClick={() => {
                toggleBuff(char.id, flankBuff.id)
                setSetupDone(true)
              }}
              className={`rounded-xl border px-2.5 py-1.5 font-label text-xs font-bold cursor-pointer ${
                isFlankActive
                  ? 'border-primary bg-primary text-black'
                  : 'border-primary/35 bg-primary/10 text-primary hover:bg-primary/20'
              }`}
            >
              {isFlankActive ? '✓ Fiancheggio (+2 TxC)' : 'Fiancheggio (+2 TxC)'}
            </button>
          )}
          {sneakBuff && (
            <button
              type="button"
              onClick={() => {
                toggleBuff(char.id, sneakBuff.id)
                setSetupDone(true)
              }}
              className={`rounded-xl border px-2.5 py-1.5 font-label text-xs font-bold cursor-pointer ${
                isSneakActive
                  ? 'border-error bg-error text-white'
                  : 'border-error/40 bg-error/10 text-error hover:bg-error/20'
              }`}
            >
              {isSneakActive ? '✓ Sneak Attack (+3d6)' : 'Attiva Sneak Attack (+3d6)'}
            </button>
          )}
          {twfBuff && (
            <button
              type="button"
              onClick={() => toggleBuff(char.id, twfBuff.id)}
              className={`rounded-xl border px-2.5 py-1.5 font-label text-xs font-bold cursor-pointer ${
                isTwfActive
                  ? 'border-secondary bg-secondary text-black'
                  : 'border-white/15 bg-surface-container text-tertiary hover:text-white'
              }`}
            >
              {isTwfActive ? '✓ TWF (−2/−2)' : 'TWF 2 Pugnali (−2/−2)'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/10">
          <button
            type="button"
            onClick={() => {
              const res = rollInlineAndLog({
                diceType: 20,
                count: 1,
                modifier: acrobaticsBonus,
                label: isIt ? 'Acrobazia (Evita AdO · Rogue\'s Edge)' : 'Acrobatics (Avoid AoO · Rogue\'s Edge)',
              })
              setAcroRoll(res)
            }}
            className="rounded-lg border border-white/15 bg-surface-container px-2.5 py-1 font-label text-[11px] font-bold text-white hover:border-primary/40 cursor-pointer"
          >
            {isIt ? `Acrobazia vs DMC (${formatSigned(acrobaticsBonus)})` : `Acrobatics vs CMD (${formatSigned(acrobaticsBonus)})`}
          </button>

          <button
            type="button"
            disabled={!useUnderhanded && underhandedRemaining <= 0}
            onClick={() => {
              const next = !useUnderhanded
              setUseUnderhanded(next)
              if (next && sneakBuff && !isSneakActive) {
                toggleBuff(char.id, sneakBuff.id)
              }
              if (underhandedRes) {
                if (next) {
                  spendResource(char.id, underhandedRes.id, underhandedMax)
                  setUnderhanded(char.id, false)
                } else {
                  recoverResource(char.id, underhandedRes.id)
                  setUnderhanded(char.id, true)
                }
              }
            }}
            className={`rounded-lg border px-2.5 py-1 font-label text-[11px] font-bold cursor-pointer disabled:opacity-40 ${
              useUnderhanded
                ? 'border-amber-400 bg-amber-400 text-black'
                : 'border-amber-400/35 bg-amber-400/10 text-amber-200'
            }`}
          >
            Underhanded ({calcUnderhandedDamage(3)} {isIt ? 'fissi sorpresa' : 'max surprise'} · {underhandedRemaining}/{underhandedMax})
          </button>
        </div>
        {acroRoll && <InlineRollResultBadge result={acroRoll} isIt={isIt} />}
      </StepCard>

      {/* STEP 2: DAGGER ATTACKS */}
      <StepCard
        stepNumber={2}
        title={isIt ? `Attacchi (${dagger?.name ?? 'Pugnale'})` : `Attacks (${dagger?.name ?? 'Dagger'})`}
        actionBadge={isTwfActive ? (isIt ? 'Round Completo' : 'Full-Round') : 'Standard'}
        actionColor="primary"
        status={step2Status}
        summary={
          critConfirmBonus > 0
            ? isIt
              ? `Conferma Critico Halfling +${critConfirmBonus} inclusa`
              : `Halfling Crit Confirm +${critConfirmBonus} included`
            : undefined
        }
      >
        {dagger && effectiveDagger && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  markRoundActionUsed(char.id, isTwfActive ? 'fullRound' : 'standard')
                  const res = rollInlineAndLog({
                    diceType: 20,
                    count: 1,
                    modifier: effectiveDagger.attackBonus[0] ?? 0,
                    label: `${dagger.name} (${isIt ? 'Primario' : 'Primary'})`,
                    critRange: dagger.critRange,
                    critMultiplier: dagger.critMultiplier,
                    critConfirmationBonus: critConfirmBonus || undefined,
                    breakdown: effectiveDagger.attackBreakdown,
                  })
                  setAtk1Roll(res)
                }}
                className="flex items-center gap-1.5 rounded-xl border border-primary/50 bg-primary/15 px-3 py-2 font-label text-xs font-black text-primary hover:bg-primary/25 cursor-pointer"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-sm">swords</span>
                {isIt ? 'Primario' : 'Primary'} ({formatSigned(effectiveDagger.attackBonus[0] ?? 0)})
              </button>

              {isTwfActive && (
                <button
                  type="button"
                  onClick={() => {
                    const res = rollInlineAndLog({
                      diceType: 20,
                      count: 1,
                      modifier: effectiveDagger.attackBonus[0] ?? 0,
                      label: `${dagger.name} (${isIt ? 'Mano Secondaria' : 'Off-Hand'})`,
                      critRange: dagger.critRange,
                      critMultiplier: dagger.critMultiplier,
                      critConfirmationBonus: critConfirmBonus || undefined,
                    })
                    setAtk2Roll(res)
                  }}
                  className="rounded-xl border border-secondary/50 bg-secondary/15 px-3 py-2 font-label text-xs font-black text-secondary hover:bg-secondary/25 cursor-pointer"
                >
                  {isIt ? 'Secondario' : 'Off-Hand'} ({formatSigned(effectiveDagger.attackBonus[0] ?? 0)})
                </button>
              )}

              {(atk1Roll?.isCriticalThreat || atk2Roll?.isCriticalThreat) && (
                <button
                  type="button"
                  onClick={() => {
                    const mod = (effectiveDagger.attackBonus[0] ?? 0) + critConfirmBonus
                    const res = rollInlineAndLog({
                      diceType: 20,
                      count: 1,
                      modifier: mod,
                      label: `${dagger.name} ${isIt ? 'Conferma Critico' : 'Crit Confirm'} (+${critConfirmBonus} Halfling)`,
                    })
                    setConfirmRoll(res)
                  }}
                  className="rounded-xl border border-secondary bg-secondary text-black px-3 py-2 font-label text-xs font-black cursor-pointer"
                >
                  {isIt ? `Conferma (+${critConfirmBonus} Halfling)` : `Confirm (+${critConfirmBonus} Halfling)`}
                </button>
              )}
            </div>
            {atk1Roll && <InlineRollResultBadge result={atk1Roll} isIt={isIt} />}
            {atk2Roll && <InlineRollResultBadge result={atk2Roll} isIt={isIt} />}
            {confirmRoll && <InlineRollResultBadge result={confirmRoll} isIt={isIt} />}
          </div>
        )}
      </StepCard>

      {/* STEP 3: DAMAGE + SNEAK ATTACK */}
      <StepCard
        stepNumber={3}
        title={isIt ? 'Danni Arma & Attacco Furtivo' : 'Weapon & Sneak Attack Damage'}
        actionBadge={isIt ? 'Risoluzione' : 'Resolution'}
        actionColor="error"
        status={step3Status}
      >
        <div className="flex flex-wrap items-center gap-2">
          {dagger && effectiveDagger && (
            <>
              <button
                type="button"
                onClick={() => {
                  const { count, sides, bonus } = parseDiceFormula(dagger.damageDice)
                  const res = rollInlineAndLog({
                    diceType: sides as DiceType,
                    count,
                    modifier: effectiveDagger.damageBonus + bonus,
                    label: `${dagger.name} ${isIt ? 'Danni Primario' : 'Primary Damage'}`,
                    breakdown: effectiveDagger.damageBreakdown,
                  })
                  setDmgRoll(res)
                }}
                className="rounded-xl border border-primary/45 bg-primary/15 px-3 py-1.5 font-label text-xs font-bold text-primary cursor-pointer"
              >
                {isIt ? 'Danni Primario' : 'Primary Dmg'} ({formatDamage(dagger.damageDice, effectiveDagger.damageBonus)})
              </button>

              {isTwfActive && (() => {
                const dexMod = effectiveAbilities.mods.dex
                const offhandPenalty = dexMod > 0 ? Math.ceil(dexMod * 0.5) : 0
                const offhandDmgBonus = effectiveDagger.damageBonus - offhandPenalty
                return (
                  <button
                    type="button"
                    onClick={() => {
                      const { count, sides, bonus } = parseDiceFormula(dagger.damageDice)
                      const res = rollInlineAndLog({
                        diceType: sides as DiceType,
                        count,
                        modifier: offhandDmgBonus + bonus,
                        label: `${dagger.name} ${isIt ? 'Danni Secondario (0.5×DES)' : 'Off-Hand Damage (0.5×DEX)'}`,
                      })
                      setDmgRoll(res)
                    }}
                    className="rounded-xl border border-secondary/45 bg-secondary/15 px-3 py-1.5 font-label text-xs font-bold text-secondary cursor-pointer"
                  >
                    {isIt ? 'Danni Secondario' : 'Off-Hand Dmg'} ({formatDamage(dagger.damageDice, offhandDmgBonus)})
                  </button>
                )
              })()}
            </>
          )}

          {isSneakActive && (
            useUnderhanded ? (
              <span className="rounded-xl border border-amber-400/50 bg-amber-500/20 px-3 py-1.5 font-label text-xs font-black text-amber-200">
                Underhanded Sneak: {calcUnderhandedDamage(3)} {isIt ? 'danni fissi!' : 'max damage!'}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const res = rollInlineAndLog({
                    diceType: 6,
                    count: 3,
                    modifier: 0,
                    label: 'Sneak Attack (3d6)',
                  })
                  setSneakRoll(res)
                }}
                className="rounded-xl border border-error/50 bg-error/20 px-3 py-1.5 font-label text-xs font-black text-error hover:bg-error/30 cursor-pointer"
              >
                {isIt ? 'Tira Furtivo (+3d6)' : 'Roll Sneak Attack (+3d6)'}
              </button>
            )
          )}
        </div>
        {dmgRoll && <InlineRollResultBadge result={dmgRoll} isIt={isIt} />}
        {sneakRoll && <InlineRollResultBadge result={sneakRoll} isIt={isIt} />}
      </StepCard>

      {/* STEP 4: DEBILITATING INJURY */}
      <StepCard
        stepNumber={4}
        title={isIt ? 'Ferita Debilitante (Debilitating Injury)' : 'Debilitating Injury'}
        actionBadge={isIt ? 'Gratuita su Furtivo' : 'Free on Sneak'}
        actionColor="amber"
        status={step4Status}
      >
        {!isSneakActive ? (
          <p className="font-label text-xs text-tertiary italic">
            {isIt ? 'Si attiva automaticamente dopo aver inflitto danni da Furtivo.' : 'Triggers automatically after dealing Sneak Attack damage.'}
          </p>
        ) : (
          <div className="space-y-2">
            <input
              type="text"
              value={debTarget}
              onChange={(e) => setDebTarget(e.target.value)}
              placeholder={isIt ? 'Nome bersaglio (opzionale)' : 'Target name (optional)'}
              className="w-full sm:w-64 rounded-lg border border-white/15 bg-surface-container px-2.5 py-1.5 font-label text-xs text-white focus:border-amber-400 focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'bewildered', label: 'Bewildered (−2 CA / −4 vs te)' },
                  { id: 'disoriented', label: 'Disoriented (−2 TxC / −4 vs te)' },
                  { id: 'hampered', label: isIt ? 'Hampered (Vel. ½, no passo 1,5m)' : 'Hampered (½ speed, no 5ft step)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    const next = debApplied === opt.id ? null : opt.id
                    setDebApplied(next)
                    applyDebilitatingInjury(char.id, next, debTarget.trim() || undefined)
                  }}
                  className={`rounded-xl border px-2.5 py-1.5 font-label text-[11px] font-bold cursor-pointer ${
                    debApplied === opt.id
                      ? 'border-amber-400 bg-amber-400 text-black'
                      : 'border-white/15 bg-surface-container text-tertiary hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </StepCard>
    </div>
  )
}

/* ========================================================================== */
/* 4. WITCH (Mazikeen) — Hex + Cackle                                         */
/* ========================================================================== */
export function WitchGuidedFlow({
  char,
  session,
  effectiveAbilities,
  isIt,
}: GuidedFlowProps) {
  const allCharacters = useCharacterStore((s) => s.characters)
  const { applyHex, removeHex, useCackle: triggerCackle, addCustomBuff, markRoundActionUsed } =
    useSessionStore()

  const witchState = session.classMechanics?.witch
  const activeHexes = witchState?.activeHexes ?? []
  const immunities = Array.isArray(witchState?.immuneTargets)
    ? witchState.immuneTargets
    : Array.isArray(witchState?.targetImmunities)
    ? witchState.targetImmunities
    : []
  const hexDc = calcHexDc(char.level ?? 5, effectiveAbilities.mods.int)

  const [hexType, setHexType] = useState<HexType>('evil-eye')
  const [targetName, setTargetName] = useState('')
  const [allyId, setAllyId] = useState('')
  const [evilEyeStat, setEvilEyeStat] = useState<EvilEyeTargetStat>('ac')
  const [targetSaved, setTargetSaved] = useState(false)
  const [appliedThisTurn, setAppliedThisTurn] = useState(false)
  const [cackledThisTurn, setCackledThisTurn] = useState(Boolean(witchState?.cackleUsedThisRound))

  const isImmune =
    targetName.trim().length > 0 && isTargetImmuneToHex(targetName.trim(), hexType, immunities)
  const duration = calcHexDuration(
    hexType,
    effectiveAbilities.mods.int,
    char.level ?? 5,
    targetSaved ? 'passed' : 'failed'
  )

  const step1Status: StepStatus = targetName.trim().length > 0 ? 'done' : 'active'
  const step2Status: StepStatus = appliedThisTurn ? 'done' : step1Status === 'done' ? 'active' : 'pending'
  const step3Status: StepStatus = cackledThisTurn ? 'done' : step2Status === 'done' ? 'active' : 'pending'

  return (
    <div className="space-y-3">
      {/* STEP 1: TARGET & IMMUNITY */}
      <StepCard
        stepNumber={1}
        title={isIt ? 'Scegli Fattura & Bersaglio (Controllo Immunità 24h)' : 'Pick Hex & Target (24h Immunity Check)'}
        actionBadge={`CD Volontà ${hexDc}`}
        actionColor="secondary"
        status={step1Status}
      >
        <div className="flex flex-wrap gap-1.5">
          {(['evil-eye', 'misfortune', 'slumber', 'fortune'] as HexType[]).map((ht) => (
            <button
              key={ht}
              type="button"
              onClick={() => setHexType(ht)}
              className={`rounded-xl border px-2.5 py-1 font-label text-xs font-bold uppercase cursor-pointer ${
                hexType === ht
                  ? 'border-secondary bg-secondary text-black'
                  : 'border-white/15 bg-surface-container text-tertiary hover:text-white'
              }`}
            >
              {ht.replace('-', ' ')}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hexType === 'fortune' ? (
            <select
              aria-label={isIt ? 'Seleziona compagno per Fortune' : 'Select ally for Fortune'}
              value={allyId}
              onChange={(e) => {
                setAllyId(e.target.value)
                const found = allCharacters.find((c) => c.id === e.target.value)
                if (found) setTargetName(found.name)
              }}
              className="rounded-lg border border-white/15 bg-surface-container px-2.5 py-1.5 font-label text-xs text-white"
            >
              <option value="">{isIt ? 'Seleziona Compagno' : 'Select Ally'}</option>
              {allCharacters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.class})
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={targetName}
              onChange={(e) => setTargetName(e.target.value)}
              placeholder={isIt ? 'Nome nemico (entro 9m)...' : 'Enemy name (within 30ft)...'}
              className="w-full sm:w-64 rounded-lg border border-white/15 bg-surface-container px-2.5 py-1.5 font-label text-xs text-white focus:border-secondary focus:outline-none"
            />
          )}

          {hexType === 'evil-eye' && (
            <select
              aria-label="Evil Eye stat"
              value={evilEyeStat}
              onChange={(e) => setEvilEyeStat(e.target.value as EvilEyeTargetStat)}
              className="rounded-lg border border-white/15 bg-surface-container px-2 py-1.5 font-label text-xs text-white"
            >
              <option value="ac">CA (−2)</option>
              <option value="attacks">{isIt ? 'Attacchi (−2)' : 'Attacks (−2)'}</option>
              <option value="saves">{isIt ? 'Tiri Salvezza (−2)' : 'Saves (−2)'}</option>
              <option value="skills">{isIt ? 'Abilità (−2)' : 'Skills (−2)'}</option>
              <option value="ability">{isIt ? 'Prove Caratt. (−2)' : 'Ability Checks (−2)'}</option>
            </select>
          )}
        </div>

        {isImmune && (
          <p className="flex items-center gap-1.5 rounded-lg border border-error/50 bg-error/15 px-3 py-1.5 font-label text-xs font-bold text-error">
            <span aria-hidden="true" className="material-symbols-outlined text-sm shrink-0">warning</span>
            <span>
              {targetName} {isIt ? `è già immune a ${hexType} per 24 ore!` : `is already immune to ${hexType} for 24h!`}
            </span>
          </p>
        )}
      </StepCard>

      {/* STEP 2: APPLY HEX */}
      <StepCard
        stepNumber={2}
        title={isIt ? `Lancia Fattura (Volontà CD ${hexDc})` : `Use Hex (Will DC ${hexDc})`}
        actionBadge="Standard"
        actionColor="primary"
        status={step2Status}
      >
        <div className="flex flex-wrap items-center gap-3">
          {hexType !== 'fortune' && (
            <label className="inline-flex items-center gap-1.5 font-label text-xs text-tertiary cursor-pointer">
              <input
                type="checkbox"
                checked={targetSaved}
                onChange={(e) => setTargetSaved(e.target.checked)}
                className="rounded border-white/20 text-secondary"
              />
              {isIt ? `Il bersaglio ha superato TS Volontà CD ${hexDc}` : `Target passed Will DC ${hexDc}`}
            </label>
          )}

          <button
            type="button"
            disabled={!targetName.trim() || isImmune}
            onClick={() => {
              markRoundActionUsed(char.id, 'standard')
              applyHex(char.id, {
                hexType,
                targetName: targetName.trim(),
                targetType: hexType === 'fortune' ? 'ally' : 'enemy',
                remainingRounds: duration,
                durationRounds: duration,
                isExtendableByCackle: hexType !== 'slumber',
                evilEyeStat: hexType === 'evil-eye' ? evilEyeStat : undefined,
                saveOutcome: targetSaved ? 'passed' : 'failed',
                allyCharacterId: hexType === 'fortune' && allyId ? allyId : undefined,
              })
              if (hexType === 'fortune' && allyId) {
                addCustomBuff(allyId, {
                  id: FORTUNE_HEX_BUFF_ID,
                  name: 'Fortune Hex (Reroll 1/round)',
                  active: true,
                  attackMod: 0,
                  damageMod: 0,
                  acMod: 0,
                  color: 'secondary',
                })
              }
              setAppliedThisTurn(true)
            }}
            className="rounded-xl border border-secondary/50 bg-secondary/20 px-3.5 py-2 font-label text-xs font-black text-secondary hover:bg-secondary/30 disabled:opacity-40 cursor-pointer"
          >
            {isIt
              ? `Applica ${hexType.replace('-', ' ')} (${duration} round)`
              : `Apply ${hexType.replace('-', ' ')} (${duration} rounds)`}
          </button>
        </div>

        {activeHexes.length > 0 && (
          <div className="space-y-1 pt-1 border-t border-white/10">
            {activeHexes.map((h) => (
              <div
                key={h.id}
                className="flex items-center justify-between rounded-lg border border-secondary/30 bg-secondary/10 px-2.5 py-1 font-label text-[11px]"
              >
                <span className="text-white">
                  <strong className="capitalize">{h.hexType.replace('-', ' ')}</strong> → {h.targetName} (
                  {h.remainingRounds ?? h.durationRounds} r)
                </span>
                <button
                  type="button"
                  onClick={() => removeHex(char.id, h.id)}
                  className="text-tertiary hover:text-error cursor-pointer"
                  aria-label={isIt ? `Rimuovi fattura su ${h.targetName}` : `Remove hex on ${h.targetName}`}
                  title={isIt ? 'Rimuovi fattura' : 'Remove hex'}
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-sm">close</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </StepCard>

      {/* STEP 3: CACKLE */}
      <StepCard
        stepNumber={3}
        title={isIt ? 'Risata (Cackle) — Estendi Fatture Attive' : 'Cackle — Extend Active Hexes'}
        actionBadge={isIt ? 'Movimento' : 'Move'}
        actionColor="secondary"
        status={step3Status}
        onSkip={() => setCackledThisTurn(true)}
        skipLabel={isIt ? 'Salta' : 'Skip'}
      >
        <button
          type="button"
          onClick={() => {
            triggerCackle(char.id, true)
            markRoundActionUsed(char.id, 'move')
            setCackledThisTurn(true)
          }}
          className="rounded-xl border border-secondary/50 bg-secondary/20 px-3.5 py-2 font-label text-xs font-black text-secondary hover:bg-secondary/30 cursor-pointer"
        >
          {isIt
            ? `Cackle (+1 round a tutte le fatture entro 9m · ${activeHexes.length} attive)`
            : `Cackle (+1 round to all hexes within 30ft · ${activeHexes.length} active)`}
        </button>
      </StepCard>
    </div>
  )
}

/* ========================================================================== */
/* 5. DRUID (Noorie) — Wild Shape + Spell/Fire Bolt/Natural + Ignis           */
/* ========================================================================== */
export function DruidGuidedFlow({
  char,
  session,
  effectiveAbilities,
  isIt,
}: GuidedFlowProps) {
  const {
    setWildShape,
    spendResource,
    recoverResource,
    prepareSpell,
    spendPreparedSpell,
    recoverPreparedSpell,
    markRoundActionUsed,
  } = useSessionStore()

  const activePreset = getActiveWildShapePreset(session.classMechanics)
  const wildShapeMax = char.dailyResources?.find((r) => r.id === 'wild-shape')?.total ?? 1
  const wildShapeSpent = session.spentResources?.['wild-shape'] ?? 0
  const fireBoltRes = char.dailyResources?.find((r) => /fire-bolt|fire bolt/i.test(`${r.id} ${r.name}`))
  const fireBoltMax = fireBoltRes?.total ?? 8
  const fireBoltSpent = fireBoltRes ? (session.spentResources?.[fireBoltRes.id] ?? 0) : 0
  const fireBoltRemaining = Math.max(0, fireBoltMax - fireBoltSpent)

  const [selectedForm, setSelectedForm] = useState<WildShapeFormId>('wolf')
  const [wsDone, setWsDone] = useState(false)
  const [mode, setMode] = useState<'spell' | 'firebolt' | 'natural'>(activePreset ? 'natural' : 'spell')
  const [selectedSpellId, setSelectedSpellId] = useState<string>(
    char.spells.find((s) => s.level >= 1)?.id ?? char.spells[0]?.id ?? ''
  )
  const [threatened, setThreatened] = useState<boolean | null>(null)
  const [concRoll, setConcRoll] = useState<RollResult | null>(null)
  const [srRoll, setSrRoll] = useState<RollResult | null>(null)
  const [actionRoll, setActionRoll] = useState<RollResult | null>(null)
  const [actionDmgRoll, setActionDmgRoll] = useState<RollResult | null>(null)
  const [ignisAtkRoll, setIgnisAtkRoll] = useState<RollResult | null>(null)
  const [ignisDmgRoll, setIgnisDmgRoll] = useState<RollResult | null>(null)
  const [ignisTripRoll, setIgnisTripRoll] = useState<RollResult | null>(null)

  const concentration = useMemo(
    () => calcCharacterConcentration(char, effectiveAbilities, { isDefensive: true, isIt }),
    [char, effectiveAbilities, isIt]
  )

  const selectedSpell = char.spells.find((s) => s.id === selectedSpellId)
  const spellPrepTotal = selectedSpell ? (session.preparedSpells?.[selectedSpell.id] ?? 0) : 0
  const spellPrepSpent = selectedSpell ? (session.spentPreparedSpells?.[selectedSpell.id] ?? 0) : 0
  const spellPrepRemaining = Math.max(0, spellPrepTotal - spellPrepSpent)
  const spellDc = selectedSpell
    ? calcSpellDc(
        selectedSpell.level,
        effectiveAbilities.mods.wis,
        getSpellFocusBonus(selectedSpell.school, char.feats)
      )
    : 15
  const spellDefDc = calcDefensiveCastingDc(selectedSpell?.level ?? 1)

  const naturalWeapons = useMemo(() => {
    if (!activePreset) return []
    return buildWildShapeWeapons(activePreset, char.baseAttackBonus[0] ?? 3, effectiveAbilities.mods.str)
  }, [activePreset, char.baseAttackBonus, effectiveAbilities.mods.str])

  const ignis = char.companions?.[0]
  const rangedTouchBonus = (char.baseAttackBonus[0] ?? 3) + effectiveAbilities.mods.dex
  const casterLevel = Math.max(1, char.level ?? 5)

  const step1Status: StepStatus = activePreset || wsDone ? 'done' : 'active'
  const step2Status: StepStatus = actionRoll || actionDmgRoll ? 'done' : step1Status === 'done' ? 'active' : 'pending'
  const step3Status: StepStatus = !ignis
    ? 'skipped'
    : ignisAtkRoll || ignisDmgRoll
    ? 'done'
    : step2Status === 'done'
    ? 'active'
    : 'pending'

  return (
    <div className="space-y-3">
      {/* STEP 1: WILD SHAPE */}
      <StepCard
        stepNumber={1}
        title={isIt ? 'Forma Selvatica (Wild Shape)' : 'Wild Shape'}
        actionBadge={isIt ? 'Standard · Opz.' : 'Standard · Opt.'}
        actionColor="primary"
        status={step1Status}
        summary={
          activePreset
            ? `${activePreset.name} (${activePreset.size}) · Natural Spell ✓`
            : isIt
            ? 'Forma Umanoide (Natural Spell permette di lanciare anche trasformata)'
            : 'Humanoid form (Natural Spell allows casting while shifted)'
        }
        onSkip={() => setWsDone(true)}
        skipLabel={isIt ? 'Resta così' : 'Keep form'}
      >
        {activePreset ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-label text-xs font-bold text-primary">
              {activePreset.name} (+{activePreset.naturalArmorBonus} CA Nat)
            </span>
            <button
              type="button"
              onClick={() => setWildShape(char.id, null)}
              className="rounded-lg border border-white/15 bg-surface-container px-2.5 py-1 font-label text-[10px] font-bold text-white cursor-pointer"
            >
              {isIt ? 'Ritorna Umanoide' : 'Revert Form'}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Wild Shape form"
              value={selectedForm}
              onChange={(e) => setSelectedForm(e.target.value as WildShapeFormId)}
              className="rounded-lg border border-white/15 bg-surface-container px-2.5 py-1.5 font-label text-xs text-white"
            >
              {Object.values(WILD_SHAPE_PRESETS).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.size} · +{p.naturalArmorBonus} CA)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                const preset = WILD_SHAPE_PRESETS[selectedForm]
                if (preset) {
                  setWildShape(char.id, preset)
                  spendResource(char.id, 'wild-shape', wildShapeMax)
                  setWsDone(true)
                }
              }}
              className="rounded-xl border border-primary/45 bg-primary/15 px-3 py-1.5 font-label text-xs font-bold text-primary cursor-pointer"
            >
              {isIt ? 'Trasformati' : 'Shift'}
            </button>
            {wildShapeSpent > 0 && (
              <button
                type="button"
                onClick={() => recoverResource(char.id, 'wild-shape')}
                className="rounded-lg border border-white/15 bg-surface-container px-2 py-1 font-label text-[10px] text-tertiary hover:text-white cursor-pointer"
              >
                +1 Uso
              </button>
            )}
          </div>
        )}
      </StepCard>

      {/* STEP 2: STANDARD ACTION BRANCH */}
      <StepCard
        stepNumber={2}
        title={isIt ? 'Azione Standard: Incantesimo, Fire Bolt o Mischia' : 'Standard Action: Spell, Fire Bolt or Melee'}
        actionBadge="Standard"
        actionColor="secondary"
        status={step2Status}
      >
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'spell', label: isIt ? 'Incantesimo' : 'Cast Spell' },
              { id: 'firebolt', label: `Fire Bolt (${fireBoltRemaining}/${fireBoltMax})` },
              ...(activePreset ? [{ id: 'natural' as const, label: isIt ? 'Attacchi Naturali' : 'Natural Attacks' }] : []),
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`rounded-xl border px-2.5 py-1 font-label text-xs font-bold cursor-pointer ${
                mode === m.id
                  ? 'border-secondary bg-secondary text-black'
                  : 'border-white/15 bg-surface-container text-tertiary hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {mode === 'spell' && (
          <div className="space-y-2.5">
            <select
              aria-label={isIt ? 'Scegli incantesimo' : 'Select spell'}
              value={selectedSpellId}
              onChange={(e) => setSelectedSpellId(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-surface-container px-2.5 py-1.5 font-label text-xs text-white"
            >
              {char.spells.map((s) => {
                const prep = session.preparedSpells?.[s.id] ?? 0
                const spent = session.spentPreparedSpells?.[s.id] ?? 0
                const rem = Math.max(0, prep - spent)
                return (
                  <option key={s.id} value={s.id}>
                    [L{s.level}] {s.name} {s.level > 0 ? `(${rem}/${prep})` : '(At-Will)'}
                  </option>
                )
              })}
            </select>

            {/* Inline prepare correction if forgot to prepare */}
            {selectedSpell && selectedSpell.level > 0 && spellPrepRemaining === 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-950/35 px-3 py-2 font-label text-[11px] text-amber-200">
                <span>
                  {spellPrepTotal === 0
                    ? isIt
                      ? `Dimenticato di preparare ${selectedSpell.name}?`
                      : `Forgot to prepare ${selectedSpell.name}?`
                    : isIt
                    ? `Usi di ${selectedSpell.name} esauriti.`
                    : `No uses left for ${selectedSpell.name}.`}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => prepareSpell(char.id, selectedSpell.id)}
                    className="rounded-lg border border-amber-400/50 bg-amber-400/20 px-2 py-1 text-[10px] font-bold text-amber-100 cursor-pointer"
                  >
                    {isIt ? '+1 Prepara al volo' : '+1 Prepare Now'}
                  </button>
                  {spellPrepSpent > 0 && (
                    <button
                      type="button"
                      onClick={() => recoverPreparedSpell(char.id, selectedSpell.id)}
                      className="rounded-lg border border-white/20 bg-surface-container px-2 py-1 text-[10px] font-bold text-white cursor-pointer"
                    >
                      {isIt ? 'Ripristina +1' : 'Recover +1'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Threatened? Defensive concentration */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-label text-[11px] text-tertiary">
                {isIt ? 'Minacciata in mischia?' : 'Threatened in melee?'}
              </span>
              <button
                type="button"
                onClick={() => setThreatened(true)}
                className={`rounded-lg border px-2 py-0.5 font-label text-[10px] font-bold cursor-pointer ${
                  threatened === true ? 'border-amber-400 bg-amber-400/20 text-amber-200' : 'border-white/10 text-tertiary'
                }`}
              >
                {isIt ? `Sì → Conc. ${formatSigned(concentration.total)} vs CD ${spellDefDc}` : `Yes → Conc. ${formatSigned(concentration.total)} vs DC ${spellDefDc}`}
              </button>
              <button
                type="button"
                onClick={() => setThreatened(false)}
                className={`rounded-lg border px-2 py-0.5 font-label text-[10px] font-bold cursor-pointer ${
                  threatened === false ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200' : 'border-white/10 text-tertiary'
                }`}
              >
                No
              </button>
            </div>

            {threatened === true && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const res = rollInlineAndLog({
                      diceType: 20,
                      count: 1,
                      modifier: concentration.total,
                      label: `Concentrazione Difensiva (${selectedSpell?.name ?? ''} · CD ${spellDefDc})`,
                      breakdown: concentration.breakdown,
                    })
                    setConcRoll(res)
                  }}
                  className="rounded-xl border border-amber-400/50 bg-amber-400/20 px-3 py-1.5 font-label text-xs font-bold text-amber-100 cursor-pointer"
                >
                  {isIt ? `Tira Concentrazione (${formatSigned(concentration.total)} vs CD ${spellDefDc})` : `Roll Concentration (${formatSigned(concentration.total)} vs DC ${spellDefDc})`}
                </button>
                {concRoll && <InlineRollResultBadge result={concRoll} dc={spellDefDc} isIt={isIt} />}
              </div>
            )}

            {selectedSpell && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    markRoundActionUsed(char.id, 'standard')
                    if (selectedSpell.level > 0 && spellPrepRemaining > 0) {
                      spendPreparedSpell(char.id, selectedSpell.id, spellPrepTotal)
                    }
                    if (selectedSpell.damageDice) {
                      const { count, sides, bonus } = parseDiceFormula(selectedSpell.damageDice)
                      setActionDmgRoll(
                        rollInlineAndLog({
                          diceType: sides as DiceType,
                          count,
                          modifier: (selectedSpell.damageBonus ?? 0) + bonus,
                          label: `${selectedSpell.name} ${isIt ? 'Danni' : 'Damage'}`,
                        })
                      )
                    } else {
                      setActionRoll(
                        rollInlineAndLog({
                          diceType: 20,
                          count: 1,
                          modifier: casterLevel,
                          label: `${selectedSpell.name} (LI +${casterLevel} vs RI)`,
                        })
                      )
                    }
                  }}
                  className="rounded-xl border border-primary/50 bg-primary/15 px-3 py-1.5 font-label text-xs font-bold text-primary cursor-pointer"
                >
                  {isIt ? `Lancia ${selectedSpell.name} (CD ${spellDc})` : `Cast ${selectedSpell.name} (DC ${spellDc})`}
                </button>

                {selectedSpell.spellResistance && (
                  <button
                    type="button"
                    onClick={() => {
                      setSrRoll(
                        rollInlineAndLog({
                          diceType: 20,
                          count: 1,
                          modifier: casterLevel,
                          label: `${selectedSpell.name} vs RI (LI +${casterLevel})`,
                        })
                      )
                    }}
                    className="rounded-lg border border-white/15 bg-surface-container px-2.5 py-1.5 font-label text-[11px] font-bold text-white cursor-pointer"
                  >
                    RI (1d20 +{casterLevel})
                  </button>
                )}
              </div>
            )}
            {srRoll && <InlineRollResultBadge result={srRoll} isIt={isIt} />}
            {actionRoll && <InlineRollResultBadge result={actionRoll} isIt={isIt} />}
            {actionDmgRoll && <InlineRollResultBadge result={actionDmgRoll} isIt={isIt} />}
          </div>
        )}

        {mode === 'firebolt' && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={fireBoltRemaining <= 0}
                onClick={() => {
                  markRoundActionUsed(char.id, 'standard')
                  if (fireBoltRes) spendResource(char.id, fireBoltRes.id, fireBoltMax)
                  setActionRoll(
                    rollInlineAndLog({
                      diceType: 20,
                      count: 1,
                      modifier: rangedTouchBonus,
                      label: `Fire Bolt (${isIt ? 'Contatto a Distanza' : 'Ranged Touch'})`,
                    })
                  )
                }}
                className="rounded-xl border border-primary/50 bg-primary/15 px-3 py-1.5 font-label text-xs font-bold text-primary disabled:opacity-40 cursor-pointer"
              >
                {isIt ? `Tira Contatto (${formatSigned(rangedTouchBonus)})` : `Roll Ranged Touch (${formatSigned(rangedTouchBonus)})`}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActionDmgRoll(
                    rollInlineAndLog({
                      diceType: 6,
                      count: 1,
                      modifier: Math.floor((char.level ?? 5) / 2),
                      label: 'Fire Bolt (Fire)',
                    })
                  )
                }}
                className="rounded-xl border border-secondary/45 bg-secondary/15 px-3 py-1.5 font-label text-xs font-bold text-secondary cursor-pointer"
              >
                {isIt ? `Danni (1d6+${Math.floor((char.level ?? 5) / 2)})` : `Damage (1d6+${Math.floor((char.level ?? 5) / 2)})`}
              </button>
            </div>
            {actionRoll && <InlineRollResultBadge result={actionRoll} isIt={isIt} />}
            {actionDmgRoll && <InlineRollResultBadge result={actionDmgRoll} isIt={isIt} />}
          </div>
        )}

        {mode === 'natural' && naturalWeapons.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              {naturalWeapons.map((nw) => (
                <button
                  key={nw.id}
                  type="button"
                  onClick={() => {
                    markRoundActionUsed(char.id, 'standard')
                    setActionRoll(
                      rollInlineAndLog({
                        diceType: 20,
                        count: 1,
                        modifier: nw.attackBonus[0] ?? 0,
                        label: `${nw.name} (${activePreset?.name ?? ''})`,
                      })
                    )
                  }}
                  className="rounded-xl border border-primary/45 bg-primary/15 px-3 py-1.5 font-label text-xs font-bold text-primary cursor-pointer"
                >
                  {nw.name} ({formatSigned(nw.attackBonus[0] ?? 0)})
                </button>
              ))}
            </div>
            {actionRoll && <InlineRollResultBadge result={actionRoll} isIt={isIt} />}
          </div>
        )}
      </StepCard>

      {/* STEP 3: COMPANION IGNIS */}
      {ignis && (
        <StepCard
          stepNumber={3}
          title={isIt ? `Compagno Animale: ${ignis.name}` : `Animal Companion: ${ignis.name}`}
          actionBadge={isIt ? 'Turno Compagno' : 'Companion Turn'}
          actionColor="amber"
          status={step3Status}
        >
          <div className="flex flex-wrap items-center gap-2">
            {ignis.attacks.map((atk) => (
              <div key={atk.name} className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setIgnisAtkRoll(
                      rollInlineAndLog({
                        diceType: 20,
                        count: 1,
                        modifier: atk.bonus,
                        label: `${ignis.name} — ${atk.name}`,
                      })
                    )
                  }
                  className="rounded-xl border border-primary/45 bg-primary/15 px-3 py-1.5 font-label text-xs font-bold text-primary cursor-pointer"
                >
                  {atk.name} ({formatSigned(atk.bonus)})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const parsed = parseDiceFormula(atk.damageDice)
                    setIgnisDmgRoll(
                      rollInlineAndLog({
                        diceType: parsed.sides as DiceType,
                        count: parsed.count,
                        modifier: atk.damageBonus ?? parsed.bonus,
                        label: `${ignis.name} — ${atk.name} ${isIt ? 'Danni' : 'Dmg'}`,
                      })
                    )
                  }}
                  className="rounded-xl border border-secondary/45 bg-secondary/15 px-3 py-1.5 font-label text-xs font-bold text-secondary cursor-pointer"
                >
                  {isIt ? 'Danni' : 'Dmg'} ({atk.damageDice})
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setIgnisTripRoll(
                  rollInlineAndLog({
                    diceType: 20,
                    count: 1,
                    modifier: ignis.attacks[0]?.bonus ?? 4,
                    label: `${ignis.name} — ${isIt ? 'Sbilanciare (Trip Gratis)' : 'Free Trip (CMB)'}`,
                  })
                )
              }
              className="rounded-xl border border-amber-400/45 bg-amber-400/15 px-3 py-1.5 font-label text-xs font-bold text-amber-200 cursor-pointer"
            >
              {isIt ? 'Prova Trip Gratis' : 'Free Trip Check'}
            </button>
          </div>
          {ignisAtkRoll && <InlineRollResultBadge result={ignisAtkRoll} isIt={isIt} />}
          {ignisDmgRoll && <InlineRollResultBadge result={ignisDmgRoll} isIt={isIt} />}
          {ignisTripRoll && <InlineRollResultBadge result={ignisTripRoll} isIt={isIt} />}
        </StepCard>
      )}
    </div>
  )
}

/* ========================================================================== */
/* 6. GENERIC FALLBACK — Any other character                                  */
/* ========================================================================== */
export function GenericGuidedFlow({
  char,
  session,
  effectiveAbilities,
  allBuffs,
  activeBuffIds,
  isIt,
}: GuidedFlowProps) {
  const { toggleBuff, markRoundActionUsed } = useSessionStore()
  const [buffsDone, setBuffsDone] = useState(false)
  const [concRoll, setConcRoll] = useState<RollResult | null>(null)
  const [atkRoll, setAtkRoll] = useState<RollResult | null>(null)
  const [dmgRoll, setDmgRoll] = useState<RollResult | null>(null)

  const weapon = char.weapons[0]
  const effective = useMemo(() => {
    if (!weapon) return null
    return calcEffectiveWeaponStats(
      weapon,
      char.abilities,
      effectiveAbilities,
      session.conditions,
      allBuffs,
      activeBuffIds
    )
  }, [weapon, char.abilities, effectiveAbilities, session.conditions, allBuffs, activeBuffIds])

  const isCaster = (char.spells?.length ?? 0) > 0
  const concentration = useMemo(
    () => calcCharacterConcentration(char, effectiveAbilities, { isDefensive: true, isIt }),
    [char, effectiveAbilities, isIt]
  )

  return (
    <div className="space-y-3">
      <StepCard
        stepNumber={1}
        title={isIt ? 'Verifica Buff Attivi' : 'Check Active Buffs'}
        actionBadge={isIt ? 'Gratuita / Veloce' : 'Free / Swift'}
        actionColor="amber"
        status={buffsDone ? 'done' : 'active'}
        onSkip={() => setBuffsDone(true)}
        skipLabel={isIt ? 'Avanti' : 'Next'}
      >
        <div className="flex flex-wrap gap-1.5">
          {char.buffs.slice(0, 6).map((b) => {
            const on = activeBuffIds.includes(b.id)
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  toggleBuff(char.id, b.id)
                  setBuffsDone(true)
                }}
                className={`rounded-xl border px-2.5 py-1 font-label text-xs font-bold cursor-pointer ${
                  on
                    ? 'border-primary bg-primary text-black'
                    : 'border-white/15 bg-surface-container text-tertiary hover:text-white'
                }`}
              >
                {on ? `✓ ${b.name}` : b.name}
              </button>
            )
          })}
        </div>
      </StepCard>

      {isCaster && (
        <StepCard
          stepNumber={2}
          title={isIt ? 'Concentrazione Difensiva (se lanci)' : 'Defensive Concentration (if casting)'}
          actionBadge="Check"
          actionColor="secondary"
          status={concRoll ? 'done' : buffsDone ? 'active' : 'pending'}
        >
          <button
            type="button"
            onClick={() =>
              setConcRoll(
                rollInlineAndLog({
                  diceType: 20,
                  count: 1,
                  modifier: concentration.total,
                  label: isIt ? 'Concentrazione Difensiva' : 'Defensive Concentration',
                  breakdown: concentration.breakdown,
                })
              )
            }
            className="rounded-xl border border-secondary/45 bg-secondary/15 px-3 py-1.5 font-label text-xs font-bold text-secondary cursor-pointer"
          >
            {isIt
              ? `Tira Concentrazione (${formatSigned(concentration.total)} · CD 15+2×Liv)`
              : `Roll Concentration (${formatSigned(concentration.total)} · DC 15+2×Lvl)`}
          </button>
          {concRoll && <InlineRollResultBadge result={concRoll} isIt={isIt} />}
        </StepCard>
      )}

      {weapon && effective && (
        <StepCard
          stepNumber={isCaster ? 3 : 2}
          title={isIt ? `Attacco (${weapon.name})` : `Attack (${weapon.name})`}
          actionBadge="Standard"
          actionColor="primary"
          status={atkRoll || dmgRoll ? 'done' : buffsDone ? 'active' : 'pending'}
        >
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                markRoundActionUsed(char.id, 'standard')
                setAtkRoll(
                  rollInlineAndLog({
                    diceType: 20,
                    count: 1,
                    modifier: effective.attackBonus[0] ?? 0,
                    label: `${weapon.name} ${isIt ? 'Attacco' : 'Attack'}`,
                    critRange: weapon.critRange,
                    critMultiplier: weapon.critMultiplier,
                    breakdown: effective.attackBreakdown,
                  })
                )
              }}
              className="rounded-xl border border-primary/50 bg-primary/15 px-3 py-2 font-label text-xs font-black text-primary cursor-pointer"
            >
              TxC ({formatSigned(effective.attackBonus[0] ?? 0)})
            </button>
            <button
              type="button"
              onClick={() => {
                const { count, sides, bonus } = parseDiceFormula(weapon.damageDice)
                setDmgRoll(
                  rollInlineAndLog({
                    diceType: sides as DiceType,
                    count,
                    modifier: effective.damageBonus + bonus,
                    label: `${weapon.name} ${isIt ? 'Danni' : 'Damage'}`,
                    breakdown: effective.damageBreakdown,
                  })
                )
              }}
              className="rounded-xl border border-secondary/45 bg-secondary/15 px-3 py-2 font-label text-xs font-bold text-secondary cursor-pointer"
            >
              {isIt ? 'Danni' : 'Damage'} ({formatDamage(weapon.damageDice, effective.damageBonus)})
            </button>
          </div>
          {atkRoll && <InlineRollResultBadge result={atkRoll} isIt={isIt} />}
          {dmgRoll && <InlineRollResultBadge result={dmgRoll} isIt={isIt} />}
        </StepCard>
      )}
    </div>
  )
}
