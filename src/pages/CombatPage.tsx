import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useCharacterStore } from '../store/useCharacterStore'
import { useSessionStore } from '../store/useSessionStore'
import { useDiceStore } from '../store/useDiceStore'
import {
  calcEffectiveAbilities,
  calcEffectiveWeaponStats,
  calcCombatManeuvers,
  getActiveActionRestrictions,
} from '../lib/stat-calc'
import { parseDiceFormula } from '../lib/dice-engine'
import { getSpellAvailability } from '../lib/spell-availability'
import { formatDamage } from '../lib/combat-calc'
import { SummonSection } from '../components/combat/SummonSection'
import { SummonedCreaturePanel } from '../components/combat/SummonedCreaturePanel'
import { WeaponCard } from '../components/combat/WeaponCard'
import { ActionAlertBanner } from '../components/combat/ActionAlertBanner'
import { BuffManagerModal } from '../components/combat/BuffManagerModal'
import { CombatManeuversPanel } from '../components/combat/CombatManeuversPanel'
import { FullAttackModal } from '../components/combat/FullAttackModal'
import { CombatSpellsSection } from '../components/combat/CombatSpellsSection'
import { ClassMechanicsPanel } from '../components/combat/ClassMechanicsPanel'
import { GuidedTurnModal } from '../components/combat/guided-turn/GuidedTurnModal'
import { WILD_SHAPE_PRESETS, type WildShapeFormId } from '../data/wild-shape-presets'
import { DiceRollLog } from '../components/dice/DiceRollLog'
import {
  getWildShapeView,
  getActiveWildShapePreset,
  buildWildShapeWeapons,
  calcHalflingDaggerCritConfirm,
  calcSpellstrikeAttackBonus,
  calcFuriousFocusBonus,
  hasFeatNamed,
  isTwoHandedWeapon,
  SPELLSTRIKE_SPELLS,
  buildHeldSpellstrike,
} from '../lib/class-combat'
import {
  calcBloodrageHpShift,
  checkBloodrageExitSafety,
  calcStunningFistDc,
} from '../lib/class-mechanics'
import { ContextualCombatFeatures, DefensiveBadges } from '../components/combat/ContextualCombatFeatures'
import { DailyResourcePips } from '../components/combat/BuffResourceToggle'
import { SpellUsePips } from '../components/spells/SpellUsePips'
import { buffModifierTokens, modifierColor } from '../lib/buff-summary'
import type { Weapon, BuffToggle } from '../types/combat'
import type { DiceType } from '../types/dice'
import { useTranslation, getConditionInfo } from '../i18n'
import { STAGGER_CONTAINER, STAGGER_ITEM } from '../lib/motion-presets'

export function CombatPage({ embedded = false }: { embedded?: boolean } = {}) {
  const char = useCharacterStore((s) => s.activeCharacter())
  const session = useSessionStore((s) => (char ? s.getSession(char.id) : null))
  const {
    toggleBuff,
    addCustomBuff,
    initSession,
    setAmmo,
    setSummon,
    adjustSummonHp,
    clearSummon,
    setActiveCompanion,
    adjustCompanionHp,
    spendSpellSlot,
    recoverSpellSlot,
    setSpellSlotSpent,
    spendPreparedSpell,
    recoverPreparedSpell,
    setPreparedSpellSpent,
    spendResource,
    recoverResource,
    setWildShape,
    setHeldSpellstrike,
    consumeSpellstrikeCharge,
    setSpellCombat,
    activateArcaneWeapon,
    enterBloodrage,
    exitBloodrage,
    activateKiExtraAttack,
    activateKiDefense,
    activateKiSpeed,
    useWholenessOfBody: triggerWholenessOfBody,
    declareStunningFist,
    toggleCondition,
    consumeFuriousFocus,
    markRoundActionUsed,
  } = useSessionStore()
  const openRoll = useDiceStore((s) => s.openRoll)
  const { locale, t } = useTranslation()
  const isIt = locale === 'it'

  const [showBuffModal, setShowBuffModal] = useState(false)
  const [showGuidedTurn, setShowGuidedTurn] = useState(false)
  const [fullAttackWeapon, setFullAttackWeapon] = useState<Weapon | null>(null)
  const [selectedWildShapePreset, setSelectedWildShapePreset] = useState<WildShapeFormId>('wolf')

  if (!char) {
    return (
      <div className="flex h-64 items-center justify-center font-label text-sm uppercase tracking-widest text-tertiary">
        {t('common.noCharacterSelected')}
      </div>
    )
  }
  if (!session) {
    initSession(char.id, char.maxHp)
    return null
  }

  const isDruid = char.id === 'noorie' || /druid/i.test(char.class)
  const isMagus = char.id === 'shotrix-blackburn' || /magus/i.test(char.class)
  const isWitch = char.id === 'mazikeen-noctis' || /witch/i.test(char.class)
  const isMonk = char.id === 'agelmund' || /monk/i.test(char.class)

  const virtualMechanicsBuffs: BuffToggle[] = []
  const magusSacrifice = session.classMechanics?.magus?.defensiveCastingSacrifice ?? 0
  if (session.classMechanics?.magus?.spellCombatActive && magusSacrifice > 0) {
    virtualMechanicsBuffs.push({
      id: 'magus-def-sacrifice',
      name: 'Defensive Casting Sacrifice',
      active: true,
      attackMod: -magusSacrifice,
      damageMod: 0,
      acMod: 0,
      meleeOnly: true,
    })
  }
  const metalBonus = calcSpellstrikeAttackBonus(session.classMechanics?.magus?.heldSpellstrike)
  if (metalBonus > 0) {
    virtualMechanicsBuffs.push({
      id: 'magus-metal-bonus',
      name: 'Shocking Grasp (vs Metal)',
      active: true,
      attackMod: metalBonus,
      damageMod: 0,
      acMod: 0,
      meleeOnly: true,
    })
  }

  // Magus native Spell Combat & Arcane Pool fallback if not in sheet buffs
  if (isMagus) {
    if (!char.buffs.some((b) => b.id === 'spell-combat')) {
      virtualMechanicsBuffs.push({
        id: 'spell-combat',
        name: 'Spell Combat (-2 TxC)',
        active: Boolean(session.classMechanics?.magus?.spellCombatActive),
        attackMod: -2,
        damageMod: 0,
        acMod: 0,
        color: 'secondary',
      })
    }
  }

  // Monk native Ki toggles
  if (isMonk) {
    const monkMech = session.classMechanics?.monk
    const kiExtraActive = Boolean(monkMech?.kiExtraAttackActive ?? monkMech?.kiExtraAttack)
    const kiDefRounds = monkMech?.kiDefenseRounds ?? monkMech?.kiDefenseRoundsLeft ?? 0
    const kiSpdRounds = monkMech?.kiSpeedRounds ?? monkMech?.kiSpeedRoundsLeft ?? 0
    const monkFlurryWeapon = char.weapons?.find(
      (w) => /unarmed|colpo senz'armi/i.test(w.name) || w.tags?.includes('Flurry of Blows')
    )
    const monkFlurryBonus = monkFlurryWeapon?.attackBonus?.[0] ?? 10
    const monkFlurryLabel = `+${monkFlurryBonus}/+${monkFlurryBonus}/+${monkFlurryBonus}`

    virtualMechanicsBuffs.push({
      id: 'ki-extra-flurry',
      name: `Ki Extra Flurry (${monkFlurryLabel})`,
      active: kiExtraActive,
      attackMod: 0,
      damageMod: 0,
      acMod: 0,
      duration: '1 round',
      color: 'secondary',
    })
    virtualMechanicsBuffs.push({
      id: 'ki-defense',
      name: 'Ki Defense (+4 CA Dodge)',
      active: kiDefRounds > 0,
      attackMod: 0,
      damageMod: 0,
      acMod: 4,
      acType: 'dodge',
      duration: '1 round',
      color: 'primary',
    })
    virtualMechanicsBuffs.push({
      id: 'ki-speed',
      name: 'Ki Speed (+6m / +20 ft)',
      active: kiSpdRounds > 0,
      attackMod: 0,
      damageMod: 0,
      acMod: 0,
      duration: '1 round',
      color: 'primary',
    })
  }

  const activeBuffIds = [
    ...session.activeBuffIds,
    ...virtualMechanicsBuffs.filter((b) => b.active).map((b) => b.id),
  ]
  const customBuffs = session.customBuffs ?? []
  const combinedBuffs = [...char.buffs, ...customBuffs, ...virtualMechanicsBuffs]
  const buffSeen = new Set<string>()
  const allBuffs: BuffToggle[] = []
  for (const b of combinedBuffs) {
    if (!buffSeen.has(b.id)) {
      buffSeen.add(b.id)
      allBuffs.push(b)
    }
  }

  const wildShapeView = getWildShapeView(char, session.classMechanics)

  const effectiveAbilities = calcEffectiveAbilities(
    wildShapeView.abilities,
    session.conditions,
    allBuffs.filter((b) => activeBuffIds.includes(b.id))
  )

  // Bloodrager mechanics
  const bloodragerState = session.classMechanics?.bloodrager
  const isBloodraging = Boolean(
    bloodragerState?.isRaging ?? bloodragerState?.isBloodraging
  )
  const fatigueCountdown = bloodragerState?.fatigueCountdown ?? bloodragerState?.fatigueRoundsLeft ?? 0
  const isFatigued = session.conditions.includes('fatigued') || fatigueCountdown > 0
  const bloodrageHpShift = calcBloodrageHpShift(char.level ?? 4)
  const exitSafety = isBloodraging
    ? checkBloodrageExitSafety(session.currentHp, char.level ?? 4, 4, char.abilities.con ?? 16)
    : null

  // Magus mechanics
  const magusState = session.classMechanics?.magus
  const heldSpellstrike = magusState?.heldSpellstrike
  const isSpellCombatActive = Boolean(magusState?.spellCombatActive)
  const arcanePoolActive = Boolean(
    magusState?.arcanePoolWeapon?.active ||
    (magusState?.arcaneWeaponActive && (magusState?.arcaneWeaponRoundsLeft ?? 0) > 0) ||
    session.activeBuffIds.includes('arcane-pool-weapon')
  )
  const arcanePoolMax = char.dailyResources?.find((r) => r.id === 'arcane-pool')?.total ?? 5

  // Monk mechanics
  const monkState = session.classMechanics?.monk
  const stunningFistDc = calcStunningFistDc(char.level ?? 4, effectiveAbilities.mods.wis)
  const kiExtraAttackActive = Boolean(monkState?.kiExtraAttackActive ?? monkState?.kiExtraAttack)
  const kiDefenseRounds = monkState?.kiDefenseRounds ?? monkState?.kiDefenseRoundsLeft ?? 0
  const kiSpeedRounds = monkState?.kiSpeedRounds ?? monkState?.kiSpeedRoundsLeft ?? 0
  const stunningFistDeclared = monkState?.stunningFistDeclared ?? (monkState?.stunningFistActive ? (monkState?.stunningFistCondition ?? 'stunned') : null)
  const kiPoolMax = char.dailyResources?.find((r) => r.id === 'ki-pool')?.total ?? 6

  // Druid mechanics
  const wildShapeMax = char.dailyResources?.find((r) => r.id === 'wild-shape')?.total ?? 1

  // Native Buff Toggle Handler
  const handleToggleBuff = (buffId: string) => {
    if (buffId === 'bloodrage') {
      if (isBloodraging) {
        exitBloodrage(char.id, char)
      } else {
        enterBloodrage(char.id, char)
      }
      return
    }
    if (buffId === 'arcane-pool-weapon' || buffId === 'arcane-weapon') {
      const nextActive = !arcanePoolActive
      if (nextActive) {
        const arcaneEnhancement = 1 + Math.floor(Math.max(0, (char.level ?? 1) - 1) / 4)
        activateArcaneWeapon(char.id, arcaneEnhancement)
        spendResource(char.id, 'arcane-pool', arcanePoolMax)
      } else {
        activateArcaneWeapon(char.id, 0)
      }
      toggleBuff(char.id, buffId)
      return
    }
    if (buffId === 'spell-combat') {
      const nextActive = !isSpellCombatActive
      setSpellCombat(char.id, nextActive, magusSacrifice)
      toggleBuff(char.id, buffId)
      return
    }
    if (buffId === 'ki-defense') {
      const nextActive = kiDefenseRounds <= 0
      if (nextActive) {
        activateKiDefense(char.id, true)
        spendResource(char.id, 'ki-pool', kiPoolMax)
      } else {
        activateKiDefense(char.id, false)
      }
      return
    }
    if (buffId === 'ki-extra-flurry') {
      const nextActive = !kiExtraAttackActive
      if (nextActive) {
        const kiRemaining = kiPoolMax - (session.spentResources['ki-pool'] ?? 0)
        if (kiRemaining > 0) {
          activateKiExtraAttack(char.id, true)
          spendResource(char.id, 'ki-pool', kiPoolMax)
        }
      } else {
        activateKiExtraAttack(char.id, false)
        recoverResource(char.id, 'ki-pool')
      }
      return
    }
    if (buffId === 'ki-speed') {
      const nextActive = kiSpeedRounds <= 0
      if (nextActive) {
        activateKiSpeed(char.id, true)
        spendResource(char.id, 'ki-pool', kiPoolMax)
      } else {
        activateKiSpeed(char.id, false)
      }
      return
    }
    toggleBuff(char.id, buffId)
  }

  const restrictions = getActiveActionRestrictions(session.conditions)
  const spellAvailability = getSpellAvailability({ ...char, abilities: effectiveAbilities.scores }, session)

  const activeBuffsList = allBuffs.filter((b) => activeBuffIds.includes(b.id))

  const maneuversCalc = calcCombatManeuvers(
    char,
    effectiveAbilities,
    session.conditions,
    activeBuffsList
  )

  const twfActive = allBuffs.some((b) => b.isTwf && activeBuffIds.includes(b.id))
  const hasteActive = allBuffs.some(
    (b) => (b.id === 'haste' || b.id === 'preset-haste' || /haste/i.test(b.name)) && activeBuffIds.includes(b.id)
  )
  const hasTwfFeat = char.feats.some((f) => /two.weapon fighting/i.test(f.name))
  const offhandPenalty = hasTwfFeat ? 0 : -4

  const summonableSpells = char.spells.filter((s) => s.summonOptions && s.summonOptions.length > 0)
  const activeSummon = session.activeSummon
  const activeSummonOption = activeSummon
    ? summonableSpells.flatMap((s) => s.summonOptions ?? []).find((o) => o.id === activeSummon.optionId) ?? null
    : null

  const hasFuriousFocus = hasFeatNamed(char.feats, /furious focus/i)
  const isPowerAttackActive = activeBuffIds.includes('power-attack')
  const isFirstAttackOfTurn = true

  // Resolve effective active weapons (Wild Shape natural attacks replace humanoid weapons;
  // Knam's Ring of Rat Fangs Bite is only unlocked while bloodraging)
  const activeWildShapePreset = getActiveWildShapePreset(session.classMechanics)
  const isWildShapeActive = Boolean(activeWildShapePreset)
  const displayedWeapons: Weapon[] = isWildShapeActive && activeWildShapePreset
    ? buildWildShapeWeapons(activeWildShapePreset, char.baseAttackBonus[0] ?? 3, effectiveAbilities.mods.str)
    : char.weapons.filter((w) => isBloodraging || !/ring of rat fangs/i.test(w.name))

  const hasNaturalSpell = Boolean(
    char.feats?.some((f) => /natural spell/i.test(f.name)) ||
    char.classAbilities?.some((a) => /natural spell/i.test(a.name))
  )
  const showWildShapeSpellWarning = isWildShapeActive && !hasNaturalSpell

  const biteWeapon = char.weapons.find((w) => /bite|morso/i.test(w.name))
  const secondaryBiteAttack =
    isBloodraging && biteWeapon && fullAttackWeapon && fullAttackWeapon.id !== biteWeapon.id
      ? {
          name: `${biteWeapon.name} (Secondary)`,
          bonus: (char.baseAttackBonus[0] ?? 4) - 5 + effectiveAbilities.mods.str,
          damageDice: biteWeapon.damageDice || '1d4',
          damageBonus: Math.floor(effectiveAbilities.mods.str * 0.5),
          critRange: biteWeapon.critRange ?? 20,
          critMultiplier: biteWeapon.critMultiplier ?? 2,
        }
      : undefined

  const daggerCritConfirmBonus = fullAttackWeapon
    ? calcHalflingDaggerCritConfirm(char.race, [fullAttackWeapon.name, ...(fullAttackWeapon.tags ?? [])])
    : 0

  const fullAttackBaseEffective = fullAttackWeapon
    ? calcEffectiveWeaponStats(
        fullAttackWeapon,
        wildShapeView.abilities,
        effectiveAbilities,
        session.conditions,
        allBuffs,
        activeBuffIds
      )
    : null
  const fullAttackFuriousBonus = fullAttackWeapon
    ? calcFuriousFocusBonus(
        hasFuriousFocus,
        isPowerAttackActive,
        isTwoHandedWeapon(fullAttackWeapon),
        isFirstAttackOfTurn
      )
    : 0
  const fullAttackEffective =
    fullAttackBaseEffective && fullAttackFuriousBonus > 0
      ? {
          ...fullAttackBaseEffective,
          attackBonus: [
            (fullAttackBaseEffective.attackBonus[0] ?? 0) + fullAttackFuriousBonus,
            ...fullAttackBaseEffective.attackBonus.slice(1),
          ],
          attackBreakdown: [
            ...fullAttackBaseEffective.attackBreakdown,
            { label: 'Furious Focus (1st Atk)', value: fullAttackFuriousBonus },
          ],
        }
      : fullAttackBaseEffective

  // Companion overview — resolved dynamically through activeCompanionId
  const companions = char.companions ?? []
  const activeCompanionId = session.activeCompanionId ?? companions[0]?.id
  const companion = companions.find((c) => c.id === activeCompanionId) ?? companions[0]
  const companionHp = companion ? session.companionHp?.[companion.id] ?? companion.maxHp : 0
  const companionHpPct = companion ? Math.max(0, Math.min(100, (companionHp / companion.maxHp) * 100)) : 0
  const companionConditions = companion ? session.companionConditions?.[companion.id] ?? [] : []
  const conditionAttackMod =
    (companionConditions.includes('shaken') || companionConditions.includes('frightened') ? -2 : 0) +
    (companionConditions.includes('sickened') ? -2 : 0) +
    (companionConditions.includes('prone') ? -4 : 0)
  const conditionDamageMod = companionConditions.includes('sickened') ? -2 : 0

  return (
    <div className={embedded ? 'space-y-4' : 'space-y-4 px-4 py-4 md:px-8 md:py-6'}>
      {/* Restrictions only appear when a condition actually limits actions. */}
      <ActionAlertBanner restrictions={restrictions} />

      {/* Guided Turn Playbook trigger */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-gradient-to-r from-primary/10 via-surface-container/80 to-secondary/10 px-4 py-2.5 backdrop-blur-sm shadow-[0_0_20px_rgba(0,240,255,0.08)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary/15 text-primary">
            <span className="material-symbols-outlined text-xl">playlist_play</span>
          </div>
          <div className="min-w-0">
            <p className="font-headline text-sm font-bold text-white truncate">
              {t('guidedTurn.button')} · {t('combat.round')} {session.currentRound ?? 1}
            </p>
            <p className="font-label text-[11px] text-tertiary truncate">
              {t('guidedTurn.buttonDesc')}
            </p>
          </div>
        </div>
        <button
          type="button"
          data-testid="open-guided-turn-btn"
          onClick={() => setShowGuidedTurn(true)}
          className="flex flex-shrink-0 items-center gap-1.5 rounded-xl border border-primary/50 bg-primary/20 hover:bg-primary/30 px-3.5 py-2 font-label text-xs font-black uppercase tracking-wider text-primary shadow-[0_0_14px_rgba(0,240,255,0.2)] transition-all active:scale-95 cursor-pointer"
        >
          <span className="material-symbols-outlined text-base">play_arrow</span>
          <span>{t('guidedTurn.button')}</span>
        </button>
      </div>

      <motion.div
        variants={STAGGER_CONTAINER}
        initial="initial"
        animate="animate"
        className="grid grid-cols-1 gap-4 xl:grid-cols-12 xl:items-start"
      >
        {/* Primary column — what you do on your turn. */}
        <div className="space-y-4 xl:col-span-7">
          {/* For Witch, Hex Weave Tracker & Cackle is her core combat engine mounted directly here */}
          {isWitch && (
            <motion.div variants={STAGGER_ITEM}>
              <ClassMechanicsPanel char={char} effectiveAbilities={effectiveAbilities} />
            </motion.div>
          )}


          <motion.section variants={STAGGER_ITEM} aria-labelledby="attacks-heading">
            <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h2 id="attacks-heading" className="font-headline text-lg sm:text-xl font-bold uppercase tracking-wider text-white">
                {t('companion.attacks')}
              </h2>
              <span className="font-label text-[10px] uppercase tracking-wider text-tertiary">
                {displayedWeapons.length} {isWildShapeActive ? (isIt ? 'naturali' : 'natural') : (isIt ? 'equipaggiate' : 'equipped')}
              </span>
            </div>

            <div className="space-y-2.5">
              {displayedWeapons.map((weapon) => {
                const baseEffective = calcEffectiveWeaponStats(
                  weapon,
                  wildShapeView.abilities,
                  effectiveAbilities,
                  session.conditions,
                  allBuffs,
                  activeBuffIds
                )
                const furiousFocusBonus = calcFuriousFocusBonus(
                  hasFuriousFocus,
                  isPowerAttackActive,
                  isTwoHandedWeapon(weapon),
                  isFirstAttackOfTurn
                )
                const effective =
                  furiousFocusBonus > 0
                    ? {
                        ...baseEffective,
                        attackBonus: [
                          (baseEffective.attackBonus[0] ?? 0) + furiousFocusBonus,
                          ...baseEffective.attackBonus.slice(1),
                        ],
                        attackBreakdown: [
                          ...baseEffective.attackBreakdown,
                          { label: 'Furious Focus (1st Atk)', value: furiousFocusBonus },
                        ],
                      }
                    : baseEffective
                const ammo =
                  weapon.type === 'ranged'
                    ? (session.ammo[weapon.id] ?? weapon.currentAmmo ?? weapon.maxAmmo ?? 0)
                    : undefined
                return (
                  <WeaponCard
                    key={weapon.id}
                    weapon={weapon}
                    effective={effective}
                    ammo={ammo}
                    maxAmmo={weapon.maxAmmo}
                    twfActive={twfActive}
                    offhandPenalty={offhandPenalty}
                    hasteActive={hasteActive}
                    sneakAttackDice={effective.extraDamageDice}
                    extraDiceLabel={effective.extraDiceLabel ?? (isIt ? 'Danni Extra' : 'Extra Dmg')}
                    spellstrikeRider={
                      isMagus && heldSpellstrike && weapon.type === 'melee'
                        ? {
                            spellName: heldSpellstrike.spellName,
                            chargesRemaining: heldSpellstrike.chargesRemaining,
                            chargesMax: heldSpellstrike.chargesMax,
                            damageDice: heldSpellstrike.damageDice,
                            damageType: heldSpellstrike.damageType,
                            hasMetalBonusToggle: heldSpellstrike.hasMetalBonusToggle,
                            metalBonusActive: heldSpellstrike.metalBonusActive,
                            onToggleMetalBonus: (active) =>
                              setHeldSpellstrike(char.id, {
                                ...heldSpellstrike,
                                metalBonusActive: active,
                              }),
                            onDischarge: () => {
                              const { count, sides } = parseDiceFormula(heldSpellstrike.damageDice)
                              openRoll({
                                diceType: sides as DiceType,
                                count,
                                modifier: 0,
                                label: `${heldSpellstrike.spellName} Spellstrike Damage`,
                              })
                              consumeSpellstrikeCharge(char.id)
                            },
                            onClear: () => setHeldSpellstrike(char.id, null),
                          }
                        : undefined
                    }
                    quickSpellstrikeArm={
                      isMagus && !heldSpellstrike && weapon.type === 'melee'
                        ? {
                            availableSpells: Object.keys(SPELLSTRIKE_SPELLS).map((spId) => {
                              const def = SPELLSTRIKE_SPELLS[spId]
                              const prepTotal = session.preparedSpells?.[spId] ?? 0
                              const prepSpent = session.spentPreparedSpells?.[spId] ?? 0
                              return {
                                id: spId,
                                name: def.name,
                                preparedTotal: prepTotal > 0 ? prepTotal : undefined,
                                preparedRemaining: prepTotal > 0 ? Math.max(0, prepTotal - prepSpent) : undefined,
                              }
                            }),
                            onArm: (spId) => {
                              setHeldSpellstrike(char.id, buildHeldSpellstrike(spId, char.level ?? 4))
                              const prepTotal = session.preparedSpells?.[spId] ?? 0
                              const prepSpent = session.spentPreparedSpells?.[spId] ?? 0
                              if (prepTotal > 0 && prepTotal - prepSpent > 0) {
                                spendPreparedSpell(char.id, spId, prepTotal)
                              }
                            },
                          }
                        : undefined
                    }
                    stunningFistRider={
                      isMonk && /unarmed|colpo senz'armi/i.test(weapon.name)
                        ? {
                            dc: stunningFistDc,
                            declared: stunningFistDeclared,
                            onToggle: (cond) => {
                              declareStunningFist(char.id, cond)
                              if (cond) {
                                spendResource(char.id, 'stunning-fist', 5)
                              }
                            },
                          }
                        : undefined
                    }
                    jabbingStyleRider={
                      isMonk && /unarmed|colpo senz'armi/i.test(weapon.name)
                        ? {
                            onRoll: () => {
                              openRoll({
                                diceType: 6,
                                count: 1,
                                modifier: 0,
                                label: 'Jabbing Style Bonus Damage',
                              })
                            },
                          }
                        : undefined
                    }
                    kiFlurryRider={
                      isMonk && (/unarmed|colpo senz'armi/i.test(weapon.name) || weapon.tags?.includes('Flurry of Blows'))
                        ? {
                            active: kiExtraAttackActive,
                            bonus: effective.attackBonus[0] ?? 0,
                            kiRemaining: Math.max(0, kiPoolMax - (session.spentResources['ki-pool'] ?? 0)),
                            kiMax: kiPoolMax,
                            onToggle: () => handleToggleBuff('ki-extra-flurry'),
                            onRollKiAttack: () => {
                              const bonus = effective.attackBonus[0] ?? 0
                              const { count: dmgCount, sides: dmgSides, bonus: dmgBonus } = parseDiceFormula(weapon.damageDice)
                              const followUpRoll = {
                                diceType: dmgSides as DiceType,
                                count: dmgCount,
                                modifier: effective.damageBonus + dmgBonus,
                                label: `${weapon.name} Damage (Ki Flurry)`,
                                breakdown: effective.damageBreakdown,
                              }
                              markRoundActionUsed(char.id, 'fullRound')
                              openRoll({
                                diceType: 20,
                                count: 1,
                                modifier: bonus,
                                label: `${weapon.name} Ki Flurry Attack`,
                                critRange: weapon.critRange,
                                critMultiplier: weapon.critMultiplier,
                                breakdown: effective.attackBreakdown,
                                followUpRoll,
                                followUpLabel: formatDamage(weapon.damageDice, effective.damageBonus),
                              })
                            },
                          }
                        : undefined
                    }
                    onAttackRoll={(attackIndex = 0) => {
                      const bonus = effective.attackBonus[attackIndex] ?? effective.attackBonus[0]
                      const label =
                        effective.attackBonus.length > 1
                          ? `${weapon.name} ${attackIndex + 1}° ${t('combat.attack')}`
                          : `${weapon.name} ${t('combat.attack')}`

                      const critConfirmBonus = calcHalflingDaggerCritConfirm(char.race, [
                        weapon.name,
                        ...(weapon.tags ?? []),
                      ])

                      const { count: dmgCount, sides: dmgSides, bonus: dmgBonus } = parseDiceFormula(weapon.damageDice)
                      const followUpRoll = {
                        diceType: dmgSides as DiceType,
                        count: dmgCount,
                        modifier: effective.damageBonus + dmgBonus,
                        label: `${weapon.name} ${t('combat.damage')}`,
                        breakdown: effective.damageBreakdown,
                      }

                      if (weapon.type === 'ranged' && ammo !== undefined && ammo > 0) {
                        setAmmo(char.id, weapon.id, ammo - 1)
                      }
                      if (attackIndex === 0 && furiousFocusBonus > 0) {
                        consumeFuriousFocus(char.id)
                      }
                      markRoundActionUsed(char.id, 'standard')

                      openRoll({
                        diceType: 20,
                        count: 1,
                        modifier: bonus,
                        label,
                        critRange: weapon.critRange,
                        critMultiplier: weapon.critMultiplier,
                        critConfirmationBonus: critConfirmBonus || undefined,
                        breakdown: effective.attackBreakdown,
                        followUpRoll,
                        followUpLabel: formatDamage(weapon.damageDice, effective.damageBonus),
                      })
                    }}
                    onOffhandRoll={() => {
                      const { count: dmgCount, sides: dmgSides, bonus: dmgBonus } = parseDiceFormula(weapon.damageDice)
                      const strMod = effectiveAbilities.mods.str
                      const offhandDmgPenalty = strMod > 0 ? Math.ceil(strMod * 0.5) : 0
                      const offhandDmgBonus = effective.damageBonus - offhandDmgPenalty
                      const followUpRoll = {
                        diceType: dmgSides as DiceType,
                        count: dmgCount,
                        modifier: offhandDmgBonus + dmgBonus,
                        label: `${weapon.name} ${t('combat.damage')} (${t('combat.offHand')})`,
                        breakdown: [
                          ...effective.damageBreakdown,
                          ...(offhandDmgPenalty > 0
                            ? [{ label: isIt ? 'For Secondaria (0.5x)' : 'Off-hand Str (0.5x)', value: -offhandDmgPenalty }]
                            : []),
                        ],
                      }

                      markRoundActionUsed(char.id, 'fullRound')
                      openRoll({
                        diceType: 20,
                        count: 1,
                        modifier: effective.attackBonus[0] + offhandPenalty,
                        label: `${weapon.name} ${t('combat.offHand')}`,
                        critRange: weapon.critRange,
                        critMultiplier: weapon.critMultiplier,
                        breakdown: [
                          ...effective.attackBreakdown,
                          { label: isIt ? 'Penalità Secondaria' : 'Off-hand Penalty', value: offhandPenalty },
                        ],
                        followUpRoll,
                        followUpLabel: formatDamage(weapon.damageDice, offhandDmgBonus),
                      })
                    }}
                    onFullAttackRoll={() => {
                      if (furiousFocusBonus > 0) {
                        consumeFuriousFocus(char.id)
                      }
                      markRoundActionUsed(char.id, 'fullRound')
                      setFullAttackWeapon(weapon)
                    }}
                    onDamageRoll={() => {
                      const { count, sides, bonus } = parseDiceFormula(weapon.damageDice)
                      openRoll({
                        diceType: sides,
                        count,
                        modifier: effective.damageBonus + bonus,
                        label: `${weapon.name} ${t('combat.damage')}`,
                        breakdown: effective.damageBreakdown,
                      })
                    }}
                    onSneakAttackRoll={
                      effective.extraDamageDice
                        ? () => {
                            const { count, sides } = parseDiceFormula(effective.extraDamageDice!)
                            openRoll({
                              diceType: sides,
                              count,
                              modifier: 0,
                              label: `${effective.extraDiceLabel ?? (isIt ? 'Danni Extra' : 'Extra Dmg')} Roll`,
                            })
                          }
                        : undefined
                    }
                    onAmmoChange={
                      weapon.type === 'ranged' ? (v) => setAmmo(char.id, weapon.id, v) : undefined
                    }
                  />
                )
              })}
            </div>
          </motion.section>

          {/* Wild Shape verbal/somatic spell warning banner */}
          {showWildShapeSpellWarning && (
            <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/40 bg-amber-950/40 p-3 text-amber-300 font-label text-xs shadow-[0_0_15px_rgba(245,158,11,0.15)]">
              <span className="material-symbols-outlined text-amber-400 text-lg flex-shrink-0">warning</span>
              <span>
                <strong>Wild Shape Attiva:</strong> Non puoi lanciare incantesimi con componenti Verbali o Somatiche senza il talento <em>Natural Spell</em>!
              </span>
            </div>
          )}

          {/* Spellbook stays folded: the page is about resolving the turn. */}
          {char.spells && char.spells.length > 0 && (
            <motion.div variants={STAGGER_ITEM}>
              <CombatSpellsSection
                spells={char.spells}
                spellSlots={char.spellSlots}
                preparedSpellIds={session.preparedSpellIds}
                preparedSpells={session.preparedSpells}
                spentPreparedSpells={session.spentPreparedSpells}
                spentSpellSlots={session.spentSpellSlots}
                spentResources={session.spentResources}
                dailyResources={char.dailyResources}
                charClass={char.class}
                charLevel={char.level}
                abilities={effectiveAbilities.scores}
                baseAttackBonus={char.baseAttackBonus}
                spellFailureChance={wildShapeView.armorClass.spellFailureChance}
                feats={char.feats}
                spellAvailability={spellAvailability}
                defaultExpanded={false}
                openRoll={openRoll}
                onSpendSlot={(lvl, max) => {
                  spendSpellSlot(char.id, lvl, max)
                  markRoundActionUsed(char.id, 'standard')
                }}
                onRecoverSlot={(lvl) => recoverSpellSlot(char.id, lvl)}
                onSpendPreparedSpell={(spellId, max) => {
                  spendPreparedSpell(char.id, spellId, max)
                  markRoundActionUsed(char.id, 'standard')
                }}
                onRecoverPreparedSpell={(spellId) => recoverPreparedSpell(char.id, spellId)}
                onSpendResource={(resourceId, max) => spendResource(char.id, resourceId, max)}
                allBuffs={allBuffs}
                activeBuffIds={activeBuffIds}
                onToggleBuff={(buffId) => handleToggleBuff(buffId)}
                onAddCustomBuff={(buff) => addCustomBuff(char.id, buff)}
              />
            </motion.div>
          )}

          <motion.div variants={STAGGER_ITEM}>
            <CombatManeuversPanel
              maneuversCalc={maneuversCalc}
              openRoll={(roll) => {
                markRoundActionUsed(char.id, 'standard')
                openRoll(roll)
              }}
            />
          </motion.div>

          {/* Summoned ally */}
          {activeSummonOption && activeSummon && (
            <motion.section variants={STAGGER_ITEM} aria-labelledby="summon-heading" className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-baseline gap-2">
                  <h2 id="summon-heading" className="font-headline text-lg sm:text-xl font-bold uppercase tracking-wider text-white">
                    {isIt ? 'Alleato Evocato' : 'Summoned ally'}
                  </h2>
                  <span className="font-label text-[10px] uppercase tracking-wider text-primary">
                    {t('common.active').toLowerCase()}
                  </span>
                </div>
              </div>
              <SummonedCreaturePanel
                option={activeSummonOption}
                currentHp={activeSummon.currentHp}
                onAdjustHp={(d) => adjustSummonHp(char.id, d)}
                onDismiss={() => clearSummon(char.id)}
                openRoll={openRoll}
              />
            </motion.section>
          )}

          {/* Companion — one compact row plus its attacks and quick selection. */}
          {companion && (
            <motion.section variants={STAGGER_ITEM} aria-labelledby="companion-heading">
              <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex items-baseline gap-2">
                    <h2 id="companion-heading" className="font-headline text-lg sm:text-xl font-bold uppercase tracking-wider text-white">
                      {t('nav.companion')}
                    </h2>
                    <span className="font-label text-[10px] text-tertiary">{companion.name}</span>
                  </div>

                  {companions.length > 1 && (
                    <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-surface-container-high/80 p-0.5">
                      {companions.map((comp) => {
                        const isSelected = comp.id === companion.id
                        return (
                          <button
                            key={comp.id}
                            type="button"
                            onClick={() => setActiveCompanion(char.id, comp.id)}
                            className={`rounded-md px-2 py-0.5 font-label text-[10px] font-bold uppercase transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-primary text-surface-lowest shadow-[0_0_10px_rgba(0,240,255,0.3)]'
                                : 'text-tertiary hover:bg-white/5 hover:text-white'
                            }`}
                          >
                            {comp.name}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                <Link
                  to="/companion"
                  className="flex items-center gap-1 font-label text-[10px] uppercase tracking-wider text-tertiary transition-colors hover:text-primary"
                >
                  {isIt ? 'Scheda' : 'Sheet'}
                  <span className="material-symbols-outlined text-xs">arrow_forward</span>
                </Link>
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-surface-container/70 p-3.5 backdrop-blur-sm">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-xl border border-primary/25 bg-surface-container-high">
                    {companion.portrait ? (
                      <img src={companion.portrait} alt={companion.name} className="h-full w-full object-cover" />
                    ) : (
                      <span className="material-symbols-outlined flex h-full w-full items-center justify-center text-primary">
                        pets
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate font-headline text-sm font-bold text-white">{companion.name}</p>
                    <p className="font-label text-[10px] uppercase tracking-wider text-tertiary">
                      {companion.type.replace('_', ' ')} · {companion.species} · {t('hud.ac')} {companion.armorClass.total}
                    </p>
                    {companionConditions.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {companionConditions.map((cond) => (
                          <span
                            key={cond}
                            className="rounded-full border border-error/40 bg-error/20 px-1.5 py-0.2 font-label text-[10px] font-bold uppercase tracking-wider text-error"
                          >
                            {getConditionInfo(cond, locale).name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => adjustCompanionHp(char.id, companion.id, -1, companion.maxHp)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/5 bg-surface-container-high text-sm font-bold text-primary transition-colors hover:bg-error/20 hover:text-white cursor-pointer"
                      title={`-1 ${t('hud.hp')}`}
                    >
                      -
                    </button>
                    <div className="min-w-[64px] text-center">
                      <span className="font-label text-sm font-bold tabular-nums text-primary">{companionHp}</span>
                      <span className="font-label text-[10px] text-tertiary"> / {companion.maxHp}</span>
                      <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-surface-container-lowest">
                        <div
                          className="h-full rounded-full bg-primary transition-all duration-200"
                          style={{ width: `${companionHpPct}%` }}
                        />
                      </div>
                    </div>
                    <button
                      onClick={() => adjustCompanionHp(char.id, companion.id, 1, companion.maxHp)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/5 bg-surface-container-high text-sm font-bold text-primary transition-colors hover:bg-primary/20 hover:text-white cursor-pointer"
                      title={`+1 ${t('hud.hp')}`}
                    >
                      +
                    </button>
                  </div>
                </div>

                {companion.attacks.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/5 pt-3">
                    {companion.attacks.map((atk) => {
                      const parsed = parseDiceFormula(atk.damageDice)
                      const isTouch = atk.damageDice.toLowerCase().includes('spell')
                      const baseDmgBonus = atk.damageBonus !== undefined && atk.damageBonus !== parsed.bonus
                        ? atk.damageBonus + parsed.bonus
                        : (atk.damageBonus ?? parsed.bonus)
                      const effectiveAtkBonus = atk.bonus + conditionAttackMod
                      const finalDmgBonus = baseDmgBonus + conditionDamageMod
                      const dmgLabel = isTouch
                        ? atk.damageDice
                        : formatDamage(`${parsed.count}d${parsed.sides}`, finalDmgBonus)

                      return (
                        <div
                          key={atk.name}
                          className="flex items-center gap-1 rounded-xl border border-white/[0.06] bg-surface-container-high/60 p-1 pl-2.5"
                        >
                          <span className="font-label text-[10px] font-bold text-on-surface">{atk.name}</span>
                          <button
                            onClick={() =>
                              openRoll({
                                diceType: 20,
                                count: 1,
                                modifier: effectiveAtkBonus,
                                label: `${companion.name} — ${atk.name} ${isIt ? 'Att' : 'Atk'}${conditionAttackMod !== 0 ? ` (${conditionAttackMod >= 0 ? '+' : ''}${conditionAttackMod})` : ''}`,
                                critRange: atk.critRange ?? 20,
                              })
                            }
                            className="min-h-[32px] rounded-lg bg-primary/10 px-2 font-label text-[11px] font-bold text-primary transition-colors hover:bg-primary/20 cursor-pointer"
                            title={`${t('common.roll')} ${atk.name}`}
                          >
                            {effectiveAtkBonus >= 0 ? `+${effectiveAtkBonus}` : effectiveAtkBonus}
                          </button>
                          <button
                            onClick={() => {
                              if (isTouch) {
                                openRoll({
                                  diceType: 20,
                                  count: 1,
                                  modifier: effectiveAtkBonus,
                                  label: `${companion.name} — ${isIt ? 'Attacco a Contatto' : 'Touch Attack'}`,
                                })
                              } else {
                                openRoll({
                                  diceType: parsed.sides,
                                  count: parsed.count,
                                  modifier: finalDmgBonus,
                                  label: `${companion.name} — ${atk.name} ${isIt ? 'Danni' : 'Dmg'}${conditionDamageMod !== 0 ? ` (${conditionDamageMod >= 0 ? '+' : ''}${conditionDamageMod})` : ''}`,
                                })
                              }
                            }}
                            className="min-h-[32px] rounded-lg bg-secondary/10 px-2 font-label text-[11px] font-bold text-secondary transition-colors hover:bg-secondary/20 cursor-pointer"
                            title={`${t('common.roll')} ${atk.name}`}
                          >
                            {dmgLabel}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </motion.section>
          )}
        </div>

        {/* Support column — state you need to read, not act on constantly. */}
        <aside className="space-y-4 xl:col-span-5">
          <motion.div variants={STAGGER_ITEM}>
            <DiceRollLog compact />
          </motion.div>

          <motion.section
            variants={STAGGER_ITEM}
            aria-labelledby="buffs-heading"
            className="rounded-2xl border border-white/10 bg-surface-container/70 p-4 backdrop-blur-sm"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <h2 id="buffs-heading" className="font-headline text-lg sm:text-xl font-bold uppercase tracking-wider text-white">
                  {isIt ? 'Buff ed Effetti' : 'Buffs & Effects'}
                </h2>
                <span className="font-label text-[10px] text-tertiary">
                  {activeBuffIds.length} {isIt ? 'attivi' : 'active'}
                </span>
              </div>
              <button
                onClick={() => setShowBuffModal(true)}
                className="flex min-h-[32px] items-center gap-1.5 rounded-lg border border-primary/25 px-2.5 font-label text-[10px] uppercase tracking-wider text-primary transition-colors hover:border-primary/60 hover:bg-primary/10 cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">tune</span>
                {isIt ? 'Gestisci' : 'Manage'}
              </button>
            </div>

            {/* Druid Wild Shape native activator & active form chip */}
            {isDruid && (
              <div className="mt-3">
                {isWildShapeActive && activeWildShapePreset ? (
                  <div className="rounded-xl border border-primary/40 bg-primary/10 p-2.5 shadow-[0_0_12px_rgba(0,240,255,0.15)]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="material-symbols-outlined text-primary text-base">nature</span>
                        <span className="font-label text-xs font-bold text-white truncate">
                          Wild Shape: {activeWildShapePreset.name} ({activeWildShapePreset.size})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setWildShape(char.id, null)}
                        className="rounded border border-white/20 bg-surface-container px-2 py-0.5 font-label text-[10px] font-bold text-white hover:bg-white/10 transition-colors cursor-pointer flex-shrink-0"
                      >
                        Ritorna Umanoide
                      </button>
                    </div>
                    <p className="mt-1 font-label text-[10px] text-tertiary">
                      Vel {activeWildShapePreset.speed} ft · CA Nat +{activeWildShapePreset.naturalArmorBonus}
                      {activeWildShapePreset.strBonus ? ` · +${activeWildShapePreset.strBonus} FOR` : ''}
                      {activeWildShapePreset.dexBonus ? ` · +${activeWildShapePreset.dexBonus} DES` : ''}
                      {' · Sensi: '}{activeWildShapePreset.senses.join(', ')}
                    </p>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-surface-container/60 p-2">
                    <span className="material-symbols-outlined text-primary text-base flex-shrink-0">nature</span>
                    <select
                      aria-label="Preset Wild Shape"
                      value={selectedWildShapePreset}
                      onChange={(e) => setSelectedWildShapePreset(e.target.value as WildShapeFormId)}
                      className="flex-1 min-w-0 rounded border border-white/10 bg-surface-container-high px-2 py-1 font-label text-[11px] text-white focus:outline-none"
                    >
                      {Object.values(WILD_SHAPE_PRESETS).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.size} · +{p.strBonus ?? 0} FOR, +{p.naturalArmorBonus} CA)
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
                      className="rounded border border-primary/40 bg-primary/20 px-2.5 py-1 font-label text-[10px] font-bold uppercase text-primary hover:bg-primary/30 transition-colors cursor-pointer flex-shrink-0"
                    >
                      Attiva
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="mt-3 space-y-1.5">
              {allBuffs.map((buff) => {
                const isActive = activeBuffIds.includes(buff.id)
                const hex =
                  { primary: '#00f0ff', secondary: '#d946ef', error: '#ff4b60' }[buff.color ?? 'primary'] ??
                  '#00f0ff'
                const tokens = buffModifierTokens(buff)

                return (
                  <div key={buff.id} className="space-y-1">
                    <button
                      type="button"
                      onClick={() => handleToggleBuff(buff.id)}
                      aria-pressed={isActive}
                      title={isActive ? `${isIt ? 'Disattiva' : 'Disable'} ${buff.name}` : `${isIt ? 'Attiva' : 'Enable'} ${buff.name}`}
                      className="flex w-full items-center gap-2.5 rounded-xl border bg-surface-container/80 px-2.5 py-2 text-left backdrop-blur-sm transition-all hover:bg-surface-container-high active:scale-[0.99] cursor-pointer"
                      style={
                        isActive
                          ? {
                              borderColor: hex,
                              backgroundColor: `${hex}14`,
                              boxShadow: `0 0 16px ${hex}35`,
                            }
                          : { borderColor: 'rgba(255,255,255,0.07)' }
                      }
                    >
                      <span
                        className="h-1.5 w-1.5 flex-shrink-0 rounded-full transition-all"
                        style={
                          isActive
                            ? { backgroundColor: hex, boxShadow: `0 0 8px ${hex}` }
                            : { backgroundColor: 'rgba(255,255,255,0.18)' }
                        }
                      />
                      <span className="min-w-0 flex-1">
                        <span
                          className="block truncate font-label text-[11px] font-bold tracking-wide"
                          style={{ color: isActive ? hex : 'rgba(241,245,249,0.72)' }}
                        >
                          {buff.name}
                        </span>
                        {tokens.length > 0 && (
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            {tokens.map((token, index) => (
                              <span key={`${token.label}-${index}`} className="contents">
                                {index > 0 && <span className="font-label text-[10px] text-tertiary/60">|</span>}
                                <span className={`font-label text-[11px] tabular-nums ${isActive ? `font-bold ${modifierColor(token.value)}` : 'text-tertiary'}`}>
                                  {token.value !== null ? `${token.value > 0 ? '+' : ''}${token.value} ${token.label}` : `+${token.label}`}
                                </span>
                              </span>
                            ))}
                          </span>
                        )}
                        <span className="sr-only">
                          {[
                            buff.attackMod !== 0 ? `${buff.attackMod > 0 ? '+' : ''}${buff.attackMod} Att` : '',
                            buff.damageMod !== 0 ? `${buff.damageMod > 0 ? '+' : ''}${buff.damageMod} Dmg` : '',
                            buff.acMod !== 0 ? `${buff.acMod > 0 ? '+' : ''}${buff.acMod} ${t('hud.ac')}` : '',
                            buff.extraDamageDice ? `+${buff.extraDamageDice}` : '',
                            ...(typeof buff.saveMod === 'number' && buff.saveMod !== 0
                              ? [`${buff.saveMod > 0 ? '+' : ''}${buff.saveMod} Saves`]
                              : typeof buff.saveMod === 'object' && buff.saveMod !== null
                                ? Object.entries(buff.saveMod)
                                    .filter(([, v]) => v !== undefined && v !== 0)
                                    .map(([k, v]) => `${(v as number) > 0 ? '+' : ''}${v} ${k === 'fort' ? 'Fort' : k === 'ref' ? 'Ref' : k === 'will' ? 'Will' : k}`)
                                : []),
                            buff.meleeOnly ? (isIt ? 'Solo mischia' : 'Melee only') : '',
                          ]
                            .filter(Boolean)
                            .join(' / ')}
                        </span>
                      </span>
                      <span
                        className="flex-shrink-0 font-label text-[11px] font-bold uppercase tracking-wider"
                        style={{ color: isActive ? hex : '#adbdd1' }}
                      >
                        {isActive ? 'On' : 'Off'}
                      </span>
                    </button>

                    {/* Bloodrage active perks & lethal exit alert */}
                    {buff.id === 'bloodrage' && isBloodraging && (
                      <div className="space-y-1.5 rounded-xl border border-error/40 bg-error/10 p-2 text-[10px] font-label">
                        <p className="text-white">
                          <strong>Bonus attivi:</strong> +4 FOR, +4 COS (+{bloodrageHpShift} HP max/attuali), +2 Tempra/Volontà, -2 CA, <strong>Portata 3m (Aberrante)</strong>.
                        </p>
                        <div className="flex items-center gap-1.5 text-secondary font-bold">
                          <span className="material-symbols-outlined text-xs">pets</span>
                          <span>Morso (Ring of Rat Fangs) sbloccato come attacco secondario a -5 (0.5x FOR)!</span>
                        </div>
                        {exitSafety && exitSafety.severity !== 'none' && (
                          <div
                            className={`rounded border p-1.5 font-bold animate-pulse ${
                              exitSafety.severity === 'danger'
                                ? 'border-error bg-error/20 text-error'
                                : 'border-amber-500/50 bg-amber-950/60 text-amber-300'
                            }`}
                          >
                            ⚠️ {exitSafety.message}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Bloodrage fatigue indicator & 1-click removal */}
                    {buff.id === 'bloodrage' && isFatigued && !isBloodraging && (
                      <div className="flex items-center justify-between rounded-lg border border-amber-500/40 bg-amber-500/15 p-2 font-label text-[10px]">
                        <span className="text-amber-300 font-bold">
                          Affaticato: impossibile rientrare in Ira
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleCondition(char.id, 'fatigued')}
                          className="rounded border border-amber-500/50 bg-amber-500/20 px-2 py-0.5 font-bold uppercase text-amber-200 hover:bg-amber-500/30 transition-colors cursor-pointer"
                        >
                          Rimuovi Affaticato
                        </button>
                      </div>
                    )}

                    {/* Magus Spell Combat defensive casting slider */}
                    {buff.id === 'spell-combat' && isSpellCombatActive && (
                      <div className="space-y-1 rounded-xl border border-secondary/30 bg-secondary/10 p-2 font-label">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-secondary font-bold">Sacrificio Difensivo:</span>
                          <span className="text-tertiary">
                            -{2 + magusSacrifice} TxC / +{magusSacrifice} Conc
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          {[0, 1, 2, 3, 4].map((pts) => (
                            <button
                              key={pts}
                              type="button"
                              onClick={() => setSpellCombat(char.id, true, pts)}
                              className={`flex-1 rounded py-0.5 text-[10px] font-bold transition-all cursor-pointer ${
                                magusSacrifice === pts
                                  ? 'border border-secondary bg-secondary text-black'
                                  : 'border border-white/10 bg-surface-container-high text-tertiary hover:text-white'
                              }`}
                            >
                              -{pts}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {char.dailyResources.length > 0 && (
              <div className="mt-3 space-y-1 border-t border-white/5 pt-2">
                {char.dailyResources.map((resource) => (
                  <DailyResourcePips
                    key={resource.id}
                    characterId={char.id}
                    resource={resource}
                    spent={session.spentResources[resource.id] ?? 0}
                    compact
                    extraAction={
                      isMonk && resource.id === 'ki-pool' ? (() => {
                        const kiSpent = session.spentResources['ki-pool'] ?? 0
                        const kiRemaining = (resource.total ?? 6) - kiSpent
                        const canUse = kiRemaining >= 2
                        return (
                          <button
                            type="button"
                            disabled={!canUse}
                            onClick={() => {
                              if (!canUse) return
                              const monkLv = char.level ?? 4
                              const rollD8 = Math.floor(Math.random() * 8) + 1
                              const totalHealed = rollD8 + monkLv
                              triggerWholenessOfBody(char.id, totalHealed)
                              spendResource(char.id, 'ki-pool', kiPoolMax)
                              spendResource(char.id, 'ki-pool', kiPoolMax)
                              openRoll({
                                diceType: 8,
                                count: 1,
                                modifier: monkLv,
                                label: `Wholeness of Body — Cura ${totalHealed} HP (1d8+${monkLv})`,
                                breakdown: [
                                  { label: 'Tiro Dado 1d8', value: rollD8 },
                                  { label: `Livello Monaco (${char.name})`, value: monkLv },
                                ],
                              })
                            }}
                            className={`rounded border px-2 py-0.5 font-label text-[9px] font-bold transition-colors ${
                              canUse
                                ? 'border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 cursor-pointer'
                                : 'border-white/10 bg-white/5 text-tertiary opacity-50 cursor-not-allowed'
                            }`}
                            title={canUse ? `Cura 1d8+${char.level ?? 4} HP spendendo 2 Ki` : 'Ki insufficiente (servono 2 Ki)'}
                          >
                            Wholeness (2 Ki)
                          </button>
                        )
                      })() : undefined
                    }
                  />
                ))}
              </div>
            )}

            {/* Active Spell Uses / Slots in Buffs & Effects */}
            {char.spells && char.spells.length > 0 && (
              <div className="mt-3 space-y-1.5 border-t border-white/5 pt-2">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-label text-[10px] uppercase tracking-wider text-secondary font-bold">
                    {spellAvailability.profile.mode === 'prepared'
                      ? isIt ? 'Incantesimi Preparati' : 'Prepared Spells'
                      : isIt ? 'Slot Incantesimo' : 'Spell Slots'}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-label text-[10px] text-tertiary tabular-nums">
                      {spellAvailability.remainingSlots}/{spellAvailability.totalSlots}
                    </span>
                    <Link
                      to="/spells"
                      className="font-label text-[10px] text-primary hover:underline uppercase tracking-wider flex items-center gap-0.5"
                      title={isIt ? 'Gestisci incantesimi nel Grimorio' : 'Manage prepared spells in Repository'}
                    >
                      <span>{t('nav.spells')}</span>
                      <span className="material-symbols-outlined text-[11px] leading-none">arrow_forward</span>
                    </Link>
                  </div>
                </div>

                {spellAvailability.profile.mode === 'prepared' ? (
                  spellAvailability.activeSpellUses.length > 0 ? (
                    <div className="space-y-1">
                      {spellAvailability.activeSpellUses.map((item) => (
                        <SpellUsePips
                          key={item.id}
                          label={item.name}
                          prefix={item.prefix}
                          total={item.total}
                          spent={item.spent}
                          compact
                          onSpend={() => spendPreparedSpell(char.id, item.id, item.total)}
                          onSetSpent={(amount) => setPreparedSpellSpent(char.id, item.id, amount)}
                        />
                      ))}

                      {/* Magus Spell Recall */}
                      {isMagus && char.dailyResources.some((r) => r.id === 'arcane-pool') && spellAvailability.activeSpellUses.some((u) => u.spent > 0) && (
                        <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-white/5">
                          <span className="font-label text-[9px] uppercase tracking-wider text-secondary font-bold">Recall:</span>
                          {spellAvailability.activeSpellUses
                            .filter((u) => u.spent > 0)
                            .map((spUse) => {
                              const sp = char.spells.find((s) => s.id === spUse.id)
                              const cost = Math.max(1, sp?.level ?? 1)
                              return (
                                <button
                                  key={`recall-${spUse.id}`}
                                  type="button"
                                  onClick={() => {
                                    recoverPreparedSpell(char.id, spUse.id)
                                    for (let i = 0; i < cost; i++) {
                                      spendResource(char.id, 'arcane-pool', arcanePoolMax)
                                    }
                                  }}
                                  title={`Riprepara ${spUse.name} spendendo ${cost} pt Arcane Pool`}
                                  className="rounded border border-secondary/30 bg-secondary/15 px-1.5 py-0.5 font-label text-[9px] font-bold text-secondary hover:bg-secondary/25 transition-colors cursor-pointer"
                                >
                                  {spUse.name} ({cost} pt)
                                </button>
                              )
                            })}
                        </div>
                      )}
                      {spellAvailability.levels
                        .filter((lvl) => (lvl.unpreparedCount ?? 0) > 0)
                        .map((lvl) => (
                          <div
                            key={`unprep-${lvl.level}`}
                            className="flex items-center justify-between text-tertiary font-label text-[11px] uppercase tracking-wider px-1 py-0.5"
                          >
                            <span className="flex items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] text-on-surface-variant font-bold">
                                L{lvl.level}
                              </span>
                              <span>
                                {lvl.unpreparedCount}{' '}
                                {isIt
                                  ? lvl.unpreparedCount > 1 ? 'Slot Non Preparati' : 'Slot Non Preparato'
                                  : `Unprepared Slot${lvl.unpreparedCount > 1 ? 's' : ''}`}
                              </span>
                            </span>
                            <Link
                              to="/spells"
                              className="text-primary hover:underline text-[11px] capitalize font-semibold"
                            >
                              {isIt ? 'prepara +' : 'prepare +'}
                            </Link>
                          </div>
                        ))}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between px-1 py-1 text-tertiary font-label text-[11px]">
                      <span>
                        {spellAvailability.totalSlots}{' '}
                        {isIt ? 'slot liberi da preparare' : 'slots free to prepare'}
                      </span>
                      <Link
                        to="/spells"
                        className="text-primary hover:underline font-bold uppercase text-[10px]"
                      >
                        {isIt ? 'Prepara Incantesimi →' : 'Prepare Spells →'}
                      </Link>
                    </div>
                  )
                ) : (
                  <div className="space-y-1">
                    {spellAvailability.levels
                      .filter((level) => level.total > 0)
                      .map((level) => (
                        <SpellUsePips
                          key={`slot-lvl-${level.level}`}
                          label={`${t('common.level')} ${level.level}`}
                          prefix="SLOT"
                          total={level.total}
                          spent={level.spent}
                          compact
                          onSpend={() => spendSpellSlot(char.id, level.level, level.total)}
                          onSetSpent={(amount) => setSpellSlotSpent(char.id, level.level, amount)}
                        />
                      ))}
                  </div>
                )}
              </div>
            )}

            <DefensiveBadges compact />
          </motion.section>

          <ContextualCombatFeatures collapsible defaultCollapsed compact />

          {summonableSpells.length > 0 && (
            <SummonSection
              spells={summonableSpells}
              activeSummonId={activeSummon?.optionId ?? null}
              onSelect={(spellId, opt) => {
                if (activeSummon?.optionId === opt.id) {
                  clearSummon(char.id)
                } else {
                  setSummon(char.id, { spellId, optionId: opt.id, currentHp: opt.hp })
                }
              }}
            />
          )}
        </aside>
      </motion.div>

      {/* Full Attack Routine Modal */}
      {fullAttackWeapon && fullAttackEffective && (
        <FullAttackModal
          isOpen={!!fullAttackWeapon}
          onClose={() => setFullAttackWeapon(null)}
          weapon={fullAttackWeapon}
          effective={fullAttackEffective}
          twfActive={twfActive}
          offhandPenalty={offhandPenalty}
          hasteActive={hasteActive}
          kiExtraAttackActive={kiExtraAttackActive}
          onToggleKiExtraAttack={isMonk ? () => handleToggleBuff('ki-extra-flurry') : undefined}
          kiRemaining={isMonk ? Math.max(0, kiPoolMax - (session.spentResources['ki-pool'] ?? 0)) : undefined}
          kiMax={isMonk ? kiPoolMax : undefined}
          secondaryAttack={secondaryBiteAttack}
          critConfirmBonus={daggerCritConfirmBonus}
          sneakAttackDice={fullAttackEffective.extraDamageDice}
          extraDiceLabel={fullAttackEffective.extraDiceLabel ?? (isIt ? 'Danni Extra' : 'Extra Dmg')}
          animated={true}
          onRollDamage={(dmgLabel, dmgMod, isCritical, diceOverride) => {
            const { count, sides } = parseDiceFormula(diceOverride || fullAttackWeapon.damageDice)
            const mult = isCritical ? (fullAttackWeapon.critMultiplier ?? 2) : 1
            const finalCount = count * mult
            const finalMod = dmgMod * mult
            openRoll({
              diceType: sides as DiceType,
              count: finalCount,
              modifier: finalMod,
              label: isCritical ? `${dmgLabel} [CRIT x${mult}]` : dmgLabel,
            })
          }}
          onRollExtraDice={
            fullAttackEffective.extraDamageDice
              ? () => {
                  const { count, sides } = parseDiceFormula(fullAttackEffective.extraDamageDice!)
                  openRoll({
                    diceType: sides,
                    count,
                    modifier: 0,
                    label: `${fullAttackEffective.extraDiceLabel ?? (isIt ? 'Danni Extra' : 'Extra Dmg')} Roll`,
                  })
                }
              : undefined
          }
        />
      )}

      {/* Unified Buff Manager Modal */}
      <BuffManagerModal
        isOpen={showBuffModal}
        onClose={() => setShowBuffModal(false)}
        initialTab="presets"
      />

      {/* Guided Turn Playbook Modal */}
      <GuidedTurnModal
        isOpen={showGuidedTurn}
        onClose={() => setShowGuidedTurn(false)}
        char={char}
        session={session}
        effectiveAbilities={effectiveAbilities}
        allBuffs={allBuffs}
        activeBuffIds={activeBuffIds}
      />
    </div>
  )
}
