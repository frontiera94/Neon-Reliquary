import { useState } from 'react'
import { useSessionStore } from '../../../store/useSessionStore'
import { useCharacterStore } from '../../../store/useCharacterStore'
import { calcHexDuration } from '../../../lib/class-combat'
import { isTargetImmuneToHex, FORTUNE_HEX_BUFF_ID } from '../../../lib/class-mechanics'
import type { ActiveHex, EvilEyeTargetStat, HexImmunityRecord, HexType } from '../../../types/class-mechanics'
import type { BuffToggle } from '../../../types/combat'
import type { ClassMechanicsBaseCardProps } from './types'

interface WitchMechanicsCardProps extends ClassMechanicsBaseCardProps {
  witchHexDc: number
  activeHexes: ActiveHex[]
  targetImmunities: HexImmunityRecord[]
}

export function WitchMechanicsCard({
  char,
  effectiveAbilities,
  isIt,
  witchHexDc,
  activeHexes,
  targetImmunities,
}: WitchMechanicsCardProps) {
  const allCharacters = useCharacterStore((s) => s.characters)
  const applyHex = useSessionStore((s) => s.applyHex)
  const removeHex = useSessionStore((s) => s.removeHex)
  const triggerCackle = useSessionStore((s) => s.useCackle)

  const [hexTargetName, setHexTargetName] = useState('')
  const [selectedHexType, setSelectedHexType] = useState<HexType>('evil-eye')
  const [evilEyeStat, setEvilEyeStat] = useState<EvilEyeTargetStat>('ac')
  const [evilEyeSaved, setEvilEyeSaved] = useState(false)
  const [fortuneAllyId, setFortuneAllyId] = useState<string>('')

  const currentHexTargetImmune =
    hexTargetName.trim().length > 0 &&
    isTargetImmuneToHex(hexTargetName.trim(), selectedHexType, targetImmunities)

  return (
    <div className="space-y-3 rounded-xl border border-secondary/20 bg-surface-container-high/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-secondary text-base">auto_fix_high</span>
          <h3 className="font-headline text-sm font-bold text-white uppercase tracking-wider">
            Hex Weave & Cackle
          </h3>
        </div>
        <span className="font-label text-xs font-bold text-secondary">
          {isIt ? `CD Fatture: ${witchHexDc}` : `Hex DC: ${witchHexDc}`}
        </span>
      </div>

      {/* Active Hexes List */}
      <div className="space-y-1.5">
        <span className="font-label text-[10px] uppercase text-tertiary">
          {isIt ? 'Fatture Attive:' : 'Active Hexes:'}
        </span>
        {activeHexes.length === 0 ? (
          <p className="font-label text-xs text-tertiary italic">
            {isIt ? 'Nessuna fattura attiva.' : 'No active hexes.'}
          </p>
        ) : (
          <div className="space-y-1">
            {activeHexes.map((hex) => (
              <div
                key={hex.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-secondary/30 bg-secondary/10 px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <span className="font-label text-xs font-bold text-white capitalize">
                    {hex.hexType.replace('-', ' ')}
                  </span>
                  <span className="font-label text-[11px] text-secondary ml-2">
                    {isIt ? 'su' : 'on'} <strong>{hex.targetName}</strong>
                  </span>
                  {hex.evilEyeStat && (
                    <span className="font-label text-[10px] text-tertiary ml-1">
                      (-2 {hex.evilEyeStat.toUpperCase()})
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-label text-[11px] font-bold text-secondary tabular-nums">
                    {hex.remainingRounds ?? hex.durationRounds} r
                  </span>
                  <button
                    type="button"
                    onClick={() => removeHex(char.id, hex.id)}
                    className="text-tertiary hover:text-error transition-colors p-0.5 cursor-pointer"
                    aria-label={
                      isIt
                        ? `Rimuovi fattura ${hex.hexType} su ${hex.targetName}`
                        : `Remove ${hex.hexType} hex on ${hex.targetName}`
                    }
                    title={isIt ? 'Rimuovi fattura' : 'Remove hex'}
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-sm">close</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cackle Button */}
      <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
        <button
          type="button"
          onClick={() => triggerCackle(char.id, true)}
          className="rounded-lg border border-secondary/40 bg-secondary/20 px-3 py-1.5 font-label text-xs font-bold uppercase text-secondary hover:bg-secondary/30 shadow-[0_0_12px_rgba(217,70,239,0.2)] transition-colors cursor-pointer"
        >
          {isIt
            ? 'Cackle (+1 round a Evil Eye / Misfortune / Fortune)'
            : 'Cackle (+1 round to Evil Eye / Misfortune / Fortune)'}
        </button>
      </div>

      {/* Apply Hex Form */}
      <div className="space-y-2 rounded-lg border border-white/10 bg-surface-container/60 p-2.5 pt-2">
        <span className="font-headline text-[11px] font-bold text-white uppercase tracking-wider">
          {isIt ? 'Lancia Nuova Fattura' : 'Cast New Hex'}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {(['evil-eye', 'misfortune', 'slumber', 'fortune'] as HexType[]).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setSelectedHexType(type)}
              className={`rounded px-2 py-0.5 font-label text-[10px] font-bold uppercase transition-colors cursor-pointer ${
                selectedHexType === type
                  ? 'border border-secondary bg-secondary text-black'
                  : 'border border-white/10 bg-surface-container-high text-tertiary hover:text-white'
              }`}
            >
              {type.replace('-', ' ')}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {selectedHexType === 'fortune' ? (
            <select
              aria-label={isIt ? 'Seleziona compagno per Fortune' : 'Select ally for Fortune'}
              value={fortuneAllyId}
              onChange={(e) => {
                setFortuneAllyId(e.target.value)
                const found = allCharacters.find((c) => c.id === e.target.value)
                if (found) setHexTargetName(found.name)
              }}
              className="rounded border border-white/15 bg-surface-container-high px-2 py-1 font-label text-xs text-white focus:outline-none"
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
              aria-label={isIt ? 'Nome bersaglio fattura' : 'Hex target name'}
              placeholder={isIt ? 'Nome Bersaglio' : 'Target Name'}
              value={hexTargetName}
              onChange={(e) => setHexTargetName(e.target.value)}
              className="rounded border border-white/15 bg-surface-container-high px-2.5 py-1 font-label text-xs text-white focus:border-secondary focus:outline-none"
            />
          )}

          {selectedHexType === 'evil-eye' && (
            <>
              <select
                aria-label={isIt ? 'Statistica penalizzata da Evil Eye' : 'Evil Eye penalized stat'}
                value={evilEyeStat}
                onChange={(e) => setEvilEyeStat(e.target.value as EvilEyeTargetStat)}
                className="rounded border border-white/15 bg-surface-container-high px-2 py-1 font-label text-xs text-white focus:outline-none"
              >
                <option value="ac">{isIt ? 'CA (-2)' : 'AC (-2)'}</option>
                <option value="attacks">{isIt ? 'Attacchi (-2)' : 'Attacks (-2)'}</option>
                <option value="saves">{isIt ? 'Tiri Salvezza (-2)' : 'Saving Throws (-2)'}</option>
                <option value="ability">{isIt ? 'Prove Caratteristica (-2)' : 'Ability Checks (-2)'}</option>
                <option value="skills">{isIt ? 'Abilità (-2)' : 'Skill Checks (-2)'}</option>
              </select>
              <label className="flex items-center gap-1 font-label text-[10px] text-tertiary cursor-pointer">
                <input
                  type="checkbox"
                  checked={evilEyeSaved}
                  onChange={(e) => setEvilEyeSaved(e.target.checked)}
                  className="rounded border-white/20 text-secondary focus:ring-0"
                />
                {isIt ? 'TS Superato (1 r)' : 'Save Passed (1 r)'}
              </label>
            </>
          )}

          <button
            type="button"
            disabled={currentHexTargetImmune}
            onClick={() => {
              const target = hexTargetName.trim() || (selectedHexType === 'fortune' ? 'Ally' : 'Target')
              const duration = calcHexDuration(
                selectedHexType,
                effectiveAbilities.mods.int,
                char.level ?? 4,
                evilEyeSaved ? 'passed' : 'failed'
              )
              applyHex(char.id, {
                hexType: selectedHexType,
                targetType: selectedHexType === 'fortune' ? 'ally' : 'enemy',
                targetName: target,
                remainingRounds: duration,
                durationRounds: duration,
                evilEyeStat: selectedHexType === 'evil-eye' ? evilEyeStat : undefined,
                isExtendableByCackle: selectedHexType !== 'slumber',
              })

              // Cross-PG sync for Fortune
              if (selectedHexType === 'fortune' && fortuneAllyId) {
                const allySess = useSessionStore.getState().getSession(fortuneAllyId)
                if (allySess) {
                  const buff: BuffToggle = {
                    id: FORTUNE_HEX_BUFF_ID,
                    name: 'Fortune Hex (Reroll)',
                    active: true,
                    attackMod: 0,
                    damageMod: 0,
                    acMod: 0,
                    duration: '1 round',
                    color: 'secondary',
                    isCustom: true,
                  }
                  useSessionStore.getState().addCustomBuff(fortuneAllyId, buff)
                }
              }

              setHexTargetName('')
            }}
            className="rounded border border-secondary/40 bg-secondary/20 px-3 py-1 font-label text-xs font-bold uppercase text-secondary hover:bg-secondary/30 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {currentHexTargetImmune
              ? isIt ? 'Bersaglio Immune (24h)' : 'Target Immune (24h)'
              : isIt ? 'Applica Fattura' : 'Apply Hex'}
          </button>
        </div>

        {targetImmunities.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 pt-1.5 border-t border-white/10">
            <span className="font-label text-[10px] uppercase text-tertiary mr-1">
              {isIt ? 'Immunità 24h:' : '24h Immunity:'}
            </span>
            {targetImmunities.map((imm, idx) => (
              <span
                key={`${imm.targetName}-${imm.hexType}-${idx}`}
                className="rounded border border-white/10 bg-surface-container-high px-1.5 py-0.5 font-label text-[10px] text-tertiary"
              >
                {imm.targetName} ({imm.hexType})
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
