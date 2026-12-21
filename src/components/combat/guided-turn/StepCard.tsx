import { useState, type ReactNode } from 'react'
import type { DiceRoll, RollResult } from '../../../types/dice'
import { rollDice } from '../../../lib/dice-engine'
import { useDiceStore } from '../../../store/useDiceStore'

export type StepStatus = 'pending' | 'active' | 'done' | 'skipped'

export interface StepCardProps {
  stepNumber: number
  title: string
  actionBadge: string
  actionColor?: 'primary' | 'secondary' | 'amber' | 'error' | 'neutral'
  status: StepStatus
  summary?: string
  children: ReactNode
  onSkip?: () => void
  onSelect?: () => void
  skipLabel?: string
}

const BADGE_COLORS: Record<NonNullable<StepCardProps['actionColor']>, string> = {
  primary: 'border-primary/40 bg-primary/15 text-primary',
  secondary: 'border-secondary/40 bg-secondary/15 text-secondary',
  amber: 'border-amber-400/40 bg-amber-400/15 text-amber-300',
  error: 'border-error/40 bg-error/15 text-error',
  neutral: 'border-white/15 bg-white/5 text-tertiary',
}

export function StepCard({
  stepNumber,
  title,
  actionBadge,
  actionColor = 'primary',
  status,
  summary,
  children,
  onSkip,
  onSelect,
  skipLabel = 'Salta',
}: StepCardProps) {
  const isActive = status === 'active'
  const isDone = status === 'done'
  const isSkipped = status === 'skipped'

  // Manual expand/collapse override resets whenever the step's status changes
  const [manualOpen, setManualOpen] = useState<boolean | null>(null)
  const [prevStatus, setPrevStatus] = useState<StepStatus>(status)
  if (status !== prevStatus) {
    setPrevStatus(status)
    setManualOpen(null)
  }

  const isExpanded = manualOpen !== null ? manualOpen : isActive

  const handleHeaderClick = () => {
    setManualOpen(!isExpanded)
    onSelect?.()
  }

  return (
    <div
      data-testid={`guided-step-${stepNumber}`}
      data-status={status}
      className={`rounded-2xl border transition-all ${
        isActive
          ? 'border-primary/50 bg-surface-container-high/90 shadow-[0_0_24px_rgba(0,240,255,0.14)]'
          : isDone
          ? 'border-emerald-400/30 bg-emerald-950/20'
          : isSkipped
          ? 'border-white/5 bg-surface-container/40 opacity-70'
          : 'border-white/10 bg-surface-container/65'
      }`}
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        onClick={handleHeaderClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            handleHeaderClick()
          }
        }}
        className="flex items-center justify-between gap-2 px-3.5 py-2.5 cursor-pointer select-none"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full font-label text-xs font-black ${
              isDone
                ? 'bg-emerald-400/20 text-emerald-300 border border-emerald-400/40'
                : isActive
                ? 'bg-primary text-black shadow-[0_0_10px_rgba(0,240,255,0.5)]'
                : isSkipped
                ? 'bg-white/5 text-tertiary border border-white/10'
                : 'bg-surface-container-highest text-tertiary border border-white/10'
            }`}
          >
            {isDone ? (
              <span className="material-symbols-outlined text-sm">check</span>
            ) : isSkipped ? (
              <span className="material-symbols-outlined text-sm">remove</span>
            ) : (
              stepNumber
            )}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3
                className={`font-headline text-sm font-bold tracking-wide ${
                  isSkipped ? 'text-tertiary line-through' : 'text-white'
                }`}
              >
                {title}
              </h3>
              <span
                className={`rounded-full border px-2 py-0.5 font-label text-[9px] font-bold uppercase tracking-wider ${BADGE_COLORS[actionColor]}`}
              >
                {actionBadge}
              </span>
            </div>
            {summary && (
              <p className="font-label text-[11px] text-tertiary truncate mt-0.5">{summary}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {onSkip && isActive && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onSkip()
              }}
              className="rounded-lg border border-white/10 bg-surface-container px-2 py-1 font-label text-[10px] font-bold uppercase tracking-wider text-tertiary hover:text-white hover:border-white/25 transition-colors cursor-pointer"
            >
              {skipLabel}
            </button>
          )}
          <span
            className={`material-symbols-outlined text-base text-tertiary transition-transform ${
              isExpanded ? 'rotate-180' : ''
            }`}
          >
            expand_more
          </span>
        </div>
      </div>

      {isExpanded && <div className="px-3.5 pb-3.5 pt-0.5 space-y-2.5">{children}</div>}
    </div>
  )
}

/**
 * Rolls a dice check inline using the CSPRNG dice engine and logs it into
 * useDiceStore.history (visible in DiceRollLog) without opening the blocking overlay.
 */
export function rollInlineAndLog(roll: DiceRoll): RollResult {
  const result = rollDice(roll)
  useDiceStore.getState().setResult(result)
  return result
}

export interface InlineRollResultBadgeProps {
  result: RollResult
  dc?: number
  isIt?: boolean
}

export function InlineRollResultBadge({ result, dc, isIt = true }: InlineRollResultBadgeProps) {
  const nat = result.naturalRolls[0]
  const isNat1 = result.diceType === 20 && nat === 1
  const isNat20 = result.diceType === 20 && nat === 20
  const passed = dc !== undefined ? result.total >= dc : undefined

  const borderCls =
    passed === true
      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
      : passed === false
      ? 'border-error/50 bg-error/15 text-error'
      : result.isCriticalThreat
      ? 'border-secondary/60 bg-secondary/15 text-secondary'
      : isNat1
      ? 'border-error/50 bg-error/15 text-error'
      : 'border-primary/40 bg-primary/10 text-primary'

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 font-label text-xs ${borderCls}`}
    >
      <div className="flex items-center gap-2">
        <span className="text-lg font-black tabular-nums">{result.total}</span>
        <span className="text-[11px] opacity-85">{result.formula}</span>
      </div>
      <div className="flex items-center gap-1.5">
        {dc !== undefined && (
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${
              passed ? 'bg-emerald-400 text-black' : 'bg-error text-white'
            }`}
          >
            {passed
              ? isIt
                ? `Superato (CD ${dc})`
                : `Passed (DC ${dc})`
              : isIt
              ? `Fallito (CD ${dc})`
              : `Failed (DC ${dc})`}
          </span>
        )}
        {dc === undefined && result.isCriticalThreat && (
          <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-black">
            {isIt ? 'Minaccia Critico!' : 'Crit Threat!'}
          </span>
        )}
        {dc === undefined && isNat20 && !result.isCriticalThreat && (
          <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-black">
            Nat 20
          </span>
        )}
        {dc === undefined && isNat1 && (
          <span className="rounded-full bg-error px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
            Nat 1
          </span>
        )}
      </div>
    </div>
  )
}
