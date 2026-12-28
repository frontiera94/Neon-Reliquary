import { useMemo, useState } from 'react'
import { useSessionStore } from '../../../store/useSessionStore'
import type { DiceType, RollResult } from '../../../types/dice'
import type { DebilitatingInjuryType } from '../../../types/class-mechanics'
import { calcEffectiveWeaponStats } from '../../../lib/stat-calc'
import { calcHalflingDaggerCritConfirm } from '../../../lib/class-combat'
import { calcUnderhandedDamage } from '../../../lib/class-mechanics'
import { parseDiceFormula } from '../../../lib/dice-engine'
import { formatDamage } from '../../../lib/combat-calc'
import { formatSigned } from '../../../lib/guided-turn'
import type { GuidedFlowProps } from './MagusGuidedFlow'
import { StepCard, InlineRollResultBadge, type StepStatus } from './StepCard'
import { rollInlineAndLog } from './roll-inline'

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
