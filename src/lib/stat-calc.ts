import type { ArmorClass, SavingThrow } from '../types/defense'
import type { Skill } from '../types/skills'
import type {
  Weapon,
  BuffToggle,
  ConditionType,
  CombatManeuversCalculated,
  CombatManeuverType,
  ManeuverDetail,
  AcBonusType,
} from '../types/combat'
import type { DailyResource, Spell } from '../types/resources'
import { abilityMod } from './dice-engine'

export interface WildShapeAcParams {
  active?: boolean
  wildShapeActive?: boolean
  formSize?: 'Small' | 'Medium' | 'small' | 'medium'
  naturalArmorBonus?: number
  formNaturalArmor?: number
  sizeBonus?: number
  hasWildArmor?: boolean
  retainsArmor?: boolean
  isWildArmor?: boolean
  isWildShield?: boolean
  retainsShield?: boolean
  hasWildShield?: boolean
  shieldSpellFailureChance?: number
  shieldArmorCheckPenalty?: number
  armorSpellFailureChance?: number
  armorArmorCheckPenalty?: number
}

export interface BloodrageExitSafety {
  hpAfterExit: number
  projectedHp: number
  isLethal: boolean
  isInstantDeath: boolean
  isUnconscious: boolean
  severity: 'none' | 'warning' | 'danger'
  message?: string
}

export interface ArmorClassOptions {
  hasUncannyDodge?: boolean
}

/**
 * Classifies an active buff's AC modification according to PF1e bonus types.
 */
export function classifyAcBonusType(buff: BuffToggle): AcBonusType {
  if (buff.acType) return buff.acType
  const text = `${buff.id} ${buff.name}`.toLowerCase()
  if (/deflection|shield of faith/i.test(text)) return 'deflection'
  if (/barkskin|natural armor/i.test(text)) return 'natural'
  if (/\bdodge\b|ki[- ]defense/i.test(text)) return 'dodge'
  if (/\bsize\b/i.test(text)) return 'size'
  if (/\barmor\b|mage[- ]armor|bracers of armor/i.test(text)) return 'armor'
  if (/\bshield\b/i.test(text)) return 'shield'
  return 'other'
}

export type AbilityKey = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha'

export interface EffectiveAbilities {
  scores: Record<AbilityKey, number>
  mods: Record<AbilityKey, number>
  deltas: Record<AbilityKey, number>
  breakdowns: Record<AbilityKey, { label: string; value: number }[]>
}

export interface EffectiveSaves {
  fort: number
  ref: number
  will: number
  fortitude: number
  reflex: number
  breakdowns: {
    fortitude: { label: string; value: number }[]
    reflex: { label: string; value: number }[]
    will: { label: string; value: number }[]
  }
}

export interface EffectiveArmorClass {
  total: number
  touch: number
  flatFooted: number
  notes: string[]
  breakdown: { label: string; value: number }[]
}

export interface EffectiveWeaponCalculated {
  attackBonus: number[]
  damageBonus: number
  acMod: number
  activeBuffNames: string[]
  extraDamageDice?: string
  extraDiceLabel?: string
  attackBreakdown: { label: string; value: number }[]
  damageBreakdown: { label: string; value: number }[]
  hasteActive?: boolean
}

export interface EffectiveSkill extends Skill {
  effectiveTotal: number
  breakdown: { label: string; value: number }[]
}

export interface ActionRestriction {
  condition: ConditionType
  severity: 'info' | 'warning' | 'danger'
  title: string
  message: string
}

/**
 * Calculates effective ability scores and modifiers after applying conditions and active buffs.
 */
export function calcEffectiveAbilities(
  baseAbilities: Record<AbilityKey, number>,
  conditions: ConditionType[],
  activeBuffs: BuffToggle[]
): EffectiveAbilities {
  const scores = { ...baseAbilities }
  const breakdowns: Record<AbilityKey, { label: string; value: number }[]> = {
    str: [{ label: 'Base', value: baseAbilities.str }],
    dex: [{ label: 'Base', value: baseAbilities.dex }],
    con: [{ label: 'Base', value: baseAbilities.con }],
    int: [{ label: 'Base', value: baseAbilities.int }],
    wis: [{ label: 'Base', value: baseAbilities.wis }],
    cha: [{ label: 'Base', value: baseAbilities.cha }],
  }

  // Conditions affecting ability scores (PF1e: exhausted supersedes fatigued; they do not stack)
  if (conditions.includes('exhausted')) {
    scores.str -= 6
    scores.dex -= 6
    breakdowns.str.push({ label: 'Exhausted', value: -6 })
    breakdowns.dex.push({ label: 'Exhausted', value: -6 })
  } else if (conditions.includes('fatigued')) {
    scores.str -= 2
    scores.dex -= 2
    breakdowns.str.push({ label: 'Fatigued', value: -2 })
    breakdowns.dex.push({ label: 'Fatigued', value: -2 })
  }
  if (conditions.includes('paralyzed')) {
    // Paralyzed: effective STR and DEX are treated as 0 (-5 mod)
    const strDiff = -scores.str
    const dexDiff = -scores.dex
    scores.str = 0
    scores.dex = 0
    breakdowns.str.push({ label: 'Paralyzed', value: strDiff })
    breakdowns.dex.push({ label: 'Paralyzed', value: dexDiff })
  }

  // Active buffs modifying ability scores
  for (const buff of activeBuffs) {
    if (buff.abilityMods) {
      for (const [key, val] of Object.entries(buff.abilityMods) as [AbilityKey, number][]) {
        if (val) {
          scores[key] = (scores[key] ?? 0) + val
          breakdowns[key].push({ label: buff.name, value: val })
        }
      }
    }
  }

  const mods = {
    str: abilityMod(scores.str),
    dex: abilityMod(scores.dex),
    con: abilityMod(scores.con),
    int: abilityMod(scores.int),
    wis: abilityMod(scores.wis),
    cha: abilityMod(scores.cha),
  }

  const deltas = {
    str: mods.str - abilityMod(baseAbilities.str),
    dex: mods.dex - abilityMod(baseAbilities.dex),
    con: mods.con - abilityMod(baseAbilities.con),
    int: mods.int - abilityMod(baseAbilities.int),
    wis: mods.wis - abilityMod(baseAbilities.wis),
    cha: mods.cha - abilityMod(baseAbilities.cha),
  }

  return { scores, mods, deltas, breakdowns }
}

/**
 * Calculates effective saving throws including ability mod changes, condition penalties, and buff bonuses.
 */
export function calcEffectiveSaves(
  baseSaves: SavingThrow,
  baseAbilities: Record<AbilityKey, number>,
  effectiveAbilities: EffectiveAbilities,
  conditions: ConditionType[],
  activeBuffs: BuffToggle[]
): EffectiveSaves {
  const baseFort = baseSaves.fort ?? (baseSaves as unknown as { fortitude: number }).fortitude ?? 0
  const baseRef = baseSaves.ref ?? (baseSaves as unknown as { reflex: number }).reflex ?? 0
  const baseWill = baseSaves.will ?? 0

  const breakdowns = {
    fortitude: [{ label: 'Base', value: baseFort }],
    reflex: [{ label: 'Base', value: baseRef }],
    will: [{ label: 'Base', value: baseWill }],
  }

  let fort = baseFort
  let ref = baseRef
  let will = baseWill

  // Ability modifier shifts
  const conDelta = effectiveAbilities.mods.con - abilityMod(baseAbilities.con)
  if (conDelta !== 0) {
    fort += conDelta
    breakdowns.fortitude.push({ label: 'CON Mod', value: conDelta })
  }

  const dexDelta = effectiveAbilities.mods.dex - abilityMod(baseAbilities.dex)
  if (dexDelta !== 0) {
    ref += dexDelta
    breakdowns.reflex.push({ label: 'DEX Mod', value: dexDelta })
  }

  const wisDelta = effectiveAbilities.mods.wis - abilityMod(baseAbilities.wis)
  if (wisDelta !== 0) {
    will += wisDelta
    breakdowns.will.push({ label: 'WIS Mod', value: wisDelta })
  }

  // Conditions
  if (conditions.includes('shaken') || conditions.includes('frightened')) {
    fort -= 2
    ref -= 2
    will -= 2
    const label = conditions.includes('frightened') ? 'Frightened' : 'Shaken'
    breakdowns.fortitude.push({ label, value: -2 })
    breakdowns.reflex.push({ label, value: -2 })
    breakdowns.will.push({ label, value: -2 })
  }
  if (conditions.includes('sickened')) {
    fort -= 2
    ref -= 2
    will -= 2
    breakdowns.fortitude.push({ label: 'Sickened', value: -2 })
    breakdowns.reflex.push({ label: 'Sickened', value: -2 })
    breakdowns.will.push({ label: 'Sickened', value: -2 })
  }

  // Buffs
  for (const buff of activeBuffs) {
    if (typeof buff.saveMod === 'number' && buff.saveMod !== 0) {
      fort += buff.saveMod
      ref += buff.saveMod
      will += buff.saveMod
      breakdowns.fortitude.push({ label: buff.name, value: buff.saveMod })
      breakdowns.reflex.push({ label: buff.name, value: buff.saveMod })
      breakdowns.will.push({ label: buff.name, value: buff.saveMod })
    } else if (typeof buff.saveMod === 'object' && buff.saveMod) {
      if (buff.saveMod.fort) {
        fort += buff.saveMod.fort
        breakdowns.fortitude.push({ label: buff.name, value: buff.saveMod.fort })
      }
      if (buff.saveMod.ref) {
        ref += buff.saveMod.ref
        breakdowns.reflex.push({ label: buff.name, value: buff.saveMod.ref })
      }
      if (buff.saveMod.will) {
        will += buff.saveMod.will
        breakdowns.will.push({ label: buff.name, value: buff.saveMod.will })
      }
    }
  }

  return { fort, ref, will, fortitude: fort, reflex: ref, breakdowns }
}

/**
 * Calculates effective AC (Normal, Touch, Flat-Footed) taking into account conditions,
 * buffs, and bonus categories according to Pathfinder 1e rules.
 *
 * - Natural armor bonuses apply to Total and Flat-Footed AC, but NOT Touch AC.
 * - Dodge bonuses apply to Total and Touch AC (and CMD), but NOT Flat-Footed AC
 *   unless the character possesses Uncanny Dodge and is not immobilized/losing DEX.
 * - Size bonuses apply to Total, Touch, and Flat-Footed AC.
 * - Deflection bonuses apply to Total, Touch, and Flat-Footed AC.
 * - Armor / Shield bonuses apply to Total and Flat-Footed AC, but NOT Touch AC.
 * - Untyped / other buffs apply to Total, Touch, and Flat-Footed AC.
 */
export function calcEffectiveArmorClass(
  baseAc: ArmorClass,
  baseDexMod: number,
  effectiveDexMod: number,
  conditions: ConditionType[],
  activeBuffs: BuffToggle[],
  options?: ArmorClassOptions
): EffectiveArmorClass {
  const breakdown: { label: string; value: number }[] = [{ label: 'Base AC', value: baseAc.total }]
  const notes: string[] = []

  let total = baseAc.total
  let touch = baseAc.touch

  // DEX shift for total and touch
  const dexDelta = effectiveDexMod - baseDexMod
  if (dexDelta !== 0) {
    total += dexDelta
    touch += dexDelta
    breakdown.push({ label: 'DEX Shift', value: dexDelta })
  }

  // Loss of DEX to AC (blinded, stunned, paralyzed)
  const losesDex =
    conditions.includes('blinded') ||
    conditions.includes('stunned') ||
    conditions.includes('paralyzed')

  if (losesDex && effectiveDexMod > 0) {
    total -= effectiveDexMod
    touch -= effectiveDexMod
    breakdown.push({ label: 'Lost DEX bonus', value: -effectiveDexMod })
  }

  // Specific condition AC penalties
  if (conditions.includes('blinded')) {
    total -= 2
    touch -= 2
    breakdown.push({ label: 'Blinded', value: -2 })
  }
  if (conditions.includes('stunned')) {
    total -= 2
    touch -= 2
    breakdown.push({ label: 'Stunned', value: -2 })
  }
  if (conditions.includes('prone')) {
    notes.push('-4 AC vs melee / +4 AC vs ranged (Prone)')
  }

  // Uncanny Dodge flat-footed DEX retention
  const retainsDexOnFlatFooted = Boolean(options?.hasUncannyDodge && !losesDex)

  // Compute base flat-footed without Dex:
  // Detect if baseAc.flatFooted already incorporated positive DEX bonus (e.g. Mariano or Knam with Uncanny Dodge in base sheet)
  const baseDexBonus = baseAc.dexBonus ?? 0
  const baseIncludesDex =
    baseDexBonus > 0 && baseAc.flatFooted > baseAc.total - baseDexBonus
  const baseDexInFlatFooted = baseIncludesDex
    ? Math.min(baseDexBonus, baseAc.flatFooted - (baseAc.total - baseDexBonus))
    : 0
  const baseFlatFootedWithoutDex = baseAc.flatFooted - baseDexInFlatFooted

  // In PF1e, flat-footed AC retains DEX if Uncanny Dodge is active and not denied;
  // otherwise, DEX penalties (< 0) always apply to flat-footed AC.
  const dexContribution = retainsDexOnFlatFooted
    ? effectiveDexMod
    : Math.min(0, effectiveDexMod)

  let flatFooted = baseFlatFootedWithoutDex + dexContribution

  // Condition penalties to flat-footed
  if (conditions.includes('blinded')) {
    flatFooted -= 2
  }
  if (conditions.includes('stunned')) {
    flatFooted -= 2
  }

  // Active buffs categorized by AC bonus type
  for (const buff of activeBuffs) {
    const acMod = buff.acMod || 0
    if (acMod === 0) continue

    const acType = classifyAcBonusType(buff)
    breakdown.push({ label: buff.name, value: acMod })

    switch (acType) {
      case 'natural':
      case 'armor':
      case 'shield':
        total += acMod
        flatFooted += acMod
        // Does NOT apply to Touch AC
        break

      case 'dodge':
        if (losesDex && acMod > 0) {
          notes.push(`${buff.name} (Dodge bonus negated while DEX denied)`)
        } else {
          total += acMod
          touch += acMod
          if (retainsDexOnFlatFooted) {
            flatFooted += acMod
          }
        }
        break

      case 'size':
      case 'deflection':
      case 'other':
      case 'untyped':
      default:
        total += acMod
        touch += acMod
        flatFooted += acMod
        break
    }
  }

  return { total, touch, flatFooted, notes, breakdown }
}

/**
 * Calculates effective weapon stats (attack bonus, damage bonus, extra dice) taking into account
 * conditions, ability shifts, and active buffs.
 */
export function calcEffectiveWeaponStats(
  weapon: Weapon,
  baseAbilities: Record<AbilityKey, number>,
  effectiveAbilities: EffectiveAbilities,
  conditions: ConditionType[],
  allBuffs: BuffToggle[],
  activeBuffIds: string[]
): EffectiveWeaponCalculated {
  const activeBuffs = allBuffs.filter((b) => activeBuffIds.includes(b.id))
  const applicableBuffs = weapon.type === 'ranged'
    ? activeBuffs.filter((b) => !b.meleeOnly)
    : activeBuffs

  const attackBreakdown: { label: string; value: number }[] = [
    { label: 'Base BAB/Mod', value: weapon.attackBonus[0] ?? 0 },
  ]
  const damageBreakdown: { label: string; value: number }[] = [
    { label: 'Base Dmg', value: weapon.damageBonus },
  ]

  let totalAttMod = 0
  let totalDmgMod = 0

  // Ability modifier shifts
  if (weapon.type === 'melee') {
    // Natural attacks scale Strength damage: sole attack 1.5x, secondary attack 0.5x.
    const isHalfStr = weapon.tags?.includes('half-str') ?? false
    const isOneAndHalfStr =
      (weapon.tags?.some((t) => /2-handed|two-handed|one-and-half-str/i.test(t)) ?? false) && !isHalfStr
    const strDmgMultiplier = isHalfStr ? 0.5 : isOneAndHalfStr ? 1.5 : 1
    const baseStrMod = abilityMod(baseAbilities.str)
    const effStrMod = effectiveAbilities.mods.str

    const strAttDelta = effStrMod - baseStrMod
    if (strAttDelta !== 0) {
      totalAttMod += strAttDelta
      attackBreakdown.push({ label: 'STR Mod', value: strAttDelta })
    }

    const scaleStr = (mod: number) => (mod > 0 ? Math.floor(mod * strDmgMultiplier) : mod)
    const strDmgDelta = scaleStr(effStrMod) - scaleStr(baseStrMod)

    if (strDmgDelta !== 0) {
      totalDmgMod += strDmgDelta
      damageBreakdown.push({
        label: strDmgMultiplier === 1 ? 'STR Mod' : `STR Mod (${strDmgMultiplier}x)`,
        value: strDmgDelta,
      })
    }
  } else {
    const dexDelta = effectiveAbilities.mods.dex - abilityMod(baseAbilities.dex)
    if (dexDelta !== 0) {
      totalAttMod += dexDelta
      attackBreakdown.push({ label: 'DEX Mod', value: dexDelta })
    }
  }

  // Conditions affecting attack and damage
  if (conditions.includes('shaken') || conditions.includes('frightened')) {
    totalAttMod -= 2
    const label = conditions.includes('frightened') ? 'Frightened' : 'Shaken'
    attackBreakdown.push({ label, value: -2 })
  }
  if (conditions.includes('sickened')) {
    totalAttMod -= 2
    totalDmgMod -= 2
    attackBreakdown.push({ label: 'Sickened', value: -2 })
    damageBreakdown.push({ label: 'Sickened', value: -2 })
  }
  if (conditions.includes('prone') && weapon.type === 'melee') {
    totalAttMod -= 4
    attackBreakdown.push({ label: 'Prone', value: -4 })
  }

  // Applicable Buffs
  for (const b of applicableBuffs) {
    if (b.attackMod !== 0) {
      totalAttMod += b.attackMod
      attackBreakdown.push({ label: b.name, value: b.attackMod })
    }
    if (b.damageMod !== 0) {
      totalDmgMod += b.damageMod
      damageBreakdown.push({ label: b.name, value: b.damageMod })
    }
  }

  // Find extra damage dice from active buffs (e.g. Sneak Attack, Flaming, etc.)
  const extraDiceBuff = applicableBuffs.find((b) => b.extraDamageDice)
  const totalAcMod = activeBuffs.reduce((sum, b) => sum + (b.acMod || 0), 0)
  const isHaste = applicableBuffs.some(
    (b) => b.id === 'haste' || b.id === 'preset-haste' || /haste/i.test(b.name)
  )

  return {
    attackBonus: weapon.attackBonus.map((a) => a + totalAttMod),
    damageBonus: weapon.damageBonus + totalDmgMod,
    acMod: totalAcMod,
    activeBuffNames: applicableBuffs.map((b) => b.name),
    extraDamageDice: extraDiceBuff?.extraDamageDice,
    extraDiceLabel: extraDiceBuff
      ? extraDiceBuff.name.split(' ').slice(0, 2).join(' ')
      : undefined,
    attackBreakdown,
    damageBreakdown,
    hasteActive: isHaste,
  }
}

export type VitalStatus = 'conscious' | 'disabled' | 'dying' | 'dead'

/**
 * Categorizes a character's vital state according to Pathfinder 1e rules.
 * - > 0 HP: conscious
 * - == 0 HP: disabled
 * - < 0 and > -Con: dying
 * - <= -Con: dead
 */
export function evaluateVitalStatus(currentHp: number, conScore: number): VitalStatus {
  if (currentHp > 0) return 'conscious'
  if (currentHp === 0) return 'disabled'
  if (currentHp > -conScore) return 'dying'
  return 'dead'
}

/**
 * Calculates effective skill totals with ability shifts, Shaken, Sickened, Blinded penalties,
 * and armor check penalties on applicable skills.
 */
export function calcEffectiveSkills(
  skills: Skill[],
  _baseAbilities: Record<AbilityKey, number>,
  effectiveAbilities: EffectiveAbilities,
  conditions: ConditionType[],
  armorCheckPenalty = 0
): EffectiveSkill[] {
  const absAcp = Math.abs(armorCheckPenalty)
  return skills.map((s) => {
    const effMod = effectiveAbilities.mods[s.ability]
    let baseTotal = s.ranks + (s.classSkill && s.ranks > 0 ? 3 : 0) + effMod + s.miscBonus

    const breakdown: { label: string; value: number }[] = [
      { label: 'Ranks', value: s.ranks },
    ]
    if (s.classSkill && s.ranks > 0) {
      breakdown.push({ label: 'Class Skill', value: 3 })
    }
    breakdown.push({ label: `${s.ability.toUpperCase()} Mod`, value: effMod })
    if (s.miscBonus !== 0) {
      breakdown.push({ label: 'Misc', value: s.miscBonus })
    }

    if (s.armorCheckPenalty && absAcp > 0) {
      baseTotal -= absAcp
      breakdown.push({ label: 'Armor Check Penalty', value: -absAcp })
    }

    let penalty = 0
    if (conditions.includes('shaken') || conditions.includes('frightened')) {
      penalty -= 2
      const label = conditions.includes('frightened') ? 'Frightened' : 'Shaken'
      breakdown.push({ label, value: -2 })
    }
    if (conditions.includes('sickened')) {
      penalty -= 2
      breakdown.push({ label: 'Sickened', value: -2 })
    }
    if (conditions.includes('blinded') && (s.name.toLowerCase().includes('perception') || s.ability === 'str' || s.ability === 'dex')) {
      penalty -= 4
      breakdown.push({ label: 'Blinded', value: -4 })
    }

    return {
      ...s,
      effectiveTotal: baseTotal + penalty,
      breakdown,
    }
  })
}

/**
 * Returns tactile action restriction alerts when conditions limit or prevent character actions.
 */
export function getActiveActionRestrictions(conditions: ConditionType[]): ActionRestriction[] {
  const restrictions: ActionRestriction[] = []

  if (conditions.includes('nauseated')) {
    restrictions.push({
      condition: 'nauseated',
      severity: 'warning',
      title: 'Nauseated',
      message: 'Experienced extreme distress: You can only take a single move action per turn. No attacks, spells, or complex actions.',
    })
  }
  if (conditions.includes('stunned')) {
    restrictions.push({
      condition: 'stunned',
      severity: 'danger',
      title: 'Stunned',
      message: 'Drops all held items, cannot take actions, -2 penalty to AC, and loses Dexterity bonus to AC.',
    })
  }
  if (conditions.includes('paralyzed')) {
    restrictions.push({
      condition: 'paralyzed',
      severity: 'danger',
      title: 'Paralyzed',
      message: 'Frozen in place and helpless. Cannot move or take physical actions. Effective STR & DEX = 0 (-5 mod).',
    })
  }
  if (conditions.includes('dazed')) {
    restrictions.push({
      condition: 'dazed',
      severity: 'warning',
      title: 'Dazed',
      message: 'Unable to act normally. Can take no actions, but has no AC penalties.',
    })
  }
  if (conditions.includes('prone')) {
    restrictions.push({
      condition: 'prone',
      severity: 'info',
      title: 'Prone (On the Ground)',
      message: '-4 penalty on melee attack rolls. -4 AC vs melee attacks, but +4 AC bonus vs ranged attacks. Cannot use bows.',
    })
  }
  if (conditions.includes('blinded')) {
    restrictions.push({
      condition: 'blinded',
      severity: 'warning',
      title: 'Blinded',
      message: 'Cannot see. -2 to AC, loses Dex bonus to AC, opponents have total concealment (50% miss chance), -4 on Perception & physical checks.',
    })
  }

  return restrictions
}

/**
 * Calculates dynamic Pathfinder 1e Combat Maneuver Bonus (CMB) and Defense (CMD).
 * Takes into account Monk BAB substitution rule, Agile Maneuvers, conditions, buffs, and improved maneuver feats.
 */
export function calcCombatManeuvers(
  char: {
    class: string
    level: number
    race: string
    baseAttackBonus: number[]
    armorClass: ArmorClass
    feats?: { name: string }[]
    size?: string
  },
  effectiveAbilities: EffectiveAbilities,
  conditions: ConditionType[],
  activeBuffs: BuffToggle[]
): CombatManeuversCalculated {
  const breakdownCmb: { label: string; value: number }[] = []
  const breakdownCmd: { label: string; value: number }[] = [{ label: 'Base', value: 10 }]

  const isMonk = /monk/i.test(char.class)
  const baseBab = char.baseAttackBonus[0] ?? 0

  // BAB for CMB (Monk uses level for CMB)
  const cmbBab = isMonk ? char.level : baseBab
  breakdownCmb.push({
    label: isMonk ? `Monk Level (+${char.level})` : `Base BAB (+${baseBab})`,
    value: cmbBab,
  })

  // BAB for CMD (PF1e rules: CMD uses standard BAB, not monk level)
  breakdownCmd.push({ label: `Base BAB (+${baseBab})`, value: baseBab })

  // Agile Maneuvers feat check
  const featNames = (char.feats ?? []).map((f) => f.name)
  const hasAgileManeuvers = featNames.some((f) => /agile maneuvers/i.test(f))

  const cmbAbilityMod = hasAgileManeuvers
    ? effectiveAbilities.mods.dex
    : effectiveAbilities.mods.str
  breakdownCmb.push({
    label: hasAgileManeuvers ? 'DEX Mod (Agile Maneuvers)' : 'STR Mod',
    value: cmbAbilityMod,
  })

  // CMD adds both STR and DEX
  breakdownCmd.push({ label: 'STR Mod', value: effectiveAbilities.mods.str })

  // Loss of DEX to AC/CMD
  const losesDex =
    conditions.includes('blinded') ||
    conditions.includes('stunned') ||
    conditions.includes('paralyzed')
  const effectiveDexForCmd = losesDex
    ? Math.min(0, effectiveAbilities.mods.dex)
    : effectiveAbilities.mods.dex
  breakdownCmd.push({
    label: losesDex ? 'Lost DEX bonus' : 'DEX Mod',
    value: effectiveDexForCmd,
  })

  // Size modifier (PF1e: Fine -8, Diminutive -4, Tiny -2, Small -1, Medium 0, Large +1, Huge +2, Gargantuan +4, Colossal +8)
  const charSize = (char.size || '').toLowerCase()
  const raceLower = (char.race || '').toLowerCase()
  let sizeMod = 0
  let sizeLabel = ''

  if (charSize.includes('colossal')) {
    sizeMod = 8
    sizeLabel = 'Colossal Size'
  } else if (charSize.includes('gargantuan')) {
    sizeMod = 4
    sizeLabel = 'Gargantuan Size'
  } else if (charSize.includes('huge')) {
    sizeMod = 2
    sizeLabel = 'Huge Size'
  } else if (charSize.includes('large')) {
    sizeMod = 1
    sizeLabel = 'Large Size'
  } else if (charSize.includes('medium')) {
    sizeMod = 0
  } else if (charSize.includes('small') || /halfling|gnome|goblin|kobold/i.test(raceLower)) {
    sizeMod = -1
    sizeLabel = 'Small Size'
  } else if (charSize.includes('tiny')) {
    sizeMod = -2
    sizeLabel = 'Tiny Size'
  } else if (charSize.includes('diminutive')) {
    sizeMod = -4
    sizeLabel = 'Diminutive Size'
  } else if (charSize.includes('fine')) {
    sizeMod = -8
    sizeLabel = 'Fine Size'
  }

  if (sizeMod !== 0) {
    breakdownCmb.push({ label: sizeLabel, value: sizeMod })
    breakdownCmd.push({ label: sizeLabel, value: sizeMod })
  }

  // Deflection bonus to CMD
  if (char.armorClass.deflection && char.armorClass.deflection > 0) {
    breakdownCmd.push({ label: 'Deflection', value: char.armorClass.deflection })
  }

  // Monk AC bonus to CMD (Wisdom modifier)
  if (isMonk && effectiveAbilities.mods.wis > 0) {
    breakdownCmd.push({ label: 'Monk WIS to CMD', value: effectiveAbilities.mods.wis })
  }

  // Dodge feat to CMD
  if (featNames.some((f) => /\bdodge\b/i.test(f))) {
    breakdownCmd.push({ label: 'Dodge Feat', value: 1 })
  }

  // Active deflection buffs to CMD (PF1e: Deflection bonuses to AC apply to CMD)
  for (const b of activeBuffs) {
    if (b.acMod > 0 && classifyAcBonusType(b) === 'deflection') {
      breakdownCmd.push({ label: `${b.name} (Deflection)`, value: b.acMod })
    }
  }

  // Active dodge bonuses to CMD (PF1e: Dodge bonuses to AC apply to CMD)
  if (!losesDex) {
    for (const b of activeBuffs) {
      if (b.acMod > 0 && classifyAcBonusType(b) === 'dodge') {
        breakdownCmd.push({ label: `${b.name} (Dodge)`, value: b.acMod })
      }
    }
  }

  // AC penalties to CMD (PF1e CRB p. 199: Any penalties to a creature's AC also apply to its CMD)
  for (const b of activeBuffs) {
    if (b.acMod < 0) {
      breakdownCmd.push({ label: `${b.name} (AC Penalty)`, value: b.acMod })
    }
  }

  // Conditions on CMB
  if (conditions.includes('shaken') || conditions.includes('frightened')) {
    breakdownCmb.push({
      label: conditions.includes('frightened') ? 'Frightened' : 'Shaken',
      value: -2,
    })
  }
  if (conditions.includes('sickened')) {
    breakdownCmb.push({ label: 'Sickened', value: -2 })
  }
  if (conditions.includes('prone')) {
    breakdownCmb.push({ label: 'Prone', value: -4 })
  }

  // Conditions on CMD
  if (conditions.includes('prone')) {
    breakdownCmd.push({ label: 'Prone vs Melee', value: -4 })
  }
  if (conditions.includes('blinded')) {
    breakdownCmd.push({ label: 'Blinded', value: -2 })
  }
  if (conditions.includes('stunned')) {
    breakdownCmd.push({ label: 'Stunned', value: -2 })
  }

  // Active buffs that modify attacks
  for (const b of activeBuffs) {
    if (b.attackMod !== 0) {
      breakdownCmb.push({ label: b.name, value: b.attackMod })
    }
  }

  const baseCmb = breakdownCmb.reduce((acc, item) => acc + item.value, 0)
  const baseCmd = breakdownCmd.reduce((acc, item) => acc + item.value, 0)

  // Specific maneuvers
  const maneuverDefs: {
    type: CombatManeuverType
    name: string
    featRegex: RegExp
    greaterRegex: RegExp
    description: string
  }[] = [
    {
      type: 'grapple',
      name: 'Lotta (Grapple)',
      featRegex: /improved grapple/i,
      greaterRegex: /greater grapple/i,
      description: 'Trattiene o blocca un avversario nello stesso spazio.',
    },
    {
      type: 'trip',
      name: 'Sbilanciare (Trip)',
      featRegex: /improved trip/i,
      greaterRegex: /greater trip/i,
      description: 'Fa cadere a terra prono il bersaglio.',
    },
    {
      type: 'disarm',
      name: 'Disarmare (Disarm)',
      featRegex: /improved disarm/i,
      greaterRegex: /greater disarm/i,
      description: "Fa cadere l'arma o l'oggetto impugnato dal bersaglio.",
    },
    {
      type: 'bullRush',
      name: 'Spingere (Bull Rush)',
      featRegex: /improved bull rush/i,
      greaterRegex: /greater bull rush/i,
      description: 'Spinge indietro il bersaglio di 1,5m o più.',
    },
    {
      type: 'sunder',
      name: 'Spezzare (Sunder)',
      featRegex: /improved sunder/i,
      greaterRegex: /greater sunder/i,
      description: "Danneggia un'arma o un oggetto portato dall'avversario.",
    },
    {
      type: 'overrun',
      name: 'Oltrepassare (Overrun)',
      featRegex: /improved overrun/i,
      greaterRegex: /greater overrun/i,
      description: "Travolge l'avversario durante il movimento superando il suo spazio.",
    },
    {
      type: 'dirtyTrick',
      name: 'Sporco Trucco (Dirty Trick)',
      featRegex: /improved dirty trick/i,
      greaterRegex: /greater dirty trick/i,
      description: 'Acceca, scuote o rende infermo temporaneamente il bersaglio.',
    },
    {
      type: 'reposition',
      name: 'Riposizionare (Reposition)',
      featRegex: /improved reposition/i,
      greaterRegex: /greater reposition/i,
      description: "Sposta l'avversario in un altro quadretto vicino entro portata.",
    },
    {
      type: 'steal',
      name: 'Rubare (Steal)',
      featRegex: /improved steal/i,
      greaterRegex: /greater steal/i,
      description: "Sottrae rapidamente un oggetto non impugnato all'avversario.",
    },
  ]

  const maneuvers = {} as Record<CombatManeuverType, ManeuverDetail>

  for (const def of maneuverDefs) {
    const hasImproved = featNames.some((f) => def.featRegex.test(f))
    const hasGreater = featNames.some((f) => def.greaterRegex.test(f))

    let featBonus = 0
    let featApplied: string | undefined
    if (hasGreater) {
      featBonus = 4
      featApplied = `Greater ${def.type}`
    } else if (hasImproved) {
      featBonus = 2
      featApplied = `Improved ${def.type}`
    }

    const maneuverBreakdown = [...breakdownCmb]
    if (featBonus > 0 && featApplied) {
      maneuverBreakdown.push({ label: featApplied, value: featBonus })
    }

    const cmdBonus = hasGreater ? 4 : hasImproved ? 2 : 0

    maneuvers[def.type] = {
      type: def.type,
      name: def.name,
      bonus: baseCmb + featBonus,
      provokesAoO: !hasImproved && !hasGreater,
      breakdown: maneuverBreakdown,
      featApplied,
      description: def.description,
      cmdBonus: cmdBonus > 0 ? cmdBonus : undefined,
    }
  }

  return {
    cmb: baseCmb,
    cmd: baseCmd,
    maneuvers,
    breakdownCmb,
    breakdownCmd,
  }
}

/* -------------------------------------------------------------------------- */
/* Spell casting helpers                                                      */
/* -------------------------------------------------------------------------- */

/** Pathfinder 1e spell save DC: 10 + spell level + casting ability modifier. */
export function calcSpellDc(
  spellLevel: number,
  castingAbilityMod: number,
  schoolBonus = 0
): number {
  return 10 + spellLevel + castingAbilityMod + schoolBonus
}

/** Resolves the spellcasting ability key from a (possibly multi-class) class string. */
export function getCastingAbilityKey(characterClass: string): AbilityKey {
  const cls = characterClass.toLowerCase()
  if (/wizard|magus|witch|alchemist|investigator|arcanist|psychic/.test(cls)) return 'int'
  if (/sorcerer|bard|oracle|summoner|skald|bloodrager|paladin/.test(cls)) return 'cha'
  return 'wis'
}

/** Concentration check bonus: caster level + casting ability modifier + feats. */
export function calcConcentrationBonus(
  casterLevel: number,
  castingAbilityMod: number,
  featBonus = 0
): number {
  return casterLevel + castingAbilityMod + featBonus
}

/** Spell Focus / Greater Spell Focus DC bonus (+1 / +2) for a given school. */
export function getSpellFocusBonus(
  school: string,
  feats?: { id?: string; name: string }[] | null
): number {
  if (!school || !feats?.length) return 0
  const schoolLower = school.toLowerCase()
  let bonus = 0
  for (const f of feats) {
    const nameLower = f.name.toLowerCase()
    if (nameLower.includes('spell focus') && nameLower.includes(schoolLower)) {
      bonus = Math.max(bonus, nameLower.includes('greater') ? 2 : 1)
    }
  }
  return bonus
}

/* -------------------------------------------------------------------------- */
/* Buff <-> resource and buff <-> spell linkage                               */
/* -------------------------------------------------------------------------- */

const RESOURCE_KEYWORDS: { resource: RegExp; buff: RegExp }[] = [
  { resource: /ki/i, buff: /\bki\b|ki[- ]/i },
  { resource: /rage|bloodrage|ira/i, buff: /rage|bloodrage|ira/i },
  { resource: /arcane[- ]?pool/i, buff: /arcane[- ]?pool/i },
  { resource: /stunning/i, buff: /stunning/i },
  { resource: /judg/i, buff: /judg/i },
  { resource: /smite/i, buff: /smite/i },
  { resource: /wild[- ]?shape/i, buff: /wild[- ]?shape/i },
  { resource: /darkness/i, buff: /darkness/i },
  { resource: /bane/i, buff: /bane/i },
  { resource: /spells?[- ]?1|lvl 1/i, buff: /spell combat|spellstrike/i },
]

/** Resolves the daily resource that powers a buff, explicitly or by keyword. */
export function resolveBuffResource(
  buff: BuffToggle,
  dailyResources: DailyResource[]
): DailyResource | null {
  if (buff.resourceId) {
    const explicit = dailyResources.find((r) => r.id === buff.resourceId)
    if (explicit) return explicit
  }
  for (const rule of RESOURCE_KEYWORDS) {
    const resource = dailyResources.find((r) => rule.resource.test(`${r.id} ${r.name}`))
    if (resource && rule.buff.test(`${buff.id} ${buff.name}`)) return resource
  }
  return null
}

/** Finds the character buff that represents a spell, tolerant to naming variations. */
export function findMatchingBuffForSpell(
  spell: Spell,
  availableBuffs: BuffToggle[]
): BuffToggle | null {
  const clean = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '')
  const spellKey = clean(spell.name)
  const spellId = clean(spell.id)
  if (!spellKey && !spellId) return null

  const exact = availableBuffs.find((buff) => {
    if (buff.spellId === spell.id) return true
    const buffId = clean(buff.id)
    const buffName = clean(buff.name)
    return (
      (buffId && (buffId.includes(spellId) || spellId.includes(buffId))) ||
      (buffName && (buffName.includes(spellKey) || spellKey.includes(buffName)))
    )
  })
  if (exact) return exact

  const aliases: { spell: RegExp; buff: RegExp }[] = [
    { spell: /magearmor/i, buff: /magearmor/i },
    { spell: /shield/i, buff: /shield/i },
    { spell: /barkskin/i, buff: /barkskin/i },
    { spell: /bless/i, buff: /bless/i },
    { spell: /haste/i, buff: /haste/i },
    { spell: /heroism/i, buff: /heroism/i },
    { spell: /divinefavor/i, buff: /divinefavor/i },
    { spell: /resistenergy/i, buff: /resistenergy/i },
    { spell: /truestrike/i, buff: /truestrike/i },
  ]
  for (const alias of aliases) {
    if (!alias.spell.test(spellKey)) continue
    const match = availableBuffs.find((buff) => alias.buff.test(clean(buff.name)) || alias.buff.test(clean(buff.id)))
    if (match) return match
  }
  return null
}

/** Derives a tactical buff for a buff-style spell when no character buff exists. */
export function deriveBuffFromSpell(spell: Spell): BuffToggle {
  const key = spell.name.toLowerCase()
  const buff: BuffToggle = {
    id: `spell-buff-${spell.id}`,
    name: spell.name,
    active: true,
    attackMod: 0,
    damageMod: 0,
    acMod: 0,
    color: 'secondary',
    description: spell.description,
    duration: spell.duration,
    isCustom: true,
    spellId: spell.id,
  }

  if (/shield of faith/.test(key)) {
    buff.acMod = 2
  } else if (/shield|mage armor/.test(key)) {
    buff.acMod = 4
  } else if (/barkskin/.test(key)) {
    buff.acMod = 2
  } else if (/haste/.test(key)) {
    buff.attackMod = 1
    buff.acMod = 1
    buff.acType = 'dodge'
    buff.saveMod = { ref: 1 }
  } else if (/bless/.test(key)) {
    buff.attackMod = 1
    buff.saveMod = 1
  } else if (/prayer/.test(key)) {
    buff.attackMod = 1
    buff.damageMod = 1
    buff.saveMod = 1
  } else if (/good hope/.test(key)) {
    buff.attackMod = 2
    buff.damageMod = 2
    buff.saveMod = 2
  } else if (/heroism/.test(key)) {
    buff.attackMod = 2
    buff.saveMod = 2
  } else if (/divine favor/.test(key)) {
    const mod = Math.min(3, Math.max(1, Math.floor(spell.level || 1)))
    buff.attackMod = mod
    buff.damageMod = mod
  } else if (/greater magic weapon/.test(key)) {
    const mod = Math.min(5, Math.max(1, Math.floor(spell.level / 2) + 1))
    buff.attackMod = mod
    buff.damageMod = mod
  } else if (/magic weapon/.test(key)) {
    buff.attackMod = 1
    buff.damageMod = 1
  } else if (/protection from/.test(key)) {
    buff.acMod = 2
    buff.saveMod = 2
  } else if (/remove fear/.test(key)) {
    buff.saveMod = 4
  } else if (/resist energy/.test(key)) {
    buff.description = `${spell.description} (resistance active)`
  } else if (/true strike/.test(key)) {
    buff.attackMod = 20
  } else if (/bull'?s strength/.test(key)) {
    buff.abilityMods = { str: 4 }
  } else if (/cat'?s grace/.test(key)) {
    buff.abilityMods = { dex: 4 }
  } else if (/bear'?s endurance/.test(key)) {
    buff.abilityMods = { con: 4 }
  } else if (/fox'?s cunning/.test(key)) {
    buff.abilityMods = { int: 4 }
  } else if (/owl'?s wisdom/.test(key)) {
    buff.abilityMods = { wis: 4 }
  } else if (/eagle'?s splendor/.test(key)) {
    buff.abilityMods = { cha: 4 }
  } else if (/enlarge person/.test(key)) {
    buff.abilityMods = { str: 2 }
    buff.acMod = -1
    buff.attackMod = -1
  } else if (/reduce person/.test(key)) {
    buff.abilityMods = { dex: 2 }
    buff.acMod = 1
    buff.attackMod = 1
  } else if (/righteous might/.test(key)) {
    buff.abilityMods = { str: 4, con: 2 }
    buff.acMod = 2
  } else if (/resistance/.test(key)) {
    buff.saveMod = 1
  }

  return buff
}

/** True when a spell can be represented as a persistent tactical buff. */
export function isSpellBuffCandidate(spell: Spell): boolean {
  if (spell.damageDice && /instantaneous/i.test(spell.duration)) return false
  if (/instantaneous/i.test(spell.duration)) return false
  if (/permanent/i.test(spell.duration)) return true
  return Boolean(spell.duration)
}

/**
 * Helper to compute detailed component breakdowns for AC categories with bonus type filtering.
 */
export function calcDetailedAcBreakdowns(
  baseAc: ArmorClass,
  effectiveDexMod: number,
  conditions: ConditionType[],
  activeBuffs: BuffToggle[],
  options?: ArmorClassOptions
): {
  totalBreakdown: { label: string; value: number }[]
  touchBreakdown: { label: string; value: number }[]
  flatFootedBreakdown: { label: string; value: number }[]
} {
  const losesDex =
    conditions.includes('blinded') ||
    conditions.includes('stunned') ||
    conditions.includes('paralyzed')

  const retainsDexOnFlatFooted = Boolean(options?.hasUncannyDodge && !losesDex)

  // 1. Total AC Breakdown
  const totalBreakdown: { label: string; value: number }[] = [
    { label: 'Base', value: 10 },
  ]
  if (baseAc.armorBonus > 0) totalBreakdown.push({ label: 'Armor', value: baseAc.armorBonus })
  if (baseAc.shieldBonus > 0) totalBreakdown.push({ label: 'Shield', value: baseAc.shieldBonus })
  if (losesDex) {
    if (effectiveDexMod > 0) {
      totalBreakdown.push({ label: 'DEX (Lost)', value: 0 })
    } else if (effectiveDexMod < 0) {
      totalBreakdown.push({ label: 'DEX Mod', value: effectiveDexMod })
    }
  } else if (effectiveDexMod !== 0) {
    totalBreakdown.push({ label: 'DEX Mod', value: effectiveDexMod })
  }
  if (baseAc.naturalArmor > 0) totalBreakdown.push({ label: 'Natural Armor', value: baseAc.naturalArmor })
  if (baseAc.deflection > 0) totalBreakdown.push({ label: 'Deflection', value: baseAc.deflection })
  if (baseAc.misc !== 0) totalBreakdown.push({ label: 'Misc', value: baseAc.misc })
  if (conditions.includes('blinded')) totalBreakdown.push({ label: 'Blinded', value: -2 })
  if (conditions.includes('stunned')) totalBreakdown.push({ label: 'Stunned', value: -2 })
  for (const buff of activeBuffs) {
    if (!buff.acMod) continue
    const acType = classifyAcBonusType(buff)
    if (acType === 'dodge' && losesDex && buff.acMod > 0) {
      continue
    }
    totalBreakdown.push({ label: buff.name, value: buff.acMod })
  }

  // 2. Touch AC Breakdown
  const touchBreakdown: { label: string; value: number }[] = [
    { label: 'Base', value: 10 },
  ]
  if (losesDex) {
    if (effectiveDexMod < 0) touchBreakdown.push({ label: 'DEX Mod', value: effectiveDexMod })
  } else if (effectiveDexMod !== 0) {
    touchBreakdown.push({ label: 'DEX Mod', value: effectiveDexMod })
  }
  if (baseAc.deflection > 0) touchBreakdown.push({ label: 'Deflection', value: baseAc.deflection })
  if (baseAc.misc !== 0) touchBreakdown.push({ label: 'Misc', value: baseAc.misc })
  if (conditions.includes('blinded')) touchBreakdown.push({ label: 'Blinded', value: -2 })
  if (conditions.includes('stunned')) touchBreakdown.push({ label: 'Stunned', value: -2 })
  for (const buff of activeBuffs) {
    if (!buff.acMod) continue
    const acType = classifyAcBonusType(buff)
    // Natural, Armor, and Shield bonuses do NOT apply to Touch AC
    if (acType === 'natural' || acType === 'armor' || acType === 'shield') continue
    if (acType === 'dodge' && losesDex && buff.acMod > 0) continue
    touchBreakdown.push({ label: buff.name, value: buff.acMod })
  }

  // 3. Flat-Footed AC Breakdown
  const flatFootedBreakdown: { label: string; value: number }[] = [
    { label: 'Base', value: 10 },
  ]
  if (baseAc.armorBonus > 0) flatFootedBreakdown.push({ label: 'Armor', value: baseAc.armorBonus })
  if (baseAc.shieldBonus > 0) flatFootedBreakdown.push({ label: 'Shield', value: baseAc.shieldBonus })
  if (effectiveDexMod < 0) {
    flatFootedBreakdown.push({ label: 'DEX Penalty', value: effectiveDexMod })
  } else if (retainsDexOnFlatFooted && effectiveDexMod > 0) {
    flatFootedBreakdown.push({ label: 'DEX (Uncanny Dodge)', value: effectiveDexMod })
  }
  if (baseAc.naturalArmor > 0) flatFootedBreakdown.push({ label: 'Natural Armor', value: baseAc.naturalArmor })
  if (baseAc.deflection > 0) flatFootedBreakdown.push({ label: 'Deflection', value: baseAc.deflection })
  if (baseAc.misc !== 0) flatFootedBreakdown.push({ label: 'Misc', value: baseAc.misc })
  if (conditions.includes('blinded')) flatFootedBreakdown.push({ label: 'Blinded', value: -2 })
  if (conditions.includes('stunned')) flatFootedBreakdown.push({ label: 'Stunned', value: -2 })
  for (const buff of activeBuffs) {
    if (!buff.acMod) continue
    const acType = classifyAcBonusType(buff)
    if (acType === 'dodge') {
      if (retainsDexOnFlatFooted) {
        flatFootedBreakdown.push({ label: `${buff.name} (Uncanny Dodge)`, value: buff.acMod })
      }
      continue
    }
    flatFootedBreakdown.push({ label: buff.name, value: buff.acMod })
  }

  return { totalBreakdown, touchBreakdown, flatFootedBreakdown }
}

/**
 * Resolves effective base armor class for polymorph/wild shape transformations.
 * Melds non-Wild armor and shields (zeroing armorBonus, shieldBonus, spellFailureChance,
 * and armorCheckPenalty) before applying beast shape size and natural armor bonuses.
 */
export function resolveEffectiveArmorBase(
  baseAc: ArmorClass,
  params: WildShapeAcParams
): ArmorClass {
  const isActive = Boolean(params.active ?? params.wildShapeActive ?? false)
  if (!isActive) {
    return baseAc
  }

  const retainsArmor = Boolean(params.retainsArmor || params.isWildArmor || params.hasWildArmor)
  const retainsShield = Boolean(params.isWildShield || params.retainsShield || params.hasWildShield)

  const armorBonus = retainsArmor ? baseAc.armorBonus : 0
  const shieldBonus = retainsShield ? baseAc.shieldBonus : 0

  let spellFailureChance = 0
  let armorCheckPenalty = 0

  if (retainsArmor && retainsShield) {
    spellFailureChance = baseAc.spellFailureChance
    armorCheckPenalty = baseAc.armorCheckPenalty ?? 0
  } else if (retainsShield && !retainsArmor) {
    if (params.shieldSpellFailureChance !== undefined) {
      spellFailureChance = params.shieldSpellFailureChance
    } else if (baseAc.shieldBonus > 0) {
      const defaultShieldAsf = baseAc.shieldBonus >= 4 ? 50 : baseAc.shieldBonus === 2 ? 15 : 5
      spellFailureChance = Math.min(baseAc.spellFailureChance, defaultShieldAsf)
    } else {
      spellFailureChance = 0
    }

    if (params.shieldArmorCheckPenalty !== undefined) {
      armorCheckPenalty = params.shieldArmorCheckPenalty
    } else if (baseAc.shieldBonus > 0) {
      const defaultShieldAcp = baseAc.shieldBonus >= 4 ? -10 : baseAc.shieldBonus === 2 ? -2 : -1
      armorCheckPenalty = Math.max(baseAc.armorCheckPenalty ?? 0, defaultShieldAcp)
    } else {
      armorCheckPenalty = 0
    }
  } else if (retainsArmor && !retainsShield) {
    if (params.armorSpellFailureChance !== undefined) {
      spellFailureChance = params.armorSpellFailureChance
    } else if (baseAc.shieldBonus > 0) {
      const defaultShieldAsf = baseAc.shieldBonus >= 4 ? 50 : baseAc.shieldBonus === 2 ? 15 : 5
      spellFailureChance = Math.max(0, baseAc.spellFailureChance - defaultShieldAsf)
    } else {
      spellFailureChance = baseAc.spellFailureChance
    }

    if (params.armorArmorCheckPenalty !== undefined) {
      armorCheckPenalty = params.armorArmorCheckPenalty
    } else if (baseAc.shieldBonus > 0) {
      const defaultShieldAcp = baseAc.shieldBonus >= 4 ? -10 : baseAc.shieldBonus === 2 ? -2 : -1
      armorCheckPenalty = Math.min(0, (baseAc.armorCheckPenalty ?? 0) - defaultShieldAcp)
    } else {
      armorCheckPenalty = baseAc.armorCheckPenalty ?? 0
    }
  }

  const formNat = params.naturalArmorBonus ?? params.formNaturalArmor ?? 0
  const naturalArmor = (baseAc.naturalArmor || 0) + formNat

  const normalizedSize = (params.formSize ?? '').toLowerCase()
  const formSizeBonus = params.sizeBonus ?? (normalizedSize === 'small' ? 1 : 0)

  const dexBonus = baseAc.dexBonus ?? 0
  const deflection = baseAc.deflection ?? 0
  const misc = (baseAc.misc ?? 0) + formSizeBonus

  const total = 10 + armorBonus + shieldBonus + dexBonus + naturalArmor + deflection + misc
  const touch = 10 + dexBonus + deflection + misc
  const flatFooted = 10 + armorBonus + shieldBonus + naturalArmor + deflection + misc + (dexBonus < 0 ? dexBonus : 0)

  return {
    ...baseAc,
    total,
    touch,
    flatFooted,
    armorBonus,
    shieldBonus,
    dexBonus,
    naturalArmor,
    deflection,
    misc,
    spellFailureChance,
    armorCheckPenalty,
  }
}

/**
 * Calculates effective maximum hit points when Constitution modifier shifts (e.g. Bloodrage).
 * In PF1e, every +1 CON mod grants +1 HP per level (Hit Die).
 */
export function calcEffectiveMaxHp(
  baseMaxHp: number,
  level: number,
  baseConMod: number,
  effectiveConMod: number
): number {
  const delta = effectiveConMod - baseConMod
  return Math.max(1, baseMaxHp + delta * Math.max(1, level))
}

/**
 * Evaluates whether exiting Bloodrage (or rage) will result in unconsciousness, dying,
 * or immediate character death ("Sudden Barbarian Death Syndrome").
 */
export function checkBloodrageExitSafety(
  currentHp: number,
  level: number,
  rageConBonus = 4,
  baseConScore = 10
): BloodrageExitSafety {
  const conModGain = Math.floor(rageConBonus / 2)
  const hpLossOnExit = conModGain * Math.max(1, level)
  const hpAfterExit = currentHp - hpLossOnExit

  const isInstantDeath = hpAfterExit <= -baseConScore
  const isUnconscious = hpAfterExit <= 0

  if (isInstantDeath) {
    return {
      hpAfterExit,
      projectedHp: hpAfterExit,
      isLethal: true,
      isInstantDeath: true,
      isUnconscious: true,
      severity: 'danger',
      message: `ALLERTA MORTALE: Uscire dall'ira ridurrà gli HP a ${hpAfterExit} (morte immediata a -${baseConScore} CON)!`,
    }
  }

  if (isUnconscious) {
    return {
      hpAfterExit,
      projectedHp: hpAfterExit,
      isLethal: true,
      isInstantDeath: false,
      isUnconscious: true,
      severity: 'danger',
      message: `PERICOLO: Uscire dall'ira ridurrà gli HP a ${hpAfterExit} (${hpAfterExit === 0 ? 'inabile' : 'morente'})!`,
    }
  }

  return {
    hpAfterExit,
    projectedHp: hpAfterExit,
    isLethal: false,
    isInstantDeath: false,
    isUnconscious: false,
    severity: 'none',
  }
}

/**
 * Alias supporting evaluateBloodrageExitRisk(currentHp, conScore, level, rageConBonus)
 */
export function evaluateBloodrageExitRisk(
  currentHp: number,
  baseConScore = 10,
  level = 4,
  rageConBonus = 4
): BloodrageExitSafety {
  return checkBloodrageExitSafety(currentHp, level, rageConBonus, baseConScore)
}
