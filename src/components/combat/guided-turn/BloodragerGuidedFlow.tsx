import { useMemo, useState } from 'react'
import { useSessionStore } from '../../../store/useSessionStore'
import type { DiceType, RollResult } from '../../../types/dice'
import { calcEffectiveWeaponStats } from '../../../lib/stat-calc'
import { calcFuriousFocusBonus, hasFeatNamed, isTwoHandedWeapon } from '../../../lib/class-combat'
import { calcBloodrageHpShift, checkBloodrageExitSafety } from '../../../lib/class-mechanics'
import { parseDiceFormula } from '../../../lib/dice-engine'
import { formatDamage } from '../../../lib/combat-calc'
import { formatSigned } from '../../../lib/guided-turn'
import type { GuidedFlowProps } from './MagusGuidedFlow'
import { StepCard, InlineRollResultBadge, type StepStatus } from './StepCard'
import { rollInlineAndLog } from './roll-inline'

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
