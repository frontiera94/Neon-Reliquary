import { useMemo, useState } from 'react'
import { useSessionStore } from '../../../store/useSessionStore'
import type { DiceType, RollResult } from '../../../types/dice'
import { WILD_SHAPE_PRESETS, type WildShapeFormId } from '../../../data/wild-shape-presets'
import { calcSpellDc, getSpellFocusBonus } from '../../../lib/stat-calc'
import { buildWildShapeWeapons, getActiveWildShapePreset } from '../../../lib/class-combat'
import { parseDiceFormula } from '../../../lib/dice-engine'
import { calcCharacterConcentration, calcDefensiveCastingDc, formatSigned } from '../../../lib/guided-turn'
import type { GuidedFlowProps } from './MagusGuidedFlow'
import { StepCard, InlineRollResultBadge, type StepStatus } from './StepCard'
import { rollInlineAndLog } from './roll-inline'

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
