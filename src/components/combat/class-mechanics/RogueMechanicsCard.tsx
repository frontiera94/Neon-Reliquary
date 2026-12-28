import { useState } from 'react'
import { useSessionStore } from '../../../store/useSessionStore'
import { useDiceStore } from '../../../store/useDiceStore'
import type { FullCharacter } from '../../../store/useCharacterStore'
import type { DebilitatingInjury, DebilitatingInjuryType } from '../../../types/class-mechanics'

interface RogueMechanicsCardProps {
  char: FullCharacter
  isIt: boolean
  debilitatingInjury: DebilitatingInjury | null | undefined
  underhandedAvailable: boolean
}

export function RogueMechanicsCard({
  char,
  isIt,
  debilitatingInjury,
  underhandedAvailable,
}: RogueMechanicsCardProps) {
  const openRoll = useDiceStore((s) => s.openRoll)
  const applyDebilitatingInjury = useSessionStore((s) => s.applyDebilitatingInjury)
  const setUnderhanded = useSessionStore((s) => s.setUnderhanded)

  const [debInjuryMode, setDebInjuryMode] = useState<DebilitatingInjuryType>('bewildered')
  const [debInjuryTarget, setDebInjuryTarget] = useState('')

  const defaultTarget = isIt ? 'Bersaglio' : 'Target'

  return (
    <div className="space-y-3 rounded-xl border border-secondary/20 bg-surface-container-high/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-secondary text-base">visibility</span>
          <h3 className="font-headline text-sm font-bold text-white uppercase tracking-wider">
            Unchained Rogue Tactics
          </h3>
        </div>
        <span className="font-label text-xs font-bold text-primary">
          +3 Favored Class Crit Confirm Daggers
        </span>
      </div>

      {/* Debilitating Injury Target Badges */}
      <div className="space-y-2 rounded-lg border border-white/10 bg-surface-container/60 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-headline text-xs font-bold text-white uppercase tracking-wider">
            {isIt ? 'Debilitating Injury (Promemoria Bersaglio)' : 'Debilitating Injury (Target Reminder)'}
          </span>
          {debilitatingInjury && (debilitatingInjury.remainingRounds ?? 0) > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-label text-[10px] font-bold text-amber-300">
                {debilitatingInjury.type ?? debilitatingInjury.mode} {isIt ? 'su' : 'on'}{' '}
                {debilitatingInjury.targetName || defaultTarget}
              </span>
              <button
                type="button"
                onClick={() => applyDebilitatingInjury(char.id, null)}
                aria-label={isIt ? 'Rimuovi promemoria Debilitating Injury' : 'Remove Debilitating Injury reminder'}
                title={isIt ? 'Rimuovi promemoria' : 'Remove reminder'}
                className="text-tertiary hover:text-error transition-colors cursor-pointer"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-xs">close</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['bewildered', 'disoriented', 'hampered'] as DebilitatingInjuryType[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setDebInjuryMode(mode)}
              className={`rounded px-2 py-0.5 font-label text-[10px] font-bold uppercase transition-colors cursor-pointer ${
                debInjuryMode === mode
                  ? 'border border-amber-500 bg-amber-500 text-black'
                  : 'border border-white/10 bg-surface-container-high text-tertiary hover:text-white'
              }`}
            >
              {mode === 'bewildered'
                ? isIt ? 'Bewildered (-2/-4 CA)' : 'Bewildered (-2/-4 AC)'
                : mode === 'disoriented'
                  ? isIt ? 'Disoriented (-2/-4 TxC)' : 'Disoriented (-2/-4 Atk)'
                  : isIt ? 'Hampered (1/2 Vel)' : 'Hampered (1/2 Speed)'}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 pt-1">
          <input
            type="text"
            aria-label={isIt ? 'Nome bersaglio Debilitating Injury' : 'Debilitating Injury target name'}
            placeholder={isIt ? 'Nome Bersaglio' : 'Target Name'}
            value={debInjuryTarget}
            onChange={(e) => setDebInjuryTarget(e.target.value)}
            className="rounded border border-white/10 bg-surface-container-high px-2.5 py-1 font-label text-xs text-white focus:border-secondary focus:outline-none flex-1 max-w-[200px]"
          />
          <button
            type="button"
            onClick={() => {
              applyDebilitatingInjury(char.id, debInjuryMode, debInjuryTarget.trim() || defaultTarget)
              setDebInjuryTarget('')
            }}
            className="rounded border border-amber-500/40 bg-amber-500/20 px-2.5 py-1 font-label text-[11px] font-bold uppercase text-amber-300 hover:bg-amber-500/30 transition-colors cursor-pointer"
          >
            {isIt ? 'Applica Promemoria' : 'Apply Reminder'}
          </button>
        </div>
        <p className="font-label text-[10px] text-tertiary/70 italic">
          {isIt
            ? '* Non altera i tuoi tiri personali per evitare doppi conteggi col Master.'
            : '* Does not alter your personal rolls to avoid double-counting with the GM.'}
        </p>
      </div>

      {/* Underhanded 1-click */}
      <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
        <span className="font-label text-[11px] text-tertiary">
          {isIt
            ? 'Underhanded (Danno furtivo massimizzato nel round di sorpresa):'
            : 'Underhanded (Maximized sneak attack damage in surprise round):'}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!underhandedAvailable}
            onClick={() => {
              openRoll({
                diceType: 6,
                count: 0,
                modifier: 18,
                label: 'Underhanded Maximized Sneak Attack (18 flat)',
              })
              setUnderhanded(char.id, false)
            }}
            className="rounded border border-secondary/40 bg-secondary/20 px-3 py-1 font-label text-xs font-bold uppercase text-secondary hover:bg-secondary/30 transition-colors cursor-pointer disabled:opacity-40"
          >
            18 Flat Sneak Damage
          </button>
          {!underhandedAvailable && (
            <button
              type="button"
              onClick={() => setUnderhanded(char.id, true)}
              className="rounded border border-white/10 bg-surface-container-high px-2 py-1 font-label text-[10px] text-tertiary hover:text-white transition-colors cursor-pointer"
            >
              {isIt ? 'Ripristina' : 'Restore'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
