import { useMemo, useState } from 'react'
import { useSessionStore } from '../../../store/useSessionStore'
import type { DiceType, RollResult } from '../../../types/dice'
import { calcEffectiveWeaponStats } from '../../../lib/stat-calc'
import { calcStunningFistDc } from '../../../lib/class-mechanics'
import { parseDiceFormula } from '../../../lib/dice-engine'
import { formatDamage } from '../../../lib/combat-calc'
import { formatSigned } from '../../../lib/guided-turn'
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
