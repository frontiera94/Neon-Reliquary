import { useMemo, useState } from 'react'
import type { FullCharacter } from '../../../store/useCharacterStore'
import type { SessionState } from '../../../types/session'
import type { BuffToggle } from '../../../types/combat'
import type { DiceType, RollResult } from '../../../types/dice'
import { useSessionStore } from '../../../store/useSessionStore'
import { calcEffectiveWeaponStats, type EffectiveAbilities } from '../../../lib/stat-calc'
import { buildHeldSpellstrike, calcSpellstrikeAttackBonus } from '../../../lib/class-combat'
import { parseDiceFormula } from '../../../lib/dice-engine'
import { formatDamage } from '../../../lib/combat-calc'
import {
  calcCharacterConcentration,
  formatSigned,
  getMagusSpellstrikeOptions,
} from '../../../lib/guided-turn'
import { StepCard, InlineRollResultBadge, type StepStatus } from './StepCard'
import { rollInlineAndLog } from './roll-inline'

export interface GuidedFlowProps {
  char: FullCharacter
  session: SessionState
  effectiveAbilities: EffectiveAbilities
  allBuffs: BuffToggle[]
  activeBuffIds: string[]
  isIt: boolean
}

export function MagusGuidedFlow({
  char,
  session,
  effectiveAbilities,
  allBuffs,
  activeBuffIds,
  isIt,
}: GuidedFlowProps) {
  const {
    activateArcaneWeapon,
    setSpellCombat,
    setHeldSpellstrike,
    consumeSpellstrikeCharge,
    spendResource,
    recoverResource,
    prepareSpell,
    spendPreparedSpell,
    recoverPreparedSpell,
    markRoundActionUsed,
  } = useSessionStore()

  const magusState = session.classMechanics?.magus
  const arcaneEnhancement = 1 + Math.floor(Math.max(0, (char.level ?? 1) - 1) / 4)
  const arcanePoolMax = char.dailyResources?.find((r) => r.id === 'arcane-pool')?.total ?? 6
  const arcanePoolSpent = session.spentResources?.['arcane-pool'] ?? 0
  const arcanePoolRemaining = Math.max(0, arcanePoolMax - arcanePoolSpent)

  const arcaneWeaponActive = Boolean(
    magusState?.arcanePoolWeapon?.active ||
      (magusState?.arcaneWeaponActive && (magusState?.arcaneWeaponRoundsLeft ?? 0) > 0) ||
      session.activeBuffIds.includes('arcane-pool-weapon')
  )
  const isSpellCombatActive = Boolean(magusState?.spellCombatActive)
  const defensiveSacrifice = magusState?.defensiveCastingSacrifice ?? 0
  const heldSpellstrike = magusState?.heldSpellstrike

  const spellOptions = useMemo(() => getMagusSpellstrikeOptions(char, session), [char, session])

  // Local step state
  const [selectedSpellId, setSelectedSpellId] = useState<string>(
    heldSpellstrike?.spellId ?? spellOptions[0]?.id ?? 'shocking-grasp'
  )
  const [spellCommitted, setSpellCommitted] = useState(false)
  const [spentSpellIdThisTurn, setSpentSpellIdThisTurn] = useState<string | null>(null)
  const [swiftDone, setSwiftDone] = useState(false)
  const [threatened, setThreatened] = useState<boolean | null>(null)
  const [concRoll, setConcRoll] = useState<RollResult | null>(null)
  const [concOutcome, setConcOutcome] = useState<'pass' | 'fail' | null>(null)
  const [hasSr, setHasSr] = useState<boolean | null>(null)
  const [srRoll, setSrRoll] = useState<RollResult | null>(null)
  const [srOutcome, setSrOutcome] = useState<'pass' | 'fail' | null>(null)

  const [ssAttackRoll, setSsAttackRoll] = useState<RollResult | null>(null)
  const [ssConfirmRoll, setSsConfirmRoll] = useState<RollResult | null>(null)
  const [ssOutcome, setSsOutcome] = useState<'hit' | 'crit' | 'miss' | null>(null)
  const [ssWeaponDmgRoll, setSsWeaponDmgRoll] = useState<RollResult | null>(null)
  const [ssSpellDmgRoll, setSsSpellDmgRoll] = useState<RollResult | null>(null)

  const [scAttackRoll, setScAttackRoll] = useState<RollResult | null>(null)
  const [scConfirmRoll, setScConfirmRoll] = useState<RollResult | null>(null)
  const [scOutcome, setScOutcome] = useState<'hit' | 'crit' | 'miss' | null>(null)
  const [scWeaponDmgRoll, setScWeaponDmgRoll] = useState<RollResult | null>(null)
  const [scSpellDmgRoll, setScSpellDmgRoll] = useState<RollResult | null>(null)

  const selectedSpell =
    spellOptions.find((s) => s.id === selectedSpellId) ?? spellOptions[0]

  const primaryWeapon =
    char.weapons.find((w) => w.type === 'melee') ?? char.weapons[0]

  const effectiveWeapon = useMemo(() => {
    if (!primaryWeapon) return null
    return calcEffectiveWeaponStats(
      primaryWeapon,
      char.abilities,
      effectiveAbilities,
      session.conditions,
      allBuffs,
      activeBuffIds
    )
  }, [primaryWeapon, char.abilities, effectiveAbilities, session.conditions, allBuffs, activeBuffIds])

  const concentration = useMemo(
    () =>
      calcCharacterConcentration(char, effectiveAbilities, {
        isDefensive: true,
        sacrifice: isSpellCombatActive ? defensiveSacrifice : 0,
        isIt,
      }),
    [char, effectiveAbilities, isSpellCombatActive, defensiveSacrifice, isIt]
  )

  const casterLevel = Math.max(1, char.level ?? 1)
  const spellLost = concOutcome === 'fail'
  const srBlocked = srOutcome === 'fail'

  // Determine step statuses
  const step1Status: StepStatus = arcaneWeaponActive || swiftDone ? 'done' : 'active'
  const step2Status: StepStatus =
    spellCommitted || (isSpellCombatActive && heldSpellstrike)
      ? 'done'
      : step1Status === 'done'
      ? 'active'
      : 'pending'
  const step3Status: StepStatus =
    threatened === false
      ? 'skipped'
      : concOutcome !== null
      ? 'done'
      : step2Status === 'done'
      ? 'active'
      : 'pending'
  const step4Status: StepStatus =
    spellLost || hasSr === false || !selectedSpell?.spellResistance
      ? 'skipped'
      : srOutcome !== null
      ? 'done'
      : step3Status === 'done' || step3Status === 'skipped'
      ? 'active'
      : 'pending'
  const step5Status: StepStatus =
    spellLost || srBlocked
      ? 'skipped'
      : ssOutcome !== null
      ? 'done'
      : step4Status === 'done' || step4Status === 'skipped'
      ? 'active'
      : 'pending'
  const step6Status: StepStatus =
    scOutcome !== null
      ? 'done'
      : step5Status === 'done' || step5Status === 'skipped'
      ? 'active'
      : 'pending'

  const spentSpellsForRecall = useMemo(() => {
    const entries = Object.entries(session.spentPreparedSpells ?? {}).filter(([, count]) => count > 0)
    return entries
      .map(([id]) => char.spells.find((s) => s.id === id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s))
  }, [session.spentPreparedSpells, char.spells])

  const handleArmAndCommitSpell = (consumeUse: boolean) => {
    if (!selectedSpell || spellCommitted) return
    if (!isSpellCombatActive) {
      setSpellCombat(char.id, true, defensiveSacrifice)
    }
    if (!selectedSpell.isCantrip) {
      const built = buildHeldSpellstrike(selectedSpell.id, casterLevel)
      if (built) setHeldSpellstrike(char.id, built)
      if (consumeUse && selectedSpell.preparedRemaining > 0) {
        spendPreparedSpell(char.id, selectedSpell.id, selectedSpell.preparedTotal)
        setSpentSpellIdThisTurn(selectedSpell.id)
      }
    }
    markRoundActionUsed(char.id, 'fullRound')
    setSpellCommitted(true)
  }

  const handleConcentrationOutcome = (outcome: 'pass' | 'fail') => {
    setConcOutcome(outcome)
    if (outcome === 'fail') {
      // PF1e: failing defensive concentration loses the spell, so clear any held Spellstrike charge
      setHeldSpellstrike(char.id, null)
    }
  }

  const handleRollWeaponAttack = (
    target: 'spellstrike' | 'normal'
  ) => {
    if (!primaryWeapon || !effectiveWeapon) return
    const bonus = effectiveWeapon.attackBonus[0] ?? 0
    const res = rollInlineAndLog({
      diceType: 20,
      count: 1,
      modifier: bonus,
      label:
        target === 'spellstrike'
          ? `${primaryWeapon.name} (Spellstrike: ${selectedSpell?.name ?? ''})`
          : `${primaryWeapon.name} (${isIt ? 'Attacco Spell Combat' : 'Spell Combat Attack'})`,
      critRange: primaryWeapon.critRange,
      critMultiplier: primaryWeapon.critMultiplier,
      breakdown: effectiveWeapon.attackBreakdown,
    })
    if (target === 'spellstrike') {
      setSsAttackRoll(res)
      setSsConfirmRoll(null)
    } else {
      setScAttackRoll(res)
      setScConfirmRoll(null)
    }
  }

  const handleConfirmCrit = (target: 'spellstrike' | 'normal') => {
    if (!primaryWeapon || !effectiveWeapon) return
    const bonus = effectiveWeapon.attackBonus[0] ?? 0
    const res = rollInlineAndLog({
      diceType: 20,
      count: 1,
      modifier: bonus,
      label: `${primaryWeapon.name} (${isIt ? 'Conferma Critico' : 'Crit Confirm'})`,
      breakdown: effectiveWeapon.attackBreakdown,
    })
    if (target === 'spellstrike') setSsConfirmRoll(res)
    else setScConfirmRoll(res)
  }

  const handleRollWeaponDamage = (target: 'spellstrike' | 'normal', isCrit: boolean) => {
    if (!primaryWeapon || !effectiveWeapon) return
    const { count, sides, bonus } = parseDiceFormula(primaryWeapon.damageDice)
    const mult = isCrit ? (primaryWeapon.critMultiplier ?? 2) : 1
    const res = rollInlineAndLog({
      diceType: sides as DiceType,
      count: count * mult,
      modifier: (effectiveWeapon.damageBonus + bonus) * mult,
      label: `${primaryWeapon.name} ${isIt ? 'Danni' : 'Damage'}${isCrit ? ` [CRIT x${mult}]` : ''}`,
      breakdown: effectiveWeapon.damageBreakdown,
    })
    if (target === 'spellstrike') setSsWeaponDmgRoll(res)
    else setScWeaponDmgRoll(res)
  }

  const handleRollSpellDamage = (target: 'spellstrike' | 'normal', isCrit: boolean) => {
    if (!selectedSpell || !selectedSpell.damageDice) return
    const { count, sides, bonus } = parseDiceFormula(selectedSpell.damageDice)
    // PF1e Spellstrike rule: spell damage always multiplies by x2 on a confirmed crit
    const mult = isCrit ? 2 : 1
    const res = rollInlineAndLog({
      diceType: sides as DiceType,
      count: count * mult,
      modifier: (selectedSpell.damageBonus + bonus) * mult,
      label: `${selectedSpell.name} (${selectedSpell.damageType})${isCrit ? ' [CRIT x2]' : ''}`,
    })
    if (heldSpellstrike) {
      consumeSpellstrikeCharge(char.id)
    }
    if (target === 'spellstrike') setSsSpellDmgRoll(res)
    else setScSpellDmgRoll(res)
  }

  const metalBonusActive = Boolean(heldSpellstrike?.metalBonusActive)
  const metalBonusValue = calcSpellstrikeAttackBonus(heldSpellstrike)

  return (
    <div className="space-y-3">
      {/* STEP 1: SWIFT ACTION — ARCANE POOL / SPELL RECALL */}
      <StepCard
        stepNumber={1}
        title={isIt ? 'Azione Veloce: Arcane Pool o Recall' : 'Swift Action: Arcane Pool or Recall'}
        actionBadge={isIt ? 'Veloce · Opz.' : 'Swift · Opt.'}
        actionColor="secondary"
        status={step1Status}
        summary={
          arcaneWeaponActive
            ? isIt
              ? `Arma Arcana +${arcaneEnhancement} già attiva · Pool ${arcanePoolRemaining}/${arcanePoolMax}`
              : `Arcane Weapon +${arcaneEnhancement} active · Pool ${arcanePoolRemaining}/${arcanePoolMax}`
            : `Arcane Pool: ${arcanePoolRemaining}/${arcanePoolMax}`
        }
        onSkip={() => setSwiftDone(true)}
        skipLabel={isIt ? 'Salta' : 'Skip'}
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!arcaneWeaponActive && arcanePoolRemaining <= 0}
            onClick={() => {
              if (arcaneWeaponActive) {
                activateArcaneWeapon(char.id, 0)
              } else {
                activateArcaneWeapon(char.id, arcaneEnhancement)
                spendResource(char.id, 'arcane-pool', arcanePoolMax)
                setSwiftDone(true)
              }
            }}
            className={`rounded-xl border px-3 py-1.5 font-label text-xs font-bold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              arcaneWeaponActive
                ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                : 'border-primary/40 bg-primary/15 text-primary hover:bg-primary/25'
            }`}
          >
            {arcaneWeaponActive
              ? isIt
                ? `Arma Arcana +${arcaneEnhancement} Attiva (Disattiva)`
                : `Arcane Weapon +${arcaneEnhancement} Active (Disable)`
              : isIt
              ? `Potenzia Arma +${arcaneEnhancement} (1 pt Pool)`
              : `Enhance Weapon +${arcaneEnhancement} (1 Pool pt)`}
          </button>

          {/* Inline correction: recover Pool point if clicked by mistake or forgotten rest */}
          {arcanePoolSpent > 0 && (
            <button
              type="button"
              onClick={() => recoverResource(char.id, 'arcane-pool')}
              className="rounded-lg border border-white/15 bg-surface-container px-2 py-1 font-label text-[10px] font-bold text-tertiary hover:text-white transition-colors cursor-pointer"
              title={isIt ? 'Correzione: ripristina 1 punto Arcane Pool' : 'Correction: recover 1 Arcane Pool point'}
            >
              +1 Pool
            </button>
          )}
        </div>

        {/* Spell Recall */}
        {spentSpellsForRecall.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/10">
            <span className="font-label text-[10px] uppercase tracking-wider text-secondary font-bold">
              Spell Recall:
            </span>
            {spentSpellsForRecall.map((sp) => {
              const cost = Math.max(1, sp.level)
              const canAfford = arcanePoolRemaining >= cost
              return (
                <button
                  key={sp.id}
                  type="button"
                  disabled={!canAfford}
                  onClick={() => {
                    recoverPreparedSpell(char.id, sp.id)
                    for (let i = 0; i < cost; i++) {
                      spendResource(char.id, 'arcane-pool', arcanePoolMax)
                    }
                    setSwiftDone(true)
                  }}
                  className="rounded-lg border border-secondary/35 bg-secondary/10 px-2 py-1 font-label text-[10px] font-bold text-secondary hover:bg-secondary/20 disabled:opacity-40 cursor-pointer"
                >
                  {sp.name} ({cost} pt)
                </button>
              )
            })}
          </div>
        )}
      </StepCard>

      {/* STEP 2: SETUP SPELL COMBAT & TOUCH SPELL (WITH INLINE PREPARE CORRECTION) */}
      <StepCard
        stepNumber={2}
        title={isIt ? 'Setup Spell Combat & Incantesimo' : 'Spell Combat & Spell Setup'}
        actionBadge={isIt ? 'Round Completo' : 'Full-Round'}
        actionColor="primary"
        status={step2Status}
        summary={
          selectedSpell
            ? `${selectedSpell.name} (CD Dif. ${selectedSpell.defensiveDc}) · TxC ${formatSigned(-(2 + defensiveSacrifice))}`
            : undefined
        }
      >
        {/* Spell picker */}
        <div className="flex flex-wrap gap-1.5">
          {spellOptions.map((sp) => {
            const isSel = sp.id === selectedSpell?.id
            return (
              <button
                key={sp.id}
                type="button"
                onClick={() => {
                  setSelectedSpellId(sp.id)
                  setSpellCommitted(false)
                }}
                className={`rounded-xl border px-2.5 py-1.5 font-label text-xs font-bold transition-all cursor-pointer ${
                  isSel
                    ? 'border-secondary bg-secondary/20 text-white shadow-[0_0_12px_rgba(217,70,239,0.25)]'
                    : 'border-white/10 bg-surface-container text-tertiary hover:text-white'
                }`}
              >
                <span>{sp.name}</span>
                {!sp.isCantrip && (
                  <span
                    className={`ml-1.5 text-[10px] ${
                      sp.preparedRemaining > 0 ? 'text-primary' : 'text-amber-300'
                    }`}
                  >
                    ({sp.preparedRemaining}/{sp.preparedTotal})
                  </span>
                )}
              </button>
            )
          })}
        </div>

        {/* Inline correction if player forgot to prepare the spell or spent all copies */}
        {selectedSpell && !selectedSpell.isCantrip && selectedSpell.preparedRemaining === 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-950/35 px-3 py-2 font-label text-[11px] text-amber-200">
            <div className="flex items-center gap-1.5">
              <span aria-hidden="true" className="material-symbols-outlined text-sm text-amber-400">edit_note</span>
              <span>
                {selectedSpell.preparedTotal === 0
                  ? isIt
                    ? `Dimenticato di preparare ${selectedSpell.name}?`
                    : `Forgot to prepare ${selectedSpell.name}?`
                  : isIt
                  ? `Usi di ${selectedSpell.name} esauriti (${selectedSpell.preparedSpent}/${selectedSpell.preparedTotal}).`
                  : `No uses left for ${selectedSpell.name} (${selectedSpell.preparedSpent}/${selectedSpell.preparedTotal}).`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => prepareSpell(char.id, selectedSpell.id)}
                className="rounded-lg border border-amber-400/50 bg-amber-400/20 px-2 py-1 font-label text-[10px] font-bold text-amber-100 hover:bg-amber-400/30 cursor-pointer"
              >
                {isIt ? '+1 Prepara al volo' : '+1 Prepare Now'}
              </button>
              {selectedSpell.preparedSpent > 0 && (
                <button
                  type="button"
                  onClick={() => recoverPreparedSpell(char.id, selectedSpell.id)}
                  className="rounded-lg border border-white/20 bg-surface-container px-2 py-1 font-label text-[10px] font-bold text-white hover:bg-white/10 cursor-pointer"
                >
                  {isIt ? 'Ripristina +1 uso' : 'Recover +1 use'}
                </button>
              )}
            </div>
          </div>
        )}

        {selectedSpell && (selectedSpell.noteIt || selectedSpell.noteEn) && (
          <p className="font-label text-[11px] text-tertiary">
            {isIt ? selectedSpell.noteIt : selectedSpell.noteEn}
          </p>
        )}

        {/* Defensive casting sacrifice */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-label text-[11px] text-tertiary mr-1">
            {isIt ? 'Sacrificio Difensivo (Spell Combat):' : 'Defensive Sacrifice (Spell Combat):'}
          </span>
          {[0, 1, 2, 3, 4].map((pts) => (
            <button
              key={pts}
              type="button"
              onClick={() => setSpellCombat(char.id, true, pts)}
              className={`rounded-lg px-2 py-1 font-label text-[10px] font-bold transition-all cursor-pointer ${
                defensiveSacrifice === pts && isSpellCombatActive
                  ? 'border border-secondary bg-secondary text-black'
                  : 'border border-white/10 bg-surface-container text-tertiary hover:text-white'
              }`}
            >
              -{pts} TxC / +{pts} Conc
            </button>
          ))}
        </div>

        {/* Commit / Undo controls */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={spellCommitted}
            onClick={() => handleArmAndCommitSpell(true)}
            className="rounded-xl border border-primary/50 bg-primary/20 px-3.5 py-2 font-label text-xs font-bold uppercase tracking-wider text-primary hover:bg-primary/30 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-default"
          >
            {spellCommitted
              ? isIt
                ? '✓ Spell Combat & Carica Attivi'
                : '✓ Spell Combat & Charge Active'
              : selectedSpell && !selectedSpell.isCantrip && selectedSpell.preparedRemaining > 0
              ? isIt
                ? `Attiva Spell Combat & Carica ${selectedSpell.name}`
                : `Enable Spell Combat & Arm ${selectedSpell.name}`
              : isIt
              ? `Attiva Spell Combat (${selectedSpell?.name ?? ''})`
              : `Enable Spell Combat (${selectedSpell?.name ?? ''})`}
          </button>

          {(isSpellCombatActive || heldSpellstrike || spellCommitted) && (
            <button
              type="button"
              onClick={() => {
                setSpellCombat(char.id, false, 0)
                setHeldSpellstrike(char.id, null)
                if (spentSpellIdThisTurn) {
                  recoverPreparedSpell(char.id, spentSpellIdThisTurn)
                  setSpentSpellIdThisTurn(null)
                }
                setSpellCommitted(false)
              }}
              className="rounded-lg border border-white/10 bg-surface-container px-2.5 py-1.5 font-label text-[10px] font-bold text-tertiary hover:text-white cursor-pointer"
            >
              {isIt ? 'Annulla Setup' : 'Undo Setup'}
            </button>
          )}
        </div>
      </StepCard>

      {/* STEP 3: DEFENSIVE CONCENTRATION CHECK (IF THREATENED) */}
      <StepCard
        stepNumber={3}
        title={isIt ? 'Sei minacciato in mischia? → Concentrazione' : 'Threatened in melee? → Concentration'}
        actionBadge={isIt ? `Check · CD ${selectedSpell?.defensiveDc ?? 17}` : `Check · DC ${selectedSpell?.defensiveDc ?? 17}`}
        actionColor="amber"
        status={step3Status}
        summary={
          threatened === false
            ? isIt
              ? 'Non minacciato — nessuna prova richiesta'
              : 'Not threatened — no check needed'
            : concOutcome === 'pass'
            ? isIt
              ? `✓ Superata (CD ${selectedSpell?.defensiveDc ?? 17})`
              : `✓ Passed (DC ${selectedSpell?.defensiveDc ?? 17})`
            : concOutcome === 'fail'
            ? isIt
              ? '✕ Fallita — incantesimo perso'
              : '✕ Failed — spell lost'
            : `1d20 ${formatSigned(concentration.total)} vs CD ${selectedSpell?.defensiveDc ?? 17}`
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-label text-xs text-tertiary">
            {isIt ? 'Un nemico minaccia il tuo quadretto?' : 'Is an enemy threatening your square?'}
          </span>
          <button
            type="button"
            onClick={() => setThreatened(true)}
            className={`rounded-lg border px-2.5 py-1 font-label text-xs font-bold cursor-pointer ${
              threatened === true
                ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                : 'border-white/10 bg-surface-container text-tertiary hover:text-white'
            }`}
          >
            {isIt ? 'Sì, lancio sulla difensiva' : 'Yes, cast defensively'}
          </button>
          <button
            type="button"
            onClick={() => {
              setThreatened(false)
              setConcOutcome(null)
            }}
            className={`rounded-lg border px-2.5 py-1 font-label text-xs font-bold cursor-pointer ${
              threatened === false
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'border-white/10 bg-surface-container text-tertiary hover:text-white'
            }`}
          >
            {isIt ? 'No (salta prova)' : 'No (skip check)'}
          </button>
        </div>

        {threatened === true && selectedSpell && (
          <div className="space-y-2 rounded-xl border border-amber-500/30 bg-surface-container/80 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-label text-[11px] text-tertiary">
                {concentration.breakdown
                  .map((b) => `${b.label} ${formatSigned(b.value)}`)
                  .join(' · ')}
              </div>
              <span className="rounded-md border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 font-label text-xs font-black text-amber-200">
                CD {selectedSpell.defensiveDc} (15 + 2×Liv {selectedSpell.level})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const res = rollInlineAndLog({
                    diceType: 20,
                    count: 1,
                    modifier: concentration.total,
                    label: isIt
                      ? `Concentrazione Difensiva (${selectedSpell.name} · CD ${selectedSpell.defensiveDc})`
                      : `Defensive Concentration (${selectedSpell.name} · DC ${selectedSpell.defensiveDc})`,
                    breakdown: concentration.breakdown,
                  })
                  setConcRoll(res)
                  handleConcentrationOutcome(res.total >= selectedSpell.defensiveDc ? 'pass' : 'fail')
                }}
                className="flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-400/20 px-3 py-1.5 font-label text-xs font-black text-amber-100 hover:bg-amber-400/30 cursor-pointer"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-sm">casino</span>
                {isIt
                  ? `Tira Concentrazione (1d20 ${formatSigned(concentration.total)})`
                  : `Roll Concentration (1d20 ${formatSigned(concentration.total)})`}
              </button>

              {/* Physical dice manual outcome buttons */}
              <div className="flex items-center gap-1 ml-auto">
                <span className="font-label text-[10px] text-tertiary mr-1">
                  {isIt ? 'Dado fisico:' : 'Physical die:'}
                </span>
                <button
                  type="button"
                  onClick={() => handleConcentrationOutcome('pass')}
                  className={`rounded-lg border px-2 py-1 font-label text-[10px] font-bold cursor-pointer ${
                    concOutcome === 'pass'
                      ? 'border-emerald-400 bg-emerald-400 text-black'
                      : 'border-white/10 bg-surface-container text-tertiary hover:text-white'
                  }`}
                >
                  {isIt ? 'Superata' : 'Passed'}
                </button>
                <button
                  type="button"
                  onClick={() => handleConcentrationOutcome('fail')}
                  className={`rounded-lg border px-2 py-1 font-label text-[10px] font-bold cursor-pointer ${
                    concOutcome === 'fail'
                      ? 'border-error bg-error text-white'
                      : 'border-white/10 bg-surface-container text-tertiary hover:text-white'
                  }`}
                >
                  {isIt ? 'Fallita' : 'Failed'}
                </button>
              </div>
            </div>

            {concRoll && (
              <InlineRollResultBadge result={concRoll} dc={selectedSpell.defensiveDc} isIt={isIt} />
            )}

            {spellLost && (
              <div className="rounded-lg border border-error/40 bg-error/15 px-3 py-2 font-label text-xs text-error font-bold">
                {isIt
                  ? 'Concentrazione fallita: incantesimo perso (nessun AdO). Salta allo Step 6 per il tuo attacco normale con lo stocco!'
                  : 'Concentration failed: spell is lost (no AoO). Skip to Step 6 for your normal weapon attack!'}
              </div>
            )}
          </div>
        )}
      </StepCard>

      {/* STEP 4: SPELL RESISTANCE CHECK (OPTIONAL) */}
      {selectedSpell?.spellResistance && (
        <StepCard
          stepNumber={4}
          title={isIt ? 'Il bersaglio ha Resistenza agli Incantesimi (RI)?' : 'Does the target have Spell Resistance (SR)?'}
          actionBadge={isIt ? `Prova LI +${casterLevel}` : `CL Check +${casterLevel}`}
          actionColor="neutral"
          status={step4Status}
        >
          {spellLost ? (
            <p className="font-label text-xs text-tertiary italic">
              {isIt ? 'Saltato (incantesimo perso allo Step 3).' : 'Skipped (spell lost at Step 3).'}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHasSr(false)}
                  className={`rounded-lg border px-2.5 py-1 font-label text-xs font-bold cursor-pointer ${
                    hasSr === false
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-white/10 bg-surface-container text-tertiary hover:text-white'
                  }`}
                >
                  {isIt ? 'No RI (salta)' : 'No SR (skip)'}
                </button>
                <button
                  type="button"
                  onClick={() => setHasSr(true)}
                  className={`rounded-lg border px-2.5 py-1 font-label text-xs font-bold cursor-pointer ${
                    hasSr === true
                      ? 'border-secondary bg-secondary/20 text-secondary'
                      : 'border-white/10 bg-surface-container text-tertiary hover:text-white'
                  }`}
                >
                  {isIt ? `Sì, tira LI (1d20 +${casterLevel})` : `Yes, roll CL (1d20 +${casterLevel})`}
                </button>
              </div>

              {hasSr === true && (
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const res = rollInlineAndLog({
                          diceType: 20,
                          count: 1,
                          modifier: casterLevel,
                          label: isIt
                            ? `Prova Livello Incantatore vs RI (${selectedSpell.name})`
                            : `Caster Level Check vs SR (${selectedSpell.name})`,
                          breakdown: [{ label: isIt ? 'Livello Incantatore' : 'Caster Level', value: casterLevel }],
                        })
                        setSrRoll(res)
                      }}
                      className="flex items-center gap-1.5 rounded-xl border border-secondary/50 bg-secondary/15 px-3 py-1.5 font-label text-xs font-bold text-secondary hover:bg-secondary/25 cursor-pointer"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-sm">casino</span>
                      {isIt ? `Tira Prova LI (+${casterLevel})` : `Roll CL Check (+${casterLevel})`}
                    </button>
                    <div className="flex items-center gap-1 ml-auto">
                      <button
                        type="button"
                        onClick={() => setSrOutcome('pass')}
                        className={`rounded-lg border px-2 py-1 font-label text-[10px] font-bold cursor-pointer ${
                          srOutcome === 'pass'
                            ? 'border-emerald-400 bg-emerald-400 text-black'
                            : 'border-white/10 bg-surface-container text-tertiary hover:text-white'
                        }`}
                      >
                        {isIt ? 'RI Superata' : 'SR Beaten'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSrOutcome('fail')}
                        className={`rounded-lg border px-2 py-1 font-label text-[10px] font-bold cursor-pointer ${
                          srOutcome === 'fail'
                            ? 'border-error bg-error text-white'
                            : 'border-white/10 bg-surface-container text-tertiary hover:text-white'
                        }`}
                      >
                        {isIt ? 'Bloccato da RI' : 'Blocked by SR'}
                      </button>
                    </div>
                  </div>
                  {srRoll && <InlineRollResultBadge result={srRoll} isIt={isIt} />}
                </div>
              )}
            </>
          )}
        </StepCard>
      )}

      {/* STEP 5: FREE SPELLSTRIKE ATTACK */}
      <StepCard
        stepNumber={selectedSpell?.spellResistance ? 5 : 4}
        title={
          isIt
            ? `Attacco Gratis Spellstrike (${primaryWeapon?.name ?? 'Arma'})`
            : `Free Spellstrike Attack (${primaryWeapon?.name ?? 'Weapon'})`
        }
        actionBadge={isIt ? 'Gratuita · Spellstrike' : 'Free · Spellstrike'}
        actionColor="secondary"
        status={step5Status}
        summary={
          effectiveWeapon
            ? `TxC ${formatSigned(effectiveWeapon.attackBonus[0] ?? 0)} · Crit ${primaryWeapon?.critRange ?? 18}-20/x${primaryWeapon?.critMultiplier ?? 2}`
            : undefined
        }
      >
        {spellLost || srBlocked ? (
          <p className="font-label text-xs text-tertiary italic">
            {isIt
              ? 'Saltato: incantesimo non consegnato. Procedi con l\'attacco normale.'
              : 'Skipped: spell not delivered. Proceed to the normal attack.'}
          </p>
        ) : (
          <div className="space-y-2.5">
            {selectedSpell?.hasMetalBonus && heldSpellstrike && (
              <label className="inline-flex items-center gap-2 rounded-lg border border-secondary/35 bg-secondary/10 px-2.5 py-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={metalBonusActive}
                  onChange={(e) =>
                    setHeldSpellstrike(char.id, {
                      ...heldSpellstrike,
                      metalBonusActive: e.target.checked,
                    })
                  }
                  className="rounded border-white/20 text-secondary focus:ring-0"
                />
                <span className="font-label text-[11px] font-bold text-secondary">
                  {isIt
                    ? `+3 TxC vs Bersaglio in Metallo (${metalBonusValue > 0 ? 'Attivo' : 'Off'})`
                    : `+3 Attack vs Metal Target (${metalBonusValue > 0 ? 'Active' : 'Off'})`}
                </span>
              </label>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleRollWeaponAttack('spellstrike')}
                className="flex items-center gap-1.5 rounded-xl border border-primary/50 bg-primary/15 px-3 py-2 font-label text-xs font-black text-primary hover:bg-primary/25 cursor-pointer"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-sm">swords</span>
                {isIt
                  ? `Tira TxC Spellstrike (${formatSigned(effectiveWeapon?.attackBonus[0] ?? 0)})`
                  : `Roll Spellstrike Attack (${formatSigned(effectiveWeapon?.attackBonus[0] ?? 0)})`}
              </button>

              <div className="flex items-center gap-1 ml-auto">
                {(['hit', 'crit', 'miss'] as const).map((out) => (
                  <button
                    key={out}
                    type="button"
                    onClick={() => setSsOutcome(out)}
                    className={`rounded-lg border px-2 py-1 font-label text-[10px] font-bold uppercase cursor-pointer ${
                      ssOutcome === out
                        ? out === 'crit'
                          ? 'border-secondary bg-secondary text-black'
                          : out === 'hit'
                          ? 'border-emerald-400 bg-emerald-400 text-black'
                          : 'border-white/30 bg-white/20 text-white'
                        : 'border-white/10 bg-surface-container text-tertiary hover:text-white'
                    }`}
                  >
                    {out === 'hit'
                      ? isIt
                        ? 'Colpito'
                        : 'Hit'
                      : out === 'crit'
                      ? isIt
                        ? 'Critico!'
                        : 'Crit!'
                      : isIt
                      ? 'Mancato'
                      : 'Miss'}
                  </button>
                ))}
              </div>
            </div>

            {ssAttackRoll && <InlineRollResultBadge result={ssAttackRoll} isIt={isIt} />}

            {/* Crit confirmation */}
            {(ssAttackRoll?.isCriticalThreat || ssOutcome === 'crit') && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-secondary/40 bg-secondary/10 p-2.5">
                <span className="font-label text-[11px] font-bold text-secondary">
                  {isIt
                    ? 'Minaccia 18–20! Conferma critico (Arma ×2 e Incantesimo ×2):'
                    : '18–20 Threat! Confirm crit (Weapon ×2 and Spell ×2):'}
                </span>
                <button
                  type="button"
                  onClick={() => handleConfirmCrit('spellstrike')}
                  className="rounded-lg border border-secondary bg-secondary/20 px-2.5 py-1 font-label text-[11px] font-black text-white hover:bg-secondary/35 cursor-pointer"
                >
                  {isIt ? 'Tira Conferma' : 'Roll Confirm'}
                </button>
                {ssConfirmRoll && (
                  <span className="font-label text-xs font-black text-secondary">
                    → {ssConfirmRoll.total} ({ssConfirmRoll.formula})
                  </span>
                )}
              </div>
            )}

            {/* Damage buttons on hit or crit */}
            {(ssOutcome === 'hit' || ssOutcome === 'crit') && primaryWeapon && effectiveWeapon && (
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleRollWeaponDamage('spellstrike', ssOutcome === 'crit')}
                    className="rounded-xl border border-primary/40 bg-primary/15 px-3 py-1.5 font-label text-xs font-bold text-primary hover:bg-primary/25 cursor-pointer"
                  >
                    {isIt ? 'Danni Arma' : 'Weapon Dmg'} (
                    {formatDamage(primaryWeapon.damageDice, effectiveWeapon.damageBonus)}
                    {ssOutcome === 'crit' ? ` ×${primaryWeapon.critMultiplier}` : ''})
                  </button>

                  {selectedSpell && selectedSpell.damageDice && (
                    <button
                      type="button"
                      onClick={() => handleRollSpellDamage('spellstrike', ssOutcome === 'crit')}
                      className="rounded-xl border border-secondary/50 bg-secondary/20 px-3 py-1.5 font-label text-xs font-bold text-secondary hover:bg-secondary/30 cursor-pointer"
                    >
                      {isIt ? 'Danni Incantesimo & Scarica' : 'Spell Dmg & Discharge'} (
                      {selectedSpell.damageDice}
                      {selectedSpell.damageBonus > 0 ? `+${selectedSpell.damageBonus}` : ''}
                      {ssOutcome === 'crit' ? ' ×2' : ''})
                    </button>
                  )}
                </div>
                {ssWeaponDmgRoll && <InlineRollResultBadge result={ssWeaponDmgRoll} isIt={isIt} />}
                {ssSpellDmgRoll && <InlineRollResultBadge result={ssSpellDmgRoll} isIt={isIt} />}
              </div>
            )}

            {ssOutcome === 'miss' && (
              <div className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 font-label text-[11px] text-primary">
                {isIt
                  ? 'Carica trattenuta sull\'arma! Se colpisci con il secondo attacco (Step successivo), scarichi l\'incantesimo lì.'
                  : 'Charge remains held on your weapon! If your normal Spell Combat attack hits next, it discharges then.'}
              </div>
            )}
          </div>
        )}
      </StepCard>

      {/* STEP 6: NORMAL SPELL COMBAT WEAPON ATTACK */}
      <StepCard
        stepNumber={selectedSpell?.spellResistance ? 6 : 5}
        title={
          isIt
            ? `Attacco Normale Spell Combat (${primaryWeapon?.name ?? 'Arma'})`
            : `Normal Spell Combat Attack (${primaryWeapon?.name ?? 'Weapon'})`
        }
        actionBadge={isIt ? 'Spell Combat' : 'Spell Combat'}
        actionColor="primary"
        status={step6Status}
        summary={
          effectiveWeapon
            ? `TxC ${formatSigned(effectiveWeapon.attackBonus[0] ?? 0)}`
            : undefined
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleRollWeaponAttack('normal')}
            className="flex items-center gap-1.5 rounded-xl border border-primary/50 bg-primary/15 px-3 py-2 font-label text-xs font-black text-primary hover:bg-primary/25 cursor-pointer"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-sm">swords</span>
            {isIt
              ? `Tira Attacco Normale (${formatSigned(effectiveWeapon?.attackBonus[0] ?? 0)})`
              : `Roll Normal Attack (${formatSigned(effectiveWeapon?.attackBonus[0] ?? 0)})`}
          </button>

          <div className="flex items-center gap-1 ml-auto">
            {(['hit', 'crit', 'miss'] as const).map((out) => (
              <button
                key={out}
                type="button"
                onClick={() => setScOutcome(out)}
                className={`rounded-lg border px-2 py-1 font-label text-[10px] font-bold uppercase cursor-pointer ${
                  scOutcome === out
                    ? out === 'crit'
                      ? 'border-secondary bg-secondary text-black'
                      : out === 'hit'
                      ? 'border-emerald-400 bg-emerald-400 text-black'
                      : 'border-white/30 bg-white/20 text-white'
                    : 'border-white/10 bg-surface-container text-tertiary hover:text-white'
                }`}
              >
                {out === 'hit'
                  ? isIt
                    ? 'Colpito'
                    : 'Hit'
                  : out === 'crit'
                  ? isIt
                    ? 'Critico!'
                    : 'Crit!'
                  : isIt
                  ? 'Mancato'
                  : 'Miss'}
              </button>
            ))}
          </div>
        </div>

        {scAttackRoll && <InlineRollResultBadge result={scAttackRoll} isIt={isIt} />}

        {(scAttackRoll?.isCriticalThreat || scOutcome === 'crit') && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-secondary/40 bg-secondary/10 p-2">
            <button
              type="button"
              onClick={() => handleConfirmCrit('normal')}
              className="rounded-lg border border-secondary bg-secondary/20 px-2.5 py-1 font-label text-[11px] font-black text-white hover:bg-secondary/35 cursor-pointer"
            >
              {isIt ? 'Tira Conferma Critico' : 'Roll Crit Confirm'}
            </button>
            {scConfirmRoll && (
              <span className="font-label text-xs font-black text-secondary">
                → {scConfirmRoll.total} ({scConfirmRoll.formula})
              </span>
            )}
          </div>
        )}

        {(scOutcome === 'hit' || scOutcome === 'crit') && primaryWeapon && effectiveWeapon && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleRollWeaponDamage('normal', scOutcome === 'crit')}
                className="rounded-xl border border-primary/40 bg-primary/15 px-3 py-1.5 font-label text-xs font-bold text-primary hover:bg-primary/25 cursor-pointer"
              >
                {isIt ? 'Danni Arma' : 'Weapon Dmg'} (
                {formatDamage(primaryWeapon.damageDice, effectiveWeapon.damageBonus)}
                {scOutcome === 'crit' ? ` ×${primaryWeapon.critMultiplier}` : ''})
              </button>

              {heldSpellstrike && selectedSpell && selectedSpell.damageDice && (
                <button
                  type="button"
                  onClick={() => handleRollSpellDamage('normal', scOutcome === 'crit')}
                  className="rounded-xl border border-secondary/50 bg-secondary/20 px-3 py-1.5 font-label text-xs font-bold text-secondary hover:bg-secondary/30 cursor-pointer"
                >
                  {isIt ? 'Scarica Carica Trattenuta' : 'Discharge Held Charge'} (
                  {selectedSpell.damageDice}
                  {selectedSpell.damageBonus > 0 ? `+${selectedSpell.damageBonus}` : ''}
                  {scOutcome === 'crit' ? ' ×2' : ''})
                </button>
              )}
            </div>
            {scWeaponDmgRoll && <InlineRollResultBadge result={scWeaponDmgRoll} isIt={isIt} />}
            {scSpellDmgRoll && <InlineRollResultBadge result={scSpellDmgRoll} isIt={isIt} />}
          </div>
        )}

        {char.feats?.some((f) => /lamashtu/i.test(f.name)) && (
          <p className="font-label text-[10px] text-tertiary pt-1 border-t border-white/10">
            <strong className="text-secondary">Lamashtu&apos;s Mark:</strong>{' '}
            {isIt
              ? '1/giorno su colpo in mischia contro nemico non malvagio: −1d4 CAR per 1 ora (Tempra CD 13 nega).'
              : '1/day on a melee hit vs nonevil foe: −1d4 CHA for 1 hour (Fort DC 13 negates).'}
          </p>
        )}
      </StepCard>
    </div>
  )
}
