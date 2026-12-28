import type { BuffToggle, ConditionType } from '../../types/combat'
import { useInspectorStore } from '../../store/useInspectorStore'
import { useSessionStore } from '../../store/useSessionStore'
import { StatBreakdownTooltip } from '../ui/StatBreakdownTooltip'
import { buffModifierTokens } from '../../lib/buff-summary'
import { useTranslation, getConditionInfo } from '../../i18n'

interface HudActivePillsProps {
  characterId: string
  conditions: ConditionType[]
  activeBuffs: BuffToggle[]
}

export function HudActivePills({
  characterId,
  conditions,
  activeBuffs,
}: HudActivePillsProps) {
  const { locale, t } = useTranslation()
  const isIt = locale === 'it'
  const toggleCondition = useSessionStore((s) => s.toggleCondition)
  const toggleBuff = useSessionStore((s) => s.toggleBuff)
  const openInspector = useInspectorStore((s) => s.openInspector)

  if (conditions.length === 0 && activeBuffs.length === 0) return null

  return (
    <div
      className="flex w-full xl:w-auto flex-nowrap items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5 xl:shrink-0 xl:max-w-[260px]"
      role="group"
      aria-label={t('hud.activeConditions')}
    >
      {conditions.map((cond) => {
        const info = getConditionInfo(cond, locale)
        return (
          <div
            key={`cond-${cond}`}
            className="group inline-flex items-center rounded-xl text-[11px] font-label font-bold uppercase tracking-wider bg-error/15 border border-error/45 text-error shadow-[0_0_8px_rgba(255,75,96,0.2)] hover:bg-error/25 hover:border-error/70 transition-all flex-shrink-0"
          >
            <StatBreakdownTooltip
              title={info?.name ?? cond}
              total={t('hud.conditionTag').toUpperCase()}
              breakdown={[]}
              notes={info?.penalties}
              align="left"
            >
              <button
                type="button"
                onClick={() => {
                  openInspector({
                    type: 'condition',
                    id: cond,
                    title: info?.name ?? cond,
                    subtitle: t('hud.activeCondition'),
                    description: info?.summary ?? t('hud.conditionDetails'),
                    tags: [t('hud.conditionTag')],
                    notes: info?.penalties,
                  })
                }}
                aria-label={`${t('hud.inspectCondition')} ${info?.name ?? cond}`}
                className="flex items-center gap-1 pl-2 pr-1 py-1 cursor-pointer hover:text-white transition-colors"
              >
                <span className="material-symbols-outlined text-xs">warning</span>
                <span className="text-[11px] leading-none">{isIt ? (info?.name ?? cond) : cond}</span>
              </button>
            </StatBreakdownTooltip>
            <button
              type="button"
              onClick={() => toggleCondition(characterId, cond)}
              aria-label={`${t('hud.removeCondition')} ${cond}`}
              className="pr-2 pl-1 py-1 text-error/80 hover:text-white cursor-pointer transition-colors"
              title={t('hud.removeCondition')}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        )
      })}

      {activeBuffs.map((buff) => {
        const tokens = buffModifierTokens(buff)
        const summary = tokens
          .map((tok) => (tok.value !== null ? `${tok.value > 0 ? '+' : ''}${tok.value} ${tok.label}` : `+${tok.label}`))
          .join(' · ')
        const isPenalty = buff.acMod < 0 || buff.attackMod < 0
        const accentClass = isPenalty
          ? 'bg-amber-500/15 border-amber-400/45 text-amber-200 hover:bg-amber-500/25'
          : 'bg-secondary/15 border-secondary/40 text-secondary hover:bg-secondary/25'

        return (
          <div
            key={`buff-${buff.id}`}
            data-testid={`hud-buff-pill-${buff.id}`}
            className={`group inline-flex items-center rounded-xl text-[11px] font-label font-bold tracking-wide border transition-all flex-shrink-0 ${accentClass}`}
          >
            <button
              type="button"
              onClick={() => {
                openInspector({
                  type: 'buff',
                  id: buff.id,
                  title: buff.name,
                  subtitle: buff.duration ?? (isIt ? 'Buff Attivo' : 'Active Buff'),
                  description: buff.description ?? (summary || (isIt ? 'Effetto attivo sul personaggio.' : 'Active effect on character.')),
                  tags: [isIt ? 'Buff' : 'Buff'],
                  notes: summary ? [summary] : undefined,
                })
              }}
              className="flex items-center gap-1 pl-2 pr-1 py-1 cursor-pointer hover:text-white transition-colors"
              title={summary ? `${buff.name} (${summary})` : buff.name}
            >
              <span className="material-symbols-outlined text-xs">bolt</span>
              <span className="text-[11px] leading-none max-w-[110px] truncate">{buff.name}</span>
            </button>
            <button
              type="button"
              onClick={() => toggleBuff(characterId, buff.id)}
              aria-label={`${isIt ? 'Disattiva buff' : 'Disable buff'} ${buff.name}`}
              className="pr-2 pl-1 py-1 opacity-75 hover:opacity-100 hover:text-white cursor-pointer transition-colors"
              title={isIt ? 'Disattiva' : 'Disable'}
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        )
      })}
    </div>
  )
}
