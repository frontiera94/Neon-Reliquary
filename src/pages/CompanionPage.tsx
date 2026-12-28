import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { useCharacterStore } from '../store/useCharacterStore'
import { useSessionStore } from '../store/useSessionStore'
import { useDiceStore } from '../store/useDiceStore'
import { abilityMod, parseDiceFormula } from '../lib/dice-engine'
import { COMPANION_PRESETS } from '../data/companion-presets'
import type { ConditionType } from '../types/combat'
import type { Companion } from '../types/companion'
import {
  useTranslation,
  getConditionInfo,
  translateAbilityFull,
  translateAbilityShort,
  translateSkillName,
  translateSize,
  translateNaturalAttack,
  translateTrick,
  translateCompanionType,
} from '../i18n'
import { STAGGER_CONTAINER, STAGGER_ITEM, SNAPPY_SPRING } from '../lib/motion-presets'
import { useFocusTrap } from '../hooks/useFocusTrap'

const ABILITY_KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const
const ABILITY_NAMES: Record<string, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
}

const ALL_CONDITIONS: ConditionType[] = [
  'shaken', 'sickened', 'fatigued', 'exhausted',
  'blinded', 'confused', 'dazed', 'frightened',
  'nauseated', 'paralyzed', 'prone', 'stunned',
]

export function CompanionPage() {
  const char = useCharacterStore((s) => s.activeCharacter())
  const setCompanion = useCharacterStore((s) => s.setCompanion)
  const removeCompanion = useCharacterStore((s) => s.removeCompanion)
  const session = useSessionStore((s) => (char ? s.getSession(char.id) : null))
  const {
    adjustCompanionHp,
    setCompanionTempHp,
    toggleCompanionCondition,
    setActiveCompanion,
    initSession,
  } = useSessionStore()
  const openRoll = useDiceStore((s) => s.openRoll)
  const { locale, t } = useTranslation()
  const isIt = locale === 'it'

  const [hpDelta, setHpDelta] = useState(1)
  const [tempEdit, setTempEdit] = useState<string | null>(null)
  const [selectedCompanionId, setSelectedCompanionId] = useState<string | null>(null)
  const [showManifestModal, setShowManifestModal] = useState(false)
  const [showDismissModal, setShowDismissModal] = useState(false)
  const manifestModalRef = useRef<HTMLDivElement>(null)
  const dismissModalRef = useRef<HTMLDivElement>(null)
  useFocusTrap(manifestModalRef, showManifestModal)
  useFocusTrap(dismissModalRef, showDismissModal)

  useEffect(() => {
    if (!showManifestModal && !showDismissModal) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowManifestModal(false)
        setShowDismissModal(false)
      }
    }

    const originalOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = originalOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [showManifestModal, showDismissModal])

  if (!char) {
    return (
      <div className="flex items-center justify-center h-64 text-tertiary font-label text-sm uppercase tracking-widest">
        {t('common.noCharacterSelected')}
      </div>
    )
  }

  if (!session) {
    initSession(char.id, char.maxHp)
    return null
  }

  const companions: Companion[] = char.companions ?? []

  if (companions.length === 0) {
    return (
      <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-6">
        <div className="text-center space-y-3">
          <div className="w-16 h-16 mx-auto bg-surface-container-high rounded-2xl border border-primary/30 flex items-center justify-center text-primary shadow-[0_0_20px_rgba(0,240,255,0.15)]">
            <span aria-hidden="true" className="material-symbols-outlined text-3xl">pets</span>
          </div>
          <h1 className="font-headline text-2xl sm:text-3xl font-black text-white tracking-tight uppercase">
            {t('companion.manifestTitle')}
          </h1>
          <p className="font-body text-xs sm:text-sm text-tertiary max-w-lg mx-auto leading-relaxed">
            {t('companion.manifestDesc', { name: char.name })}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {COMPANION_PRESETS.map((preset) => (
            <div
              key={preset.id}
              className="bg-surface-container/70 backdrop-blur-md border border-white/10 hover:border-primary/50 rounded-2xl p-6 transition duration-300 hover:shadow-[0_0_25px_rgba(0,240,255,0.15)] flex flex-col justify-between gap-4 group"
            >
              <div className="flex items-start gap-4">
                {preset.portrait ? (
                  <img
                    src={preset.portrait}
                    alt={preset.name}
                    className="w-16 h-16 object-cover rounded-xl border border-primary/40 flex-shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 bg-surface-container-high rounded-xl border border-primary/30 flex items-center justify-center text-primary flex-shrink-0">
                    <span aria-hidden="true" className="material-symbols-outlined text-2xl">pets</span>
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-label text-[10px] uppercase px-2 py-0.5 rounded-full bg-primary/20 text-primary border border-primary/40 font-semibold">
                      {translateCompanionType(preset.type, locale)}
                    </span>
                    <span className="font-label text-[10px] uppercase text-tertiary">
                      {translateSize(preset.size, locale)} {preset.species}
                    </span>
                  </div>
                  <h3 className="font-headline text-xl font-bold text-white group-hover:text-primary transition-colors">
                    {preset.name}
                  </h3>
                  <p className="font-body text-xs text-tertiary mt-1">
                    {t('hud.hp')}: {preset.maxHp} • {t('hud.ac')}: {preset.armorClass.total} • {t('hud.speed')}: {preset.speed}
                  </p>
                </div>
              </div>

              <div className="border-t border-white/5 pt-3 flex items-center justify-between">
                <span className="font-label text-xs text-tertiary">
                  {t('companion.attacks')}: {preset.attacks.map((a) => translateNaturalAttack(a.name, locale)).join(', ')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCompanion(char.id, preset)
                    setActiveCompanion(char.id, preset.id)
                  }}
                  className="px-4 py-2 bg-gradient-to-r from-primary to-cyan-400 text-on-primary font-label text-xs uppercase tracking-wider font-bold rounded-xl hover:shadow-[0_0_15px_rgba(0,240,255,0.3)] transition cursor-pointer flex items-center gap-1.5 active:scale-95"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-sm">add</span>
                  {t('companion.manifest')}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  const activeCompanion: Companion =
    companions.find((c) => c.id === (selectedCompanionId ?? session.activeCompanionId ?? companions[0]?.id)) ??
    companions[0]

  const currentHp = session.companionHp?.[activeCompanion.id] ?? activeCompanion.maxHp
  const tempHp = session.companionTempHp?.[activeCompanion.id] ?? 0
  const activeConditions = session.companionConditions?.[activeCompanion.id] ?? []

  // Dynamic condition penalties on companion
  const conditionAttackMod =
    (activeConditions.includes('shaken') || activeConditions.includes('frightened') ? -2 : 0) +
    (activeConditions.includes('sickened') ? -2 : 0) +
    (activeConditions.includes('prone') ? -4 : 0)

  const conditionDamageMod = activeConditions.includes('sickened') ? -2 : 0

  const conditionSaveMod =
    (activeConditions.includes('shaken') || activeConditions.includes('frightened') ? -2 : 0) +
    (activeConditions.includes('sickened') ? -2 : 0)

  const conditionSkillMod =
    (activeConditions.includes('shaken') || activeConditions.includes('frightened') ? -2 : 0) +
    (activeConditions.includes('sickened') ? -2 : 0)

  const conditionAcMod =
    (activeConditions.includes('blinded') ? -2 : 0) +
    (activeConditions.includes('stunned') ? -2 : 0)

  function handleSelectCompanion(comp: Companion) {
    setSelectedCompanionId(comp.id)
    setActiveCompanion(char!.id, comp.id)
  }

  function commitTemp() {
    if (tempEdit === null) return
    const val = parseInt(tempEdit)
    if (!isNaN(val) && val >= 0) {
      setCompanionTempHp(char!.id, activeCompanion.id, val)
    }
    setTempEdit(null)
  }

  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-6">
      {/* Multiple companions warning / switcher (if legacy multiple exist) */}
      {companions.length > 1 && (
        <div className="bg-surface-container-high/60 border border-secondary/30 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-[0_0_20px_rgba(255,180,0,0.08)]">
          <div className="flex items-center gap-2.5">
            <span aria-hidden="true" className="material-symbols-outlined text-secondary text-lg">info</span>
            <div>
              <p className="font-headline text-xs font-bold text-white uppercase tracking-wider">
                {t('companion.multipleCompanions')} ({companions.length})
              </p>
              <p className="font-body text-[11px] text-tertiary">
                {t('companion.multipleDesc')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {companions.map((comp) => {
              const isSelected = comp.id === activeCompanion.id
              return (
                <button
                  key={comp.id}
                  onClick={() => handleSelectCompanion(comp)}
                  className={`px-3 py-1 font-label text-xs uppercase tracking-wider rounded-xl transition flex items-center gap-1.5 border cursor-pointer ${
                    isSelected
                      ? 'border-primary text-primary bg-primary/20 shadow-[0_0_10px_rgba(0,240,255,0.2)] font-bold'
                      : 'border-white/10 text-tertiary hover:text-white hover:bg-white/5'
                  }`}
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-xs">pets</span>
                  {comp.name}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Active Companion Status & Action Bar */}
      <div className="flex flex-wrap items-center justify-between border-b border-white/10 pb-3 gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.7)]" />
          <span className="font-label text-xs uppercase tracking-wider text-white font-bold">
            {t('companion.bondedCompanion')}
          </span>
          <span className="text-white/20 text-xs">•</span>
          <span className="font-label text-xs text-secondary font-medium tracking-wide">
            {activeCompanion.name}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowManifestModal(true)}
            className="px-3 py-1.5 rounded-xl border border-primary/30 text-primary hover:bg-primary/10 font-label text-xs uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer"
            title={isIt ? 'Sostituisci compagno con un altro modello' : 'Replace companion with another preset'}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-sm">swap_horiz</span>
            {t('companion.replaceCompanion')}
          </button>
          <button
            onClick={() => setShowDismissModal(true)}
            className="px-3 py-1.5 rounded-xl border border-error/30 text-error hover:bg-error/10 font-label text-xs uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer"
            title={isIt ? 'Congeda compagno' : 'Dismiss / release companion'}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-sm">person_remove</span>
            {t('companion.dismiss')}
          </button>
        </div>
      </div>

      {/* Companion Profile Header */}
      <header className="bg-surface-container/70 backdrop-blur-md rounded-2xl p-6 border border-white/10 shadow-[0_0_25px_rgba(0,240,255,0.08)] flex flex-col md:flex-row items-center justify-between gap-6 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-primary/10 via-transparent to-transparent pointer-events-none" />

        <div className="flex items-center gap-5 relative z-10 w-full md:w-auto">
          {activeCompanion.portrait ? (
            <img
              src={activeCompanion.portrait}
              alt={activeCompanion.name}
              className="w-20 h-20 object-cover rounded-2xl border-2 border-primary/50 flex-shrink-0 shadow-[0_0_15px_rgba(0,240,255,0.2)]"
            />
          ) : (
            <div className="w-20 h-20 bg-surface-container-high rounded-2xl border-2 border-primary/40 flex items-center justify-center text-primary flex-shrink-0 shadow-[0_0_15px_rgba(0,240,255,0.1)]">
              <span aria-hidden="true" className="material-symbols-outlined text-4xl">pets</span>
            </div>
          )}

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-label text-[10px] uppercase px-2.5 py-0.5 rounded-full bg-primary/20 text-primary border border-primary/40 font-semibold tracking-wider">
                {translateCompanionType(activeCompanion.type, locale)}
              </span>
              <span className="font-label text-[10px] uppercase px-2.5 py-0.5 rounded-full bg-secondary/20 text-secondary border border-secondary/40 font-semibold tracking-wider">
                {translateSize(activeCompanion.size, locale)} {activeCompanion.species}
              </span>
              {activeCompanion.hitDice && (
                <span className="font-label text-[10px] uppercase px-2.5 py-0.5 rounded-full bg-surface-container-high text-tertiary border border-white/10">
                  {activeCompanion.hitDice}
                </span>
              )}
            </div>

            <h1 className="font-headline text-2xl sm:text-3xl font-black text-white mt-1.5 tracking-tight">
              {activeCompanion.name}
            </h1>
            <p className="font-label text-xs text-tertiary tracking-wider mt-0.5">
              {t('hud.speed')}: {activeCompanion.speed} • {t('hud.bab')}: +{activeCompanion.baseAttackBonus}
              {activeCompanion.senses ? ` • ${isIt ? 'Sensi' : 'Senses'}: ${activeCompanion.senses}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 relative z-10 w-full md:w-auto justify-end">
          <div className="text-right">
            <span className="font-label text-[10px] text-tertiary uppercase tracking-widest block">
              {t('companion.boundMaster')}
            </span>
            <span className="font-headline text-primary font-bold text-lg">{char.name}</span>
          </div>
        </div>
      </header>

      {/* Main Grid: Vitality & Defenses */}
      <motion.div
        variants={STAGGER_CONTAINER}
        initial="initial"
        animate="animate"
        className="grid grid-cols-1 lg:grid-cols-12 gap-6"
      >
        {/* Vitality Core */}
        <motion.section
          variants={STAGGER_ITEM}
          className="lg:col-span-6 bg-surface-container/70 backdrop-blur-md rounded-2xl p-6 border border-white/10 shadow-[0_0_20px_rgba(0,240,255,0.08)] flex flex-col items-center justify-center text-center relative overflow-hidden"
        >
          <h2 className="font-headline text-lg sm:text-xl font-bold uppercase tracking-wider text-secondary mb-4 neon-glow-accent">
            {t('companion.vitalityCore')}
          </h2>

          <motion.div
            key={currentHp}
            initial={{ scale: 1.1 }}
            animate={{ scale: 1 }}
            transition={SNAPPY_SPRING}
            className="font-label text-5xl sm:text-6xl font-black text-primary leading-none"
            style={{ textShadow: '0 0 25px rgba(0,240,255,0.3)' }}
          >
            {currentHp}
          </motion.div>
          <div className="font-label text-tertiary tracking-widest uppercase mt-2 text-xs">
            {t('companion.hitPoints')} / {activeCompanion.maxHp}
          </div>

          <div className="mt-6 flex items-center gap-3">
            <button
              onClick={() => adjustCompanionHp(char.id, activeCompanion.id, -hpDelta, activeCompanion.maxHp)}
              className="px-4 py-2 bg-error-container text-on-error-container hover:brightness-125 rounded-xl transition font-label text-xs uppercase tracking-widest cursor-pointer active:scale-95"
              aria-label={isIt ? 'Riduci PF compagno' : 'Decrease companion HP'}
            >
              {t('companion.damageBtn')}
            </button>
            <input
              type="number"
              min={1}
              value={hpDelta}
              aria-label={isIt ? 'Quantità punti ferita compagno' : 'Companion HP delta amount'}
              onChange={(e) => setHpDelta(Math.max(1, parseInt(e.target.value) || 1))}
              className="w-16 bg-surface-container-high text-on-surface font-label text-lg font-bold text-center py-2 rounded-xl border border-white/15 focus:border-primary focus:outline-none"
            />
            <button
              onClick={() => adjustCompanionHp(char.id, activeCompanion.id, hpDelta, activeCompanion.maxHp)}
              className="px-4 py-2 bg-primary-container text-on-primary-container hover:brightness-125 rounded-xl transition font-label text-xs uppercase tracking-widest cursor-pointer active:scale-95"
              aria-label={isIt ? 'Aumenta PF compagno' : 'Increase companion HP'}
            >
              {t('hud.heal')}
            </button>
          </div>

          <div className="mt-4">
            {tempEdit === null ? (
              <button
                onClick={() => setTempEdit(String(tempHp))}
                className="px-3 py-1.5 bg-surface-container-lowest font-label text-xs text-primary hover:bg-surface-container-high rounded-xl transition-colors cursor-pointer border border-primary/20"
              >
                {t('hud.temp').toUpperCase()} {t('hud.hp')}: {tempHp}
              </button>
            ) : (
              <div className="flex items-center gap-1 bg-surface-container-lowest px-2 py-1 rounded-xl border border-primary">
                <span className="font-label text-xs text-primary">{t('hud.temp').toUpperCase()} {t('hud.hp')}:</span>
                <input
                  autoFocus
                  type="number"
                  min={0}
                  value={tempEdit}
                  onChange={(e) => setTempEdit(e.target.value)}
                  onBlur={commitTemp}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitTemp()
                    if (e.key === 'Escape') setTempEdit(null)
                  }}
                  className="w-12 bg-transparent text-primary font-label text-xs text-center focus:outline-none"
                />
              </div>
            )}
          </div>
        </motion.section>

        {/* Defense Grid */}
        <motion.section
          variants={STAGGER_ITEM}
          className="lg:col-span-6 bg-surface-container/70 backdrop-blur-md rounded-2xl p-4 border border-white/10 shadow-[0_0_20px_rgba(0,240,255,0.08)] grid grid-cols-2 gap-3"
        >
          <div className="bg-surface-container-low/80 rounded-xl p-4 border border-white/5">
            <p className="font-label text-[10px] uppercase tracking-widest text-tertiary">
              {t('companion.armorClass')}
            </p>
            <p className="font-label text-3xl sm:text-4xl font-black text-white mt-1">
              {activeCompanion.armorClass.total + conditionAcMod}
            </p>
            <p className="font-label text-[10px] text-tertiary mt-1">
              {isIt ? 'CONT' : 'TOUCH'}: {activeCompanion.armorClass.touch + conditionAcMod} | {isIt ? 'IMP' : 'FLAT'}:{' '}
              {activeCompanion.armorClass.flatFooted + conditionAcMod}
            </p>
          </div>

          <button
            onClick={() =>
              openRoll({
                diceType: 20,
                count: 1,
                modifier: activeCompanion.initiativeBonus,
                label: isIt
                  ? `Iniziativa di ${activeCompanion.name}`
                  : `${activeCompanion.name} Initiative`,
              })
            }
            className="bg-surface-container-low/80 rounded-xl p-4 text-left hover:bg-surface-container-high/80 border border-white/5 hover:border-primary/40 transition-colors cursor-pointer group"
          >
            <p className="font-label text-[10px] uppercase tracking-widest text-primary font-semibold">
              {t('companion.initiative')}
            </p>
            <p className="font-label text-3xl sm:text-4xl font-black text-primary mt-1">
              +{activeCompanion.initiativeBonus}
            </p>
            <p className="font-label text-[10px] text-tertiary mt-1">{t('companion.clickToRoll')}</p>
          </button>

          <button
            onClick={() =>
              openRoll({
                diceType: 20,
                count: 1,
                modifier: activeCompanion.savingThrows.fort + conditionSaveMod,
                label: isIt
                  ? `TS Tempra di ${activeCompanion.name}`
                  : `${activeCompanion.name} Fortitude`,
                breakdown: [
                  { label: isIt ? 'Tempra Base' : 'Base Fort', value: activeCompanion.savingThrows.fort },
                  ...(conditionSaveMod !== 0 ? [{ label: isIt ? 'Condizioni' : 'Conditions', value: conditionSaveMod }] : []),
                ],
              })
            }
            className="bg-surface-container-low/80 rounded-xl p-4 text-left hover:bg-surface-container-high/80 border border-white/5 hover:border-secondary/40 transition-colors cursor-pointer group"
          >
            <p className="font-label text-[10px] uppercase tracking-widest text-secondary font-semibold">
              {t('companion.fortitude')}
            </p>
            <p className="font-label text-3xl sm:text-4xl font-black text-white mt-1">
              +{activeCompanion.savingThrows.fort + conditionSaveMod}
            </p>
            <p className="font-label text-[10px] text-tertiary mt-0.5">{t('companion.fortSave')}</p>
          </button>

          <button
            onClick={() =>
              openRoll({
                diceType: 20,
                count: 1,
                modifier: activeCompanion.savingThrows.ref + conditionSaveMod,
                label: isIt
                  ? `TS Riflessi di ${activeCompanion.name}`
                  : `${activeCompanion.name} Reflex`,
                breakdown: [
                  { label: isIt ? 'Riflessi Base' : 'Base Ref', value: activeCompanion.savingThrows.ref },
                  ...(conditionSaveMod !== 0 ? [{ label: isIt ? 'Condizioni' : 'Conditions', value: conditionSaveMod }] : []),
                ],
              })
            }
            className="bg-surface-container-low/80 rounded-xl p-4 text-left hover:bg-surface-container-high/80 border border-white/5 hover:border-secondary/40 transition-colors cursor-pointer group"
          >
            <p className="font-label text-[10px] uppercase tracking-widest text-secondary font-semibold">
              {t('companion.reflex')}
            </p>
            <p className="font-label text-3xl sm:text-4xl font-black text-white mt-1">
              +{activeCompanion.savingThrows.ref + conditionSaveMod}
            </p>
            <p className="font-label text-[10px] text-tertiary mt-0.5">{t('companion.refSave')}</p>
          </button>

          <button
            onClick={() =>
              openRoll({
                diceType: 20,
                count: 1,
                modifier: activeCompanion.savingThrows.will + conditionSaveMod,
                label: isIt
                  ? `TS Volontà di ${activeCompanion.name}`
                  : `${activeCompanion.name} Will`,
                breakdown: [
                  { label: isIt ? 'Volontà Base' : 'Base Will', value: activeCompanion.savingThrows.will },
                  ...(conditionSaveMod !== 0 ? [{ label: isIt ? 'Condizioni' : 'Conditions', value: conditionSaveMod }] : []),
                ],
              })
            }
            className="col-span-2 bg-surface-container-low/80 rounded-xl p-4 text-left hover:bg-surface-container-high/80 border border-white/5 hover:border-secondary/40 transition-colors cursor-pointer group"
          >
            <p className="font-label text-[10px] uppercase tracking-widest text-secondary font-semibold">
              {t('companion.willpower')}
            </p>
            <p className="font-label text-3xl sm:text-4xl font-black text-white mt-1">
              +{activeCompanion.savingThrows.will + conditionSaveMod}
            </p>
            <p className="font-label text-[10px] text-tertiary mt-0.5">{t('companion.willSave')}</p>
          </button>
        </motion.section>
      </motion.div>

      {/* Ability Scores Grid */}
      <section className="bg-surface-container/70 backdrop-blur-md rounded-2xl p-6 border border-white/10 shadow-[0_0_20px_rgba(0,240,255,0.08)]">
        <h2 className="font-headline text-lg sm:text-xl font-bold uppercase tracking-wider text-secondary mb-4 neon-glow-accent">
          {t('companion.abilityScores')}
        </h2>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
          {ABILITY_KEYS.map((key) => {
            const score = activeCompanion.abilities[key]
            const mod = abilityMod(score)
            const fullAbility = isIt ? translateAbilityFull(key, locale) : ABILITY_NAMES[key]
            return (
              <button
                key={key}
                onClick={() =>
                  openRoll({
                    diceType: 20,
                    count: 1,
                    modifier: mod,
                    label: isIt
                      ? `Prova di ${fullAbility} di ${activeCompanion.name}`
                      : `${activeCompanion.name} ${fullAbility} Check`,
                  })
                }
                className="bg-surface-container-low/80 rounded-xl p-3 hover:bg-surface-container-high/80 hover:shadow-[0_0_15px_rgba(0,240,255,0.2)] transition text-center cursor-pointer border border-white/5 hover:border-primary/40 active:scale-95"
              >
                <span className="font-label text-[10px] text-tertiary uppercase block">
                  {translateAbilityShort(key, locale)}
                </span>
                <span className="font-label text-2xl sm:text-3xl font-black text-primary block my-1">
                  {mod >= 0 ? `+${mod}` : mod}
                </span>
                <span className="font-label text-xs text-on-surface-variant block">{score}</span>
              </button>
            )
          })}
        </div>
      </section>

      {/* Natural Attacks */}
      <section className="bg-surface-container/70 backdrop-blur-md rounded-2xl p-6 border border-white/10 shadow-[0_0_20px_rgba(0,240,255,0.08)]">
        <h2 className="font-headline text-lg sm:text-xl font-bold uppercase tracking-wider text-secondary mb-4 neon-glow-accent">
          {t('companion.naturalAttacks')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {activeCompanion.attacks.map((atk, index) => {
            const totalAttack = atk.bonus + conditionAttackMod
            const critRange = atk.critRange ?? 20
            const critMult = atk.critMultiplier ?? 2
            const atkDisplayName = translateNaturalAttack(atk.name, locale)

            return (
              <div
                key={index}
                className="bg-surface-container-low/80 rounded-xl p-5 border border-white/5 border-l-4 border-l-primary flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-headline text-base sm:text-lg font-bold text-white">{atkDisplayName}</h3>
                    <span className="font-label text-xs text-secondary border border-secondary/30 px-2.5 py-0.5 rounded-full font-semibold">
                      {critRange < 20 ? `${critRange}-20` : '20'}/x{critMult}
                    </span>
                  </div>

                  {atk.damageType && (
                    <p className="font-label text-[11px] text-tertiary uppercase tracking-wider mb-2">
                      {isIt ? 'Tipo' : 'Type'}: {atk.damageType}
                    </p>
                  )}

                  {atk.notes && (
                    <p className="font-body text-xs text-on-surface-variant/90 mb-4 bg-surface-container-high/40 p-2.5 rounded-lg border-l-2 border-primary/50">
                      {atk.notes}
                    </p>
                  )}
                </div>

                <div className="flex gap-3 mt-4">
                  <button
                    onClick={() =>
                      openRoll({
                        diceType: 20,
                        count: 1,
                        modifier: totalAttack,
                        label: isIt
                          ? `${activeCompanion.name} - Attacco ${atkDisplayName}`
                          : `${activeCompanion.name} ${atk.name} Attack`,
                        critRange,
                        breakdown: [
                          { label: isIt ? 'Attacco Base' : 'Base Attack', value: atk.bonus },
                          ...(conditionAttackMod !== 0
                            ? [{ label: isIt ? 'Condizioni' : 'Conditions', value: conditionAttackMod }]
                            : []),
                        ],
                      })
                    }
                    className="flex-1 py-3 bg-gradient-to-r from-primary to-cyan-400 text-on-primary font-label text-xs uppercase tracking-widest hover:shadow-[0_0_20px_rgba(0,240,255,0.3)] rounded-xl transition font-bold cursor-pointer active:scale-95"
                  >
                    {t('companion.strike')} (+{totalAttack})
                  </button>

                  <button
                    onClick={() => {
                      const { count, sides, bonus } = parseDiceFormula(atk.damageDice)
                      const baseBonus = atk.damageBonus !== undefined && atk.damageBonus !== bonus
                        ? atk.damageBonus + bonus
                        : (atk.damageBonus ?? bonus)
                      const totalDmgBonus = baseBonus + conditionDamageMod
                      openRoll({
                        diceType: sides,
                        count,
                        modifier: totalDmgBonus,
                        label: isIt
                          ? `${activeCompanion.name} - Danno ${atkDisplayName}`
                          : `${activeCompanion.name} ${atk.name} Damage`,
                        breakdown: [
                          { label: isIt ? 'Danno Base' : 'Base Damage', value: baseBonus },
                          ...(conditionDamageMod !== 0
                            ? [{ label: isIt ? 'Condizioni' : 'Conditions', value: conditionDamageMod }]
                            : []),
                        ],
                      })
                    }}
                    className="flex-1 py-3 border border-secondary text-secondary font-label text-xs uppercase tracking-widest hover:bg-secondary/10 rounded-xl transition font-semibold cursor-pointer active:scale-95"
                  >
                    {isIt ? 'Danni' : 'Dmg'} ({atk.damageDice})
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* Skills & Special Qualities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Skills */}
        <section className="bg-surface-container/70 backdrop-blur-md rounded-2xl p-6 border border-white/10 shadow-[0_0_20px_rgba(0,240,255,0.08)]">
          <h2 className="font-headline text-lg sm:text-xl font-bold uppercase tracking-wider text-secondary mb-4 neon-glow-accent">
            {t('companion.trainedInstincts')}
          </h2>
          <div className="space-y-2">
            {activeCompanion.skills.map((skill, i) => {
              const totalSkill = skill.bonus + conditionSkillMod
              const skillDisplayName = translateSkillName(skill.name, locale)
              return (
                <button
                  key={i}
                  onClick={() =>
                    openRoll({
                      diceType: 20,
                      count: 1,
                      modifier: totalSkill,
                      label: isIt
                        ? `Prova di ${skillDisplayName} di ${activeCompanion.name}`
                        : `${activeCompanion.name} ${skill.name} Check`,
                      breakdown: [
                        { label: isIt ? 'Abilità Base' : 'Base Skill', value: skill.bonus },
                        ...(conditionSkillMod !== 0
                          ? [{ label: isIt ? 'Condizioni' : 'Conditions', value: conditionSkillMod }]
                          : []),
                      ],
                    })
                  }
                  className="w-full bg-surface-container-low/80 hover:bg-surface-container-high/80 p-3.5 rounded-xl flex items-center justify-between border border-white/5 hover:border-primary/40 transition text-left cursor-pointer group active:scale-[0.99]"
                >
                  <div>
                    <span className="font-headline text-sm font-bold text-white">
                      {skillDisplayName}
                    </span>
                    {skill.notes && (
                      <span className="font-label text-[10px] text-tertiary block mt-0.5">
                        {skill.notes}
                      </span>
                    )}
                  </div>
                  <span className="font-label text-base font-bold text-primary group-hover:drop-shadow-[0_0_8px_#00daf3]">
                    {totalSkill >= 0 ? `+${totalSkill}` : totalSkill}
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        {/* Tricks & Special Qualities */}
        <div className="space-y-6">
          {/* Tricks */}
          {activeCompanion.tricks && activeCompanion.tricks.length > 0 && (
            <section className="bg-surface-container/70 backdrop-blur-md rounded-2xl p-6 border border-white/10 shadow-[0_0_20px_rgba(0,240,255,0.08)]">
              <h2 className="font-headline text-lg sm:text-xl font-bold uppercase tracking-wider text-secondary mb-4 neon-glow-accent">
                {t('companion.knownTricks')} ({activeCompanion.tricks.length})
              </h2>
              <div className="flex flex-wrap gap-2">
                {activeCompanion.tricks.map((trick, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1 px-3 py-1 bg-surface-container-low/80 border border-white/10 rounded-full font-label text-xs text-white"
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-xs text-primary">check</span>
                    <span>{translateTrick(trick, locale)}</span>
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Special Qualities */}
          {activeCompanion.specialQualities && activeCompanion.specialQualities.length > 0 && (
            <section className="bg-surface-container/70 backdrop-blur-md rounded-2xl p-6 border border-white/10 shadow-[0_0_20px_rgba(0,240,255,0.08)]">
              <h2 className="font-headline text-lg sm:text-xl font-bold uppercase tracking-wider text-secondary mb-4 neon-glow-accent">
                {t('companion.specialQualitiesTitle')}
              </h2>
              <div className="space-y-3">
                {activeCompanion.specialQualities.map((sq, idx) => (
                  <div key={idx} className="bg-surface-container-low/80 p-3.5 rounded-xl border-l-4 border-l-primary border border-white/10">
                    <h3 className="font-headline text-xs uppercase tracking-wider text-primary font-bold">
                      {sq.name}
                    </h3>
                    <p className="font-body text-xs sm:text-sm text-on-surface-variant mt-1 leading-relaxed">
                      {sq.description}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Companion Conditions */}
      <section className="bg-surface-container/70 backdrop-blur-md rounded-2xl p-6 border border-white/10 shadow-[0_0_20px_rgba(0,240,255,0.08)]">
        <h2 className="font-headline text-lg sm:text-xl font-bold uppercase tracking-wider text-secondary mb-4 neon-glow-accent">
          {t('companion.afflictedConditions')} ({activeCompanion.name})
        </h2>
        <div className="flex flex-wrap gap-2">
          {ALL_CONDITIONS.map((cond) => {
            const isActive = activeConditions.includes(cond)
            const info = getConditionInfo(cond, locale)

            return (
              <div key={cond} className="relative group">
                <button
                  onClick={() => toggleCompanionCondition(char.id, activeCompanion.id, cond)}
                  className={`px-3 py-1.5 font-label text-xs uppercase tracking-wider rounded-xl transition cursor-pointer ${
                    isActive
                      ? 'bg-error-container text-white border border-error shadow-[0_0_12px_rgba(255,107,125,0.4)] font-bold'
                      : 'bg-surface-container-low/80 text-tertiary hover:text-error hover:bg-error-container/30 border border-white/10'
                  }`}
                >
                  {isIt ? info.name : cond}
                </button>
                {/* Desktop-only Tooltip */}
                <div className="hidden md:block pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-56 z-50 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  <div className="bg-surface-container-low border border-error/40 p-2.5 rounded-xl shadow-[0_4px_24px_rgba(0,0,0,0.8)] backdrop-blur-md">
                    <p className="font-headline text-error text-[11px] uppercase tracking-wider font-bold mb-1">
                      {info.name}
                    </p>
                    <p className="font-body text-on-surface-variant text-xs leading-snug">{info.summary}</p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* Preset Manifest Modal */}
      {showManifestModal &&
        (typeof document !== 'undefined' ? (
          createPortal(
            <div
              className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
              onClick={(e) => {
                if (e.target === e.currentTarget) setShowManifestModal(false)
              }}
            >
              <div
                ref={manifestModalRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="companion-manifest-modal-title"
                className="bg-surface-container border border-white/10 rounded-2xl p-6 max-w-2xl w-full max-h-[85vh] overflow-y-auto space-y-4 shadow-[0_0_50px_rgba(0,240,255,0.2)]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-3 gap-3">
                  <div>
                    <h3
                      id="companion-manifest-modal-title"
                      className="font-headline text-xl font-bold text-white uppercase tracking-tight flex items-center gap-2"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-primary">pets</span>
                      {companions.length > 0 ? t('companion.replaceModalTitle') : t('companion.manifestTitle')}
                    </h3>
                    {companions.length > 0 && (
                      <p className="font-body text-xs text-tertiary mt-1">
                        {t('companion.replaceModalDesc', { current: activeCompanion.name, master: char.name })}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowManifestModal(false)}
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-white/10 text-tertiary hover:text-white hover:bg-white/10 hover:border-white/20 transition-colors cursor-pointer"
                    aria-label={t('common.close')}
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-xl">close</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {COMPANION_PRESETS.map((preset) => {
                    const isCurrent =
                      preset.id === activeCompanion.id ||
                      (Boolean(activeCompanion.species) &&
                        preset.species.toLowerCase() === activeCompanion.species.toLowerCase() &&
                        preset.type === activeCompanion.type) ||
                      (Boolean(activeCompanion.name) &&
                        (preset.name.toLowerCase().includes(activeCompanion.name.toLowerCase()) ||
                          activeCompanion.name.toLowerCase().includes(preset.name.toLowerCase())))
                    return (
                      <div
                        key={preset.id}
                        className={`bg-surface-container-high/80 border rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors ${
                          isCurrent ? 'border-primary/50 bg-primary/5' : 'border-white/10 hover:border-primary/40'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          {preset.portrait ? (
                            <img
                              src={preset.portrait}
                              alt={preset.name}
                              className="w-12 h-12 object-cover rounded-xl border border-primary/40 flex-shrink-0"
                            />
                          ) : (
                            <div className="w-12 h-12 bg-surface-container rounded-xl border border-primary/30 flex items-center justify-center text-primary flex-shrink-0">
                              <span aria-hidden="true" className="material-symbols-outlined text-xl">pets</span>
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-label text-[10px] uppercase text-primary font-bold">
                                {translateCompanionType(preset.type, locale)} • {preset.species}
                              </span>
                              {isCurrent && (
                                <span className="font-label text-[10px] uppercase px-1.5 py-0.5 rounded-full bg-emerald-400/20 text-emerald-300 border border-emerald-400/40 font-bold">
                                  {isIt ? 'Attuale' : 'Current'}
                                </span>
                              )}
                            </div>
                            <h4 className="font-headline text-base font-bold text-white mt-0.5 truncate">{preset.name}</h4>
                            <p className="font-body text-xs text-tertiary mt-1">
                              {t('hud.hp')}: {preset.maxHp} • {t('hud.ac')}: {preset.armorClass.total} • {t('hud.speed')}: {preset.speed}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isCurrent}
                          onClick={() => {
                            setCompanion(char.id, preset)
                            setActiveCompanion(char.id, preset.id)
                            setSelectedCompanionId(preset.id)
                            setShowManifestModal(false)
                          }}
                          className={`w-full py-2 font-label text-xs uppercase tracking-wider font-bold rounded-lg border transition-colors flex items-center justify-center gap-1.5 ${
                            isCurrent
                              ? 'border-white/10 text-tertiary bg-white/5 cursor-default'
                              : 'border-primary/40 bg-primary/20 hover:bg-primary text-primary hover:text-on-primary cursor-pointer shadow-[0_0_15px_rgba(0,240,255,0.15)] active:scale-95'
                          }`}
                        >
                          <span aria-hidden="true" className="material-symbols-outlined text-sm">
                            {isCurrent ? 'check' : companions.length > 0 ? 'swap_horiz' : 'add'}
                          </span>
                          {isCurrent ? (isIt ? 'Attualmente Legato' : 'Currently Bonded') : companions.length > 0 ? t('companion.bondAndReplace') : t('companion.manifest')}
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>,
            document.body
          )
        ) : null)}

      {/* Dismiss Confirmation Modal */}
      {showDismissModal &&
        (typeof document !== 'undefined' ? (
          createPortal(
            <div
              className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
              onClick={(e) => {
                if (e.target === e.currentTarget) setShowDismissModal(false)
              }}
            >
              <div
                ref={dismissModalRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="companion-dismiss-modal-title"
                className="bg-surface-container border border-error/40 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-[0_0_50px_rgba(255,80,80,0.2)]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-3 text-error">
                  <span aria-hidden="true" className="material-symbols-outlined text-2xl">warning</span>
                  <h3
                    id="companion-dismiss-modal-title"
                    className="font-headline text-lg font-bold text-white uppercase tracking-tight"
                  >
                    {t('companion.dismissCompanion')}
                  </h3>
                </div>
                <p className="font-body text-xs text-tertiary leading-relaxed">
                  {t('companion.dismissDesc', { name: activeCompanion.name, master: char.name })}
                </p>
                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowDismissModal(false)}
                    className="px-4 py-2 rounded-xl border border-white/10 text-tertiary hover:text-white font-label text-xs uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      removeCompanion(char.id, activeCompanion.id)
                      setSelectedCompanionId(null)
                      setShowDismissModal(false)
                    }}
                    className="px-4 py-2 rounded-xl bg-error/20 hover:bg-error text-error hover:text-white border border-error/40 font-label text-xs uppercase tracking-wider font-bold transition cursor-pointer shadow-[0_0_15px_rgba(255,80,80,0.2)]"
                  >
                    {t('companion.confirmDismiss')}
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )
        ) : null)}
    </div>
  )
}
