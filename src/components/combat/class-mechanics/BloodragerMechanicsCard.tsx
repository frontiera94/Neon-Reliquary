import { useSessionStore } from '../../../store/useSessionStore'
import type { checkBloodrageExitSafety } from '../../../lib/class-mechanics'
import type { FullCharacter } from '../../../store/useCharacterStore'

interface BloodragerMechanicsCardProps {
  char: FullCharacter
  isIt: boolean
  isBloodraging: boolean
  isFatigued: boolean
  bloodrageHpShift: number
  exitSafety: ReturnType<typeof checkBloodrageExitSafety> | null
}

export function BloodragerMechanicsCard({
  char,
  isIt,
  isBloodraging,
  isFatigued,
  bloodrageHpShift,
  exitSafety,
}: BloodragerMechanicsCardProps) {
  const enterBloodrage = useSessionStore((s) => s.enterBloodrage)
  const exitBloodrage = useSessionStore((s) => s.exitBloodrage)
  const toggleCondition = useSessionStore((s) => s.toggleCondition)

  return (
    <div className="space-y-3 rounded-xl border border-error/20 bg-surface-container-high/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-error text-base">local_fire_department</span>
          <h3 className="font-headline text-sm font-bold text-white uppercase tracking-wider">
            Bloodrage & Aberrant Lineage
          </h3>
        </div>
        <span className="font-label text-[10px] uppercase text-tertiary">
          {char.name} · Lv {char.level ?? 5}
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          disabled={!isBloodraging && isFatigued}
          onClick={() => {
            if (isBloodraging) {
              exitBloodrage(char.id, char)
            } else {
              enterBloodrage(char.id, char)
            }
          }}
          className={`rounded-xl border px-4 py-2 font-label text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
            isBloodraging
              ? 'border-error/60 bg-error/20 text-white shadow-[0_0_20px_rgba(255,75,96,0.35)] hover:bg-error/30'
              : isFatigued
                ? 'border-white/10 bg-surface-container text-tertiary cursor-not-allowed opacity-50'
                : 'border-error/40 bg-error/15 text-error hover:bg-error/25 shadow-[0_0_12px_rgba(255,75,96,0.2)]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {!isBloodraging && (
              <span aria-hidden="true" className="material-symbols-outlined text-sm">local_fire_department</span>
            )}
            <span>
              {isBloodraging
                ? isIt ? 'Termina Ira di Sangue' : 'Exit Bloodrage'
                : isIt ? 'Entra in Ira di Sangue' : 'Enter Bloodrage'}
            </span>
          </span>
        </button>

        {isFatigued && !isBloodraging && (
          <button
            type="button"
            onClick={() => toggleCondition(char.id, 'fatigued')}
            className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 font-label text-[11px] font-bold uppercase text-amber-300 hover:bg-amber-500/25 transition-colors cursor-pointer"
          >
            {isIt ? 'Rimuovi Affaticato' : 'Clear Fatigued'}
          </button>
        )}
      </div>

      {/* Bloodrage Active Perks */}
      {isBloodraging && (
        <div className="space-y-2 rounded-xl border border-error/40 bg-error/10 p-3">
          <p className="font-label text-[11px] text-white">
            {isIt ? (
              <>
                <strong>Bonus attivi:</strong> +4 FOR (+2 TxC, +2/3 Danni), +4 COS (+{bloodrageHpShift} HP max/attuali, +2 Tempra), +2 Volontà, -2 CA, <strong>Portata 3m (Aberrante)</strong>.
              </>
            ) : (
              <>
                <strong>Active bonuses:</strong> +4 STR (+2 Atk, +2/3 Dmg), +4 CON (+{bloodrageHpShift} max/current HP, +2 Fort), +2 Will, -2 AC, <strong>10 ft Reach (Aberrant)</strong>.
              </>
            )}
          </p>
          <div className="flex items-center gap-2 pt-1 border-t border-error/20">
            <span aria-hidden="true" className="material-symbols-outlined text-secondary text-sm">pets</span>
            <span className="font-label text-[11px] text-secondary font-bold">
              {isIt
                ? 'Morso (Ring of Rat Fangs): SBLOCCATO come attacco secondario a -5 (0.5x FOR)!'
                : 'Bite (Ring of Rat Fangs): UNLOCKED as secondary attack at -5 (0.5x STR)!'}
            </span>
          </div>

          {/* Lethal Exit Risk Alert */}
          {exitSafety && exitSafety.severity !== 'none' && (
            <div
              className={`flex items-start gap-1.5 rounded-lg border p-2 font-label text-[11px] font-bold ${
                exitSafety.severity === 'danger'
                  ? 'border-error bg-error/20 text-error animate-pulse'
                  : 'border-amber-500/50 bg-amber-950/60 text-amber-300'
              }`}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-sm shrink-0 mt-0.5">warning</span>
              <span>{exitSafety.message}</span>
            </div>
          )}
        </div>
      )}

      {/* Furious Focus indicator */}
      <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
        <span className="font-label text-[11px] text-tertiary">
          {isIt
            ? 'Furious Focus (1° attacco a 2M ignora la penalità di Attacco Possente):'
            : 'Furious Focus (1st 2H attack ignores Power Attack penalty):'}
        </span>
        <span className="font-label text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border border-primary/40 bg-primary/15 text-primary">
          {isIt ? 'Attivo sul 1° Attacco' : 'Active on 1st Attack'}
        </span>
      </div>
    </div>
  )
}
