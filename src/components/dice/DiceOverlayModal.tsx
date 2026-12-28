import { useCallback, useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useDiceStore } from '../../store/useDiceStore'
import type { DiceRoll } from '../../types/dice'
import { rollDice } from '../../lib/dice-engine'
import { DiceRollingAnimation } from './DiceRollingAnimation'
import { CRIT_HIT_SHAKE, FUMBLE_GLITCH_SHAKE, SNAPPY_SPRING } from '../../lib/motion-presets'
import { useTranslation } from '../../i18n'
import { useFocusTrap } from '../../hooks/useFocusTrap'

export function DiceOverlayModal() {
  const { isOpen, isRolling, pendingRoll, lastResult, openRoll, setResult, close } = useDiceStore()
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isConfirmingRef = useRef(false)
  const [critConfirmed, setCritConfirmed] = useState<boolean | null>(null)
  const [confirmationResult, setConfirmationResult] = useState<number | null>(null)
  const { locale, t } = useTranslation()
  const dialogRef = useRef<HTMLElement>(null)
  useFocusTrap(dialogRef, isOpen)

  const resolveRollImmediately = useCallback(() => {
    if (!pendingRoll) return
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    const result = rollDice(pendingRoll)
    if (isConfirmingRef.current) {
      setCritConfirmed(result.naturalRolls[0] === 1 ? false : null)
      setConfirmationResult(result.total)
      isConfirmingRef.current = false
    }
    setResult(result)
  }, [pendingRoll, setResult])

  useEffect(() => {
    if (!isOpen || !pendingRoll) return
    timerRef.current = setTimeout(() => {
      resolveRollImmediately()
    }, 1200)
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [isOpen, pendingRoll, resolveRollImmediately])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { close(); setCritConfirmed(null); setConfirmationResult(null) }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [close])

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          style={{ backdropFilter: 'blur(16px)', background: 'rgba(10,10,18,0.85)' }}
          onClick={close}
        >
          <motion.section
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={pendingRoll?.label ?? lastResult?.label ?? 'Dice Roll'}
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={{ type: 'spring', damping: 20 }}
            className="relative w-full max-w-lg bg-surface-container/95 backdrop-blur-xl border border-white/10 shadow-[0_0_60px_rgba(0,240,255,0.15)] rounded-3xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="absolute top-4 right-4 z-10 w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-white/10 text-tertiary hover:text-white hover:bg-white/10 hover:border-white/20 transition-colors cursor-pointer"
              onClick={close}
              aria-label={t('common.close')}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-xl">close</span>
            </button>

            {/* Header */}
            <div className="p-8 pb-0 text-center">
              <h2 className="font-headline text-xs uppercase tracking-[0.3em] text-secondary mb-2 neon-glow-accent font-bold">
                {pendingRoll?.label ?? lastResult?.label}
              </h2>
              <div className="h-0.5 w-16 bg-gradient-to-r from-primary to-secondary mx-auto rounded-full" />
            </div>

            {/* Dice type display */}
            <div className="flex justify-center gap-6 mt-8">
              <div className="flex flex-col items-center">
                <div className="w-14 h-14 flex items-center justify-center bg-surface-container-high border border-primary/30 text-primary rounded-xl shadow-[0_0_15px_rgba(0,240,255,0.15)]">
                  <span aria-hidden="true" className="material-symbols-outlined text-4xl">casino</span>
                </div>
                <span className="font-label text-[10px] mt-2 text-tertiary uppercase tracking-widest">
                  d{pendingRoll?.diceType ?? lastResult?.diceType}
                </span>
              </div>
            </div>

            {/* Content area */}
            <div
              onClick={isRolling ? resolveRollImmediately : undefined}
              className={`py-8 px-8 flex flex-col items-center min-h-[200px] ${
                isRolling ? 'cursor-pointer select-none group/roller' : ''
              }`}
              title={isRolling ? "Clicca per completare il tiro immediatamente" : undefined}
            >
              {isRolling ? (
                <div className="flex flex-col items-center gap-2">
                  <DiceRollingAnimation diceType={pendingRoll?.diceType ?? 20} />
                  <span className="font-label text-[11px] text-tertiary/70 group-hover/roller:text-primary transition-colors animate-pulse mt-2">
                    Clicca per saltare l'animazione
                  </span>
                </div>
              ) : lastResult ? (
                <>
                  {/* Big result number */}
                  <div className="relative mb-4 flex items-center justify-center">
                    {/* Crit Shockwave Ring */}
                    {(lastResult.isCriticalThreat || lastResult.naturalRolls?.[0] === 20) && (
                      <div className="absolute w-36 h-36 rounded-full border-2 border-secondary animate-crit-shockwave pointer-events-none" />
                    )}

                    <div
                      className="absolute inset-0 rounded-full"
                      style={{ background: lastResult.isCriticalThreat ? 'rgba(217,70,239,0.2)' : 'rgba(0,240,255,0.15)', filter: 'blur(35px)' }}
                    />
                    <motion.span
                      variants={
                        lastResult.isCriticalThreat || lastResult.naturalRolls?.[0] === 20
                          ? CRIT_HIT_SHAKE
                          : lastResult.diceType === 20 && lastResult.naturalRolls?.[0] === 1
                          ? FUMBLE_GLITCH_SHAKE
                          : undefined
                      }
                      initial={
                        lastResult.isCriticalThreat || (lastResult.diceType === 20 && lastResult.naturalRolls?.[0] === 1)
                          ? 'initial'
                          : { scale: 1.35, opacity: 0 }
                      }
                      animate={
                        lastResult.isCriticalThreat || (lastResult.diceType === 20 && lastResult.naturalRolls?.[0] === 1)
                          ? 'animate'
                          : { scale: 1, opacity: 1 }
                      }
                      transition={
                        !(lastResult.isCriticalThreat || (lastResult.diceType === 20 && lastResult.naturalRolls?.[0] === 1))
                          ? SNAPPY_SPRING
                          : undefined
                      }
                      className="relative font-label text-[7rem] font-black leading-none"
                      style={{
                        color:
                          lastResult.diceType === 20 && lastResult.naturalRolls?.[0] === 1
                            ? '#ff4b60'
                            : lastResult.isCriticalThreat
                            ? '#d946ef'
                            : '#00f0ff',
                        textShadow:
                          lastResult.diceType === 20 && lastResult.naturalRolls?.[0] === 1
                            ? '0 0 35px rgba(255,75,96,0.6)'
                            : lastResult.isCriticalThreat
                            ? '0 0 35px rgba(217,70,239,0.6)'
                            : '0 0 35px rgba(0,240,255,0.45)',
                      }}
                    >
                      {lastResult.total}
                    </motion.span>
                  </div>

                  {/* Crit result badge */}
                  {critConfirmed === true && (
                    <motion.div
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      className="px-4 py-1.5 bg-secondary/20 border border-secondary font-label text-xs uppercase tracking-widest text-secondary rounded-full mb-4 shadow-[0_0_15px_rgba(217,70,239,0.3)] font-bold"
                    >
                      {locale === 'it' ? 'Critico Confermato!' : 'Critical Hit Confirmed!'}
                    </motion.div>
                  )}
                  {critConfirmed === false && (
                    <motion.div
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      className="px-4 py-1.5 bg-error/15 border border-error font-label text-xs uppercase tracking-widest text-error rounded-full mb-4 font-bold"
                    >
                      {locale === 'it' ? 'Critico Fallito — 1 Naturale' : 'Critical Failed — Natural 1'}
                    </motion.div>
                  )}
                  {critConfirmed === null && lastResult.isCriticalThreat && (
                    <motion.div
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      className="px-4 py-1.5 bg-secondary/20 border border-secondary font-label text-xs uppercase tracking-widest text-secondary rounded-full mb-4 shadow-[0_0_15px_rgba(217,70,239,0.3)] font-bold"
                    >
                      {locale === 'it' ? 'Minaccia di Critico! — Conferma il Tiro' : 'Critical Threat! — Confirm Roll'}
                    </motion.div>
                  )}

                  {/* Formula breakdown */}
                  <div className="w-full bg-surface-container-lowest border border-white/5 rounded-2xl p-4 font-label text-xs text-on-surface-variant text-center space-y-2">
                    <div>{lastResult.formula}</div>
                    {lastResult.breakdown && lastResult.breakdown.length > 0 && (
                      <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                        {lastResult.breakdown.map((item, idx) => {
                          const isPositive = item.value > 0
                          const isNegative = item.value < 0
                          const badgeClass = isNegative
                            ? 'bg-error/15 border-error/40 text-error'
                            : isPositive
                            ? 'bg-primary/15 border-primary/40 text-primary'
                            : 'bg-surface-container-high border-white/10 text-tertiary'

                          return (
                            <span
                              key={idx}
                              className={`px-2 py-0.5 border text-[10px] font-label font-bold tracking-wider rounded-md ${badgeClass}`}
                            >
                              {isPositive ? `+${item.value}` : item.value} {item.label}
                            </span>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </div>

            {/* Actions */}
            {!isRolling && lastResult && (
              <div className="p-6 md:p-8 pt-0 flex flex-col gap-2.5">
                {pendingRoll?.followUpRoll ? (
                  <>
                    {confirmationResult !== null ? (
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-center gap-2 py-1 px-3 rounded-lg bg-secondary/15 border border-secondary/30 text-secondary font-label text-xs font-bold">
                          <span aria-hidden="true" className="material-symbols-outlined text-sm">verified</span>
                          <span>
                            {locale === 'it'
                              ? `Tiro di Conferma: ${confirmationResult}`
                              : `Confirmation Roll: ${confirmationResult}`}
                          </span>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            className="flex-1 py-3.5 bg-gradient-to-r from-secondary to-secondary-container text-white font-label font-bold text-xs uppercase tracking-wider rounded-xl shadow-[0_0_20px_rgba(217,70,239,0.35)] hover:shadow-[0_0_30px_rgba(217,70,239,0.55)] transition active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                            onClick={() => {
                              const followUp = pendingRoll.followUpRoll
                              if (!followUp) return
                              const mult = pendingRoll.critMultiplier ?? 2
                              const finalRoll: DiceRoll = {
                                ...followUp,
                                count: followUp.count * mult,
                                modifier: followUp.modifier * mult,
                                label: `${followUp.label} [CRIT x${mult}]`,
                              }
                              setCritConfirmed(null)
                              setConfirmationResult(null)
                              openRoll(finalRoll)
                            }}
                          >
                            <span aria-hidden="true" className="material-symbols-outlined text-base">colorize</span>
                            <span>
                              {locale === 'it'
                                ? `Tira Danno Crit (x${pendingRoll.critMultiplier ?? 2})`
                                : `Roll Crit Dmg (x${pendingRoll.critMultiplier ?? 2})`}
                            </span>
                          </button>
                          <button
                            type="button"
                            className="flex-1 py-3.5 bg-surface-container-high hover:bg-surface-container-highest border border-white/10 hover:border-primary/40 text-white font-label font-bold text-xs uppercase tracking-wider rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                            onClick={() => {
                              const followUp = pendingRoll.followUpRoll
                              if (!followUp) return
                              const finalRoll: DiceRoll = {
                                ...followUp,
                                count: followUp.count,
                                modifier: followUp.modifier,
                                label: followUp.label,
                              }
                              setCritConfirmed(null)
                              setConfirmationResult(null)
                              openRoll(finalRoll)
                            }}
                          >
                            <span aria-hidden="true" className="material-symbols-outlined text-base text-primary">colorize</span>
                            <span>{locale === 'it' ? 'Tira Danno Normale' : 'Roll Normal Dmg'}</span>
                          </button>
                        </div>
                      </div>
                    ) : critConfirmed === null && lastResult.isCriticalThreat ? (
                      <div className="flex gap-3">
                        <button
                          type="button"
                          className="flex-1 py-3.5 bg-gradient-to-r from-secondary to-secondary-container text-white font-label font-bold text-xs md:text-sm uppercase tracking-wider rounded-xl hover:shadow-[0_0_25px_rgba(217,70,239,0.45)] transition active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                          onClick={() => {
                            if (!pendingRoll) return
                            isConfirmingRef.current = true
const bonus = pendingRoll.critConfirmationBonus ?? 0
                            const confirmPrefix = locale === 'it' ? 'Conferma' : 'Confirm'
                            const confirmBonusLabel = locale === 'it' ? 'Bonus Conferma Critico' : 'Crit Confirm Bonus'
                            openRoll({
                              ...pendingRoll,
                              modifier: pendingRoll.modifier + bonus,
                              breakdown: bonus > 0
                                ? [...(pendingRoll.breakdown ?? []), { label: confirmBonusLabel, value: bonus }]
                                : pendingRoll.breakdown,
                              label: `${confirmPrefix}: ${pendingRoll.label}`,
                            })
                          }}
                        >
                          <span aria-hidden="true" className="material-symbols-outlined text-base">verified</span>
                          {t('dice.confirmCrit')}
                        </button>
                        <button
                          type="button"
                          className="flex-1 py-3.5 bg-surface-container-high hover:bg-surface-container-highest border border-white/10 hover:border-secondary/40 text-white font-label font-bold text-xs md:text-sm uppercase tracking-wider rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                          onClick={() => {
                            const followUp = pendingRoll.followUpRoll
                            if (!followUp) return
                            const finalRoll: DiceRoll = {
                              ...followUp,
                              count: followUp.count,
                              modifier: followUp.modifier,
                              label: followUp.label,
                            }
                            setCritConfirmed(null)
                            setConfirmationResult(null)
                            openRoll(finalRoll)
                          }}
                        >
                          <span aria-hidden="true" className="material-symbols-outlined text-base text-secondary">colorize</span>
                          {locale === 'it' ? 'Tira Danno' : 'Roll Damage'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="w-full py-3.5 bg-gradient-to-r from-secondary to-secondary-container text-white font-label font-bold text-xs md:text-sm uppercase tracking-wider rounded-xl shadow-[0_0_20px_rgba(217,70,239,0.35)] hover:shadow-[0_0_30px_rgba(217,70,239,0.55)] transition active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                        onClick={() => {
                          const followUp = pendingRoll.followUpRoll
                          if (!followUp) return
                          const isCrit = critConfirmed === true
                          const mult = isCrit ? (pendingRoll.critMultiplier ?? 2) : 1
                          const finalRoll: DiceRoll = {
                            ...followUp,
                            count: followUp.count * mult,
                            modifier: followUp.modifier * mult,
                            label: isCrit
                              ? `${followUp.label} [CRIT x${mult}]`
                              : followUp.label,
                          }
                          setCritConfirmed(null)
                          setConfirmationResult(null)
                          openRoll(finalRoll)
                        }}
                      >
                        <span aria-hidden="true" className="material-symbols-outlined text-base">colorize</span>
                        <span>
                          {critConfirmed === true
                            ? `${locale === 'it' ? 'Tira Danno Critico' : 'Roll Critical Damage'} (${pendingRoll.followUpLabel ? `${pendingRoll.followUpLabel} x${pendingRoll.critMultiplier ?? 2}` : 'Crit'})`
                            : `${locale === 'it' ? 'Tira Danno' : 'Roll Damage'} ${pendingRoll.followUpLabel ? `(${pendingRoll.followUpLabel})` : ''}`}
                        </span>
                      </button>
                    )}

                    {/* Secondary Row: Roll Again and Dismiss */}
                    <div className="flex gap-3">
                      <button
                        type="button"
                        className="flex-1 py-2.5 bg-surface-container-high hover:bg-surface-container-highest border border-white/10 hover:border-primary/40 text-tertiary hover:text-white font-label text-xs uppercase tracking-wider rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                        onClick={() => { setCritConfirmed(null); if (pendingRoll) openRoll({ ...pendingRoll }) }}
                      >
                        <span aria-hidden="true" className="material-symbols-outlined text-sm">refresh</span>
                        {t('dice.rollAgain')}
                      </button>
                      <button
                        type="button"
                        className="flex-1 py-2.5 border border-white/10 text-tertiary font-label text-xs uppercase tracking-wider rounded-xl hover:bg-white/5 hover:text-white transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                        onClick={() => { close(); setCritConfirmed(null) }}
                      >
                        <span aria-hidden="true" className="material-symbols-outlined text-sm">close</span>
                        {t('dice.dismiss')}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex gap-4">
                    {critConfirmed === null && lastResult.isCriticalThreat ? (
                      <button
                        className="flex-1 py-4 bg-gradient-to-r from-secondary to-secondary-container text-white font-label font-bold text-sm uppercase tracking-widest rounded-xl hover:shadow-[0_0_25px_rgba(217,70,239,0.45)] transition active:scale-95 cursor-pointer"
                        onClick={() => {
                          if (!pendingRoll) return
                          isConfirmingRef.current = true
                          openRoll({ ...pendingRoll, label: `${locale === 'it' ? 'Conferma' : 'Confirm'}: ${pendingRoll.label}` })
                        }}
                      >
                        {t('dice.confirmCrit')}
                      </button>
                    ) : (
                      <button
                        className="flex-1 py-4 bg-gradient-to-r from-primary to-primary-container text-black font-label font-bold text-sm uppercase tracking-widest rounded-xl hover:shadow-[0_0_25px_rgba(0,240,255,0.45)] transition active:scale-95 cursor-pointer"
                        onClick={() => { setCritConfirmed(null); if (pendingRoll) openRoll({ ...pendingRoll }) }}
                      >
                        {t('dice.rollAgain')}
                      </button>
                    )}
                    <button
                      className="flex-1 py-4 border border-white/15 text-tertiary font-label text-sm uppercase tracking-widest rounded-xl hover:bg-white/5 hover:text-white transition-colors cursor-pointer"
                      onClick={() => { close(); setCritConfirmed(null) }}
                    >
                      {t('dice.dismiss')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
