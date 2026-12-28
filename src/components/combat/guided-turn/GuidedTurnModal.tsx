import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import type { FullCharacter } from '../../../store/useCharacterStore'
import type { SessionState } from '../../../types/session'
import type { BuffToggle } from '../../../types/combat'
import type { EffectiveAbilities } from '../../../lib/stat-calc'
import { useSessionStore } from '../../../store/useSessionStore'
import { resolveGuidedArchetype, type GuidedArchetype } from '../../../lib/guided-turn'
import { useTranslation } from '../../../i18n'
import { useFocusTrap } from '../../../hooks/useFocusTrap'
import { MagusGuidedFlow } from './MagusGuidedFlow'
import {
  MonkGuidedFlow,
  BloodragerGuidedFlow,
  RogueGuidedFlow,
  WitchGuidedFlow,
  DruidGuidedFlow,
  GenericGuidedFlow,
} from './PartyGuidedFlows'

export interface GuidedTurnModalProps {
  isOpen: boolean
  onClose: () => void
  char: FullCharacter
  session: SessionState
  effectiveAbilities: EffectiveAbilities
  allBuffs: BuffToggle[]
  activeBuffIds: string[]
}

const ROUTINE_META: Record<
  GuidedArchetype,
  { icon: string; titleIt: string; titleEn: string; subtitleIt: string; subtitleEn: string }
> = {
  magus: {
    icon: 'electric_bolt',
    titleIt: 'Spell Combat + Spellstrike',
    titleEn: 'Spell Combat + Spellstrike',
    subtitleIt: 'Arcane Pool → Setup → Concentrazione → RI → Attacco Spellstrike → Attacco Normale',
    subtitleEn: 'Arcane Pool → Setup → Concentration → SR → Spellstrike Attack → Normal Attack',
  },
  monk: {
    icon: 'sports_martial_arts',
    titleIt: 'Raffica di Colpi & Ki',
    titleEn: 'Flurry of Blows & Ki',
    subtitleIt: 'Ki Veloce → Dichiarazioni (Stunning Fist / Spin) → Attacchi → Danni & Jabbing Style',
    subtitleEn: 'Swift Ki → Declarations (Stunning Fist / Spin) → Attacks → Damage & Jabbing Style',
  },
  bloodrager: {
    icon: 'local_fire_department',
    titleIt: 'Assalto in Ira di Sangue',
    titleEn: 'Bloodrage Assault',
    subtitleIt: 'Ira di Sangue → Power Attack + Furious Focus → Earth Breaker → Morso Secondario',
    subtitleEn: 'Bloodrage → Power Attack + Furious Focus → Earth Breaker → Secondary Bite',
  },
  rogue: {
    icon: 'visibility_off',
    titleIt: 'Attacco Furtivo & Debilitating Injury',
    titleEn: 'Sneak Attack & Debilitating Injury',
    subtitleIt: 'Posizione / Acrobazia → Attacchi Pugnale (+3 Crit) → Danni + Furtivo → Ferita Debilitante',
    subtitleEn: 'Position / Acrobatics → Dagger Attacks (+3 Crit) → Damage + Sneak → Debilitating Injury',
  },
  witch: {
    icon: 'auto_fix_high',
    titleIt: 'Fattura + Risata (Hex & Cackle)',
    titleEn: 'Hex & Cackle Routine',
    subtitleIt: 'Bersaglio & Immunità 24h → Applica Fattura (CD 17) → Cackle (+1 round)',
    subtitleEn: 'Target & 24h Immunity → Apply Hex (DC 17) → Cackle (+1 round)',
  },
  druid: {
    icon: 'nature',
    titleIt: 'Turno Druidico & Ignis',
    titleEn: 'Druid Turn & Ignis',
    subtitleIt: 'Wild Shape → Incantesimo / Fire Bolt / Naturali → Attacco & Trip di Ignis',
    subtitleEn: 'Wild Shape → Spell / Fire Bolt / Natural → Ignis Attack & Trip',
  },
  generic: {
    icon: 'checklist',
    titleIt: 'Turno Guidato',
    titleEn: 'Guided Turn',
    subtitleIt: 'Verifica Buff → Check Incantesimo → Attacco Principale',
    subtitleEn: 'Check Buffs → Spell Checks → Primary Attack',
  },
}

export function GuidedTurnModal({
  isOpen,
  onClose,
  char,
  session,
  effectiveAbilities,
  allBuffs,
  activeBuffIds,
}: GuidedTurnModalProps) {
  const { locale, t } = useTranslation()
  const isIt = locale === 'it'
  const advanceCharacterTurn = useSessionStore((s) => s.advanceCharacterTurn)

  const [flowKey, setFlowKey] = useState(0)
  const archetype = resolveGuidedArchetype(char)
  const meta = ROUTINE_META[archetype]
  const currentRound = session.currentRound ?? 1

  useEffect(() => {
    if (!isOpen) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isOpen, onClose])

  const handleRestart = () => {
    setFlowKey((k) => k + 1)
  }

  const dialogRef = useRef<HTMLDivElement>(null)
  useFocusTrap(dialogRef, isOpen)

  const handleEndTurn = () => {
    advanceCharacterTurn(char.id, char)
    setFlowKey((k) => k + 1)
  }

  const flowProps = {
    char,
    session,
    effectiveAbilities,
    allBuffs,
    activeBuffIds,
    isIt,
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
          aria-modal="true"
          aria-label={t('guidedTurn.modalTitle')}
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            ref={dialogRef}
            initial={{ y: 24, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 24, opacity: 0, scale: 0.98 }}
            transition={{ type: 'spring', damping: 24, stiffness: 280 }}
            className="relative w-full sm:max-w-2xl max-h-[92dvh] bg-surface-container/95 backdrop-blur-xl border-t sm:border border-white/15 shadow-[0_0_60px_rgba(0,240,255,0.18)] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-4 border-b border-white/10 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/15 px-2.5 py-0.5 font-label text-[10px] font-black uppercase tracking-widest text-primary">
                    <span aria-hidden="true" className="material-symbols-outlined text-xs">{meta.icon}</span>
                    {t('guidedTurn.button')}
                  </span>
                  <span
                    data-testid="guided-turn-round"
                    className="rounded-full border border-white/15 bg-surface-container-high px-2.5 py-0.5 font-label text-[10px] font-bold uppercase tracking-wider text-white"
                  >
                    {t('combat.round')} {currentRound}
                  </span>
                  <span className="font-label text-[11px] text-tertiary truncate">
                    {char.name}
                  </span>
                </div>
                <h2 className="font-headline text-lg sm:text-xl font-bold text-white mt-1">
                  {isIt ? meta.titleIt : meta.titleEn}
                </h2>
                <p className="font-label text-[11px] text-tertiary mt-0.5">
                  {isIt ? meta.subtitleIt : meta.subtitleEn}
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label={t('common.close')}
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-white/10 text-tertiary hover:text-white hover:bg-white/10 hover:border-white/20 transition-colors cursor-pointer"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-xl">close</span>
              </button>
            </div>

            {/* Scrollable progressive steps */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-3">
              <div key={`${char.id}-${flowKey}`}>
                {archetype === 'magus' && <MagusGuidedFlow {...flowProps} />}
                {archetype === 'monk' && <MonkGuidedFlow {...flowProps} />}
                {archetype === 'bloodrager' && <BloodragerGuidedFlow {...flowProps} />}
                {archetype === 'rogue' && <RogueGuidedFlow {...flowProps} />}
                {archetype === 'witch' && <WitchGuidedFlow {...flowProps} />}
                {archetype === 'druid' && <DruidGuidedFlow {...flowProps} />}
                {archetype === 'generic' && <GenericGuidedFlow {...flowProps} />}
              </div>
            </div>

            {/* Footer: Restart & End Turn (Round +1) */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3.5 border-t border-white/10 bg-surface-container-high/60 shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={handleRestart}
                className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-surface-container px-3 py-2 font-label text-xs font-bold uppercase tracking-wider text-tertiary hover:text-white hover:border-white/30 transition-colors cursor-pointer"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-sm">replay</span>
                {t('guidedTurn.restart')}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-white/10 bg-surface-container px-3 py-2 font-label text-xs font-bold uppercase tracking-wider text-tertiary hover:text-white transition-colors cursor-pointer"
                >
                  {t('common.close')}
                </button>
                <button
                  type="button"
                  onClick={handleEndTurn}
                  className="flex items-center gap-1.5 rounded-xl border border-primary/50 bg-primary/20 hover:bg-primary/30 px-4 py-2 font-label text-xs font-black uppercase tracking-wider text-primary shadow-[0_0_15px_rgba(0,240,255,0.2)] transition active:scale-95 cursor-pointer"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-sm">skip_next</span>
                  {t('guidedTurn.endTurn', { nextRound: currentRound + 1 })}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
