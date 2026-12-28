import { useState } from 'react'
import { useSessionStore } from '../../../store/useSessionStore'
import { WILD_SHAPE_PRESETS, type WildShapeFormId } from '../../../data/wild-shape-presets'
import { scaleStrDamage } from '../../../lib/class-combat'
import type { WildShapePreset } from '../../../types/class-mechanics'
import type { ClassMechanicsBaseCardProps } from './types'

interface DruidMechanicsCardProps extends ClassMechanicsBaseCardProps {
  isWildShapeActive: boolean
  activeWildShapePreset: WildShapePreset | null
  hasNaturalSpell: boolean
  wildShapeMax: number
}

export function DruidMechanicsCard({
  char,
  effectiveAbilities,
  isIt,
  isWildShapeActive,
  activeWildShapePreset,
  hasNaturalSpell,
  wildShapeMax,
}: DruidMechanicsCardProps) {
  const setWildShape = useSessionStore((s) => s.setWildShape)
  const spendResource = useSessionStore((s) => s.spendResource)
  const [selectedWildShapePreset, setSelectedWildShapePreset] = useState<WildShapeFormId>('wolf')

  const strLabel = isIt ? 'FOR' : 'STR'
  const dexLabel = isIt ? 'DES' : 'DEX'
  const acLabel = isIt ? 'CA' : 'AC'

  return (
    <div className="space-y-3 rounded-xl border border-primary/20 bg-surface-container-high/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-base">nature</span>
          <h3 className="font-headline text-sm font-bold text-white uppercase tracking-wider">
            Wild Shape (Beast Shape I)
          </h3>
        </div>
        <span className="font-label text-[10px] uppercase text-tertiary">
          {isIt
            ? `${char.level ?? 5} ore per uso · Lv ${char.level ?? 5}`
            : `${char.level ?? 5} hrs/use · Lv ${char.level ?? 5}`}
        </span>
      </div>

      {isWildShapeActive && activeWildShapePreset ? (
        <div className="space-y-2 rounded-xl border border-primary/30 bg-primary/10 p-3 shadow-[0_0_15px_rgba(0,240,255,0.15)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-headline text-base font-bold text-white">
                {isIt ? 'Forma' : 'Form'}: {activeWildShapePreset.name} ({activeWildShapePreset.size})
              </span>
              <p className="font-label text-[11px] text-tertiary">
                {isIt ? 'Velocità' : 'Speed'}: {activeWildShapePreset.speed} ft ·{' '}
                {isIt ? 'Sensi' : 'Senses'}: {activeWildShapePreset.senses.join(', ')} ·{' '}
                {isIt ? 'CA Naturale' : 'Natural AC'}: +{activeWildShapePreset.naturalArmorBonus}
                {activeWildShapePreset.strBonus ? ` · +${activeWildShapePreset.strBonus} ${strLabel}` : ''}
                {activeWildShapePreset.dexBonus ? ` · +${activeWildShapePreset.dexBonus} ${dexLabel}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setWildShape(char.id, null)}
              className="rounded-lg border border-white/20 bg-surface-container-high px-2.5 py-1 font-label text-xs font-bold text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              {isIt ? 'Ritorna a Forma Umanoide' : 'Revert to Humanoid Form'}
            </button>
          </div>

          {/* Natural attacks preview */}
          <div className="pt-1 border-t border-white/10 flex flex-wrap gap-1.5">
            <span className="font-label text-[10px] uppercase text-primary font-bold self-center">
              {isIt ? 'Attacchi Naturali:' : 'Natural Attacks:'}
            </span>
            {activeWildShapePreset.naturalAttacks?.map((atk, i) => (
              <span
                key={i}
                className="rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 font-label text-[11px] text-white"
              >
                {atk.name} ({atk.damageDice} + {scaleStrDamage(effectiveAbilities.mods.str, atk.strMultiplier)} {strLabel})
                {atk.trip ? ' [Trip]' : ''}
                {atk.grab ? ' [Grab]' : ''}
              </span>
            ))}
          </div>

          {/* Warning banner without Natural Spell */}
          {!hasNaturalSpell && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/40 px-2.5 py-1.5 text-amber-300 font-label text-[11px]">
              <span aria-hidden="true" className="material-symbols-outlined text-amber-400 text-sm">warning</span>
              <span>
                {isIt
                  ? 'Wild Shape attiva: componenti Verbali e Somatiche bloccate (senza Natural Spell).'
                  : 'Wild Shape active: Verbal and Somatic spell components blocked (without Natural Spell).'}
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={isIt ? 'Preset Wild Shape' : 'Wild Shape Preset'}
            value={selectedWildShapePreset}
            onChange={(e) => setSelectedWildShapePreset(e.target.value as WildShapeFormId)}
            className="rounded-lg border border-white/10 bg-surface-container-high px-2.5 py-1.5 font-label text-xs text-white focus:border-primary focus:outline-none"
          >
            {Object.values(WILD_SHAPE_PRESETS).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.size} · +{p.strBonus ?? 0} {strLabel}, +{p.dexBonus ?? 0} {dexLabel}, +{p.naturalArmorBonus} {acLabel})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              const preset = WILD_SHAPE_PRESETS[selectedWildShapePreset]
              if (preset) {
                setWildShape(char.id, preset)
                spendResource(char.id, 'wild-shape', wildShapeMax)
              }
            }}
            className="rounded-lg border border-primary/40 bg-primary/20 px-3 py-1.5 font-label text-xs font-bold uppercase text-primary hover:bg-primary/30 transition-colors cursor-pointer"
          >
            {isIt ? 'Attiva Wild Shape' : 'Activate Wild Shape'}
          </button>
        </div>
      )}
    </div>
  )
}
