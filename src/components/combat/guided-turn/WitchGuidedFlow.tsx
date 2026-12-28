import { useState } from 'react'
import { useCharacterStore } from '../../../store/useCharacterStore'
import { useSessionStore } from '../../../store/useSessionStore'
import type { EvilEyeTargetStat, HexType } from '../../../types/class-mechanics'
import { calcHexDuration } from '../../../lib/class-combat'
import { calcHexDc, FORTUNE_HEX_BUFF_ID, isTargetImmuneToHex } from '../../../lib/class-mechanics'
import type { GuidedFlowProps } from './MagusGuidedFlow'
import { StepCard, type StepStatus } from './StepCard'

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
