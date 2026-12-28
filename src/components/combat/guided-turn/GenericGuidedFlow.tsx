import { useMemo, useState } from 'react'
import { useSessionStore } from '../../../store/useSessionStore'
import type { DiceType, RollResult } from '../../../types/dice'
import { calcEffectiveWeaponStats } from '../../../lib/stat-calc'
import { parseDiceFormula } from '../../../lib/dice-engine'
import { formatDamage } from '../../../lib/combat-calc'
import { calcCharacterConcentration, formatSigned } from '../../../lib/guided-turn'
import type { GuidedFlowProps } from './MagusGuidedFlow'
import { StepCard, InlineRollResultBadge } from './StepCard'
import { rollInlineAndLog } from './roll-inline'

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
