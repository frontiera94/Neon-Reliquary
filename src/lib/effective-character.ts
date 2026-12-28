import type { FullCharacter } from '../store/useCharacterStore'
import type { BuffToggle, ConditionType } from '../types/combat'
import type { SessionState } from '../types/session'
import {
  calcEffectiveAbilities,
  calcEffectiveArmorClass,
  calcEffectiveSaves,
  calcDetailedAcBreakdowns,
  calcEffectiveMaxHp,
  type EffectiveAbilities,
  type EffectiveArmorClass,
  type EffectiveSaves,
} from './stat-calc'
import { abilityMod } from './dice-engine'
import { getWildShapeView, calcSpellstrikeAttackBonus, type WildShapeView } from './class-combat'
import { getCharacterClassFlags, type CharacterClassFlags } from './class-flags'

export interface EffectiveCharacterSnapshot {
  classFlags: CharacterClassFlags
  conditions: ConditionType[]
  allBuffs: BuffToggle[]
  activeBuffIds: string[]
  activeBuffs: BuffToggle[]
  virtualMechanicsBuffs: BuffToggle[]
  wildShapeView: WildShapeView
  effectiveAbilities: EffectiveAbilities
  baseDexMod: number
  effDexMod: number
  baseConMod: number
  effConMod: number
  effectiveMaxHp: number
  acOptions: { hasUncannyDodge: boolean }
  effectiveAc: EffectiveArmorClass
  detailedAc: ReturnType<typeof calcDetailedAcBreakdowns>
  effectiveSaves: EffectiveSaves
}

/**
 * Builds virtual BuffToggle entries derived from active class mechanics
 * (Magus spell combat/spellstrike, Monk Ki toggles) so HUD, Status, and
 * Combat always compute identical AC, attack, and save bonuses.
 */
export function buildVirtualMechanicsBuffs(
  char: FullCharacter,
  session: SessionState | null | undefined,
  classFlags: CharacterClassFlags
): BuffToggle[] {
  if (!session) return []
  const virtuals: BuffToggle[] = []

  const magusSacrifice = session.classMechanics?.magus?.defensiveCastingSacrifice ?? 0
  if (session.classMechanics?.magus?.spellCombatActive && magusSacrifice > 0) {
    virtuals.push({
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
    virtuals.push({
      id: 'magus-metal-bonus',
      name: 'Shocking Grasp (vs Metal)',
      active: true,
      attackMod: metalBonus,
      damageMod: 0,
      acMod: 0,
      meleeOnly: true,
    })
  }

  if (classFlags.isMagus && !char.buffs.some((b) => b.id === 'spell-combat')) {
    virtuals.push({
      id: 'spell-combat',
      name: 'Spell Combat (-2 TxC)',
      active: Boolean(session.classMechanics?.magus?.spellCombatActive),
      attackMod: -2,
      damageMod: 0,
      acMod: 0,
      color: 'secondary',
    })
  }

  if (classFlags.isMonk) {
    const monkMech = session.classMechanics?.monk
    const kiExtraActive = Boolean(monkMech?.kiExtraAttackActive ?? monkMech?.kiExtraAttack)
    const kiDefRounds = monkMech?.kiDefenseRounds ?? monkMech?.kiDefenseRoundsLeft ?? 0
    const kiSpdRounds = monkMech?.kiSpeedRounds ?? monkMech?.kiSpeedRoundsLeft ?? 0
    const monkFlurryWeapon = char.weapons?.find(
      (w) => /unarmed|colpo senz'armi/i.test(w.name) || w.tags?.includes('Flurry of Blows')
    )
    const monkFlurryBonus = monkFlurryWeapon?.attackBonus?.[0] ?? 10
    const monkFlurryLabel = `+${monkFlurryBonus}/+${monkFlurryBonus}/+${monkFlurryBonus}`

    virtuals.push({
      id: 'ki-extra-flurry',
      name: `Ki Extra Flurry (${monkFlurryLabel})`,
      active: kiExtraActive,
      attackMod: 0,
      damageMod: 0,
      acMod: 0,
      duration: '1 round',
      color: 'secondary',
    })
    virtuals.push({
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
    virtuals.push({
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

  return virtuals
}

/**
 * Single source of truth for effective PF1e character stats derived from
 * base character data, active session conditions, buffs, wild shape, and
 * active class mechanics.
 */
export function computeEffectiveCharacter(
  char: FullCharacter,
  session: SessionState | null | undefined
): EffectiveCharacterSnapshot {
  const classFlags = getCharacterClassFlags(char)
  const conditions = session?.conditions ?? []
  const virtualMechanicsBuffs = buildVirtualMechanicsBuffs(char, session, classFlags)

  const activeIdSet = new Set(session?.activeBuffIds ?? [])
  for (const vb of virtualMechanicsBuffs) {
    if (vb.active) activeIdSet.add(vb.id)
  }
  const activeBuffIds = Array.from(activeIdSet)

  const combinedBuffs = [...char.buffs, ...(session?.customBuffs ?? []), ...virtualMechanicsBuffs]
  const seen = new Set<string>()
  const allBuffs: BuffToggle[] = []
  for (const b of combinedBuffs) {
    if (!seen.has(b.id)) {
      seen.add(b.id)
      allBuffs.push(b)
    }
  }

  const activeBuffs = allBuffs.filter((b) => activeIdSet.has(b.id))
  const wildShapeView = getWildShapeView(char, session?.classMechanics)
  const effectiveAbilities = calcEffectiveAbilities(wildShapeView.abilities, conditions, activeBuffs)

  const baseDexMod = abilityMod(char.abilities.dex)
  const effDexMod = effectiveAbilities.mods.dex
  const baseConMod = abilityMod(char.abilities.con)
  const effConMod = effectiveAbilities.mods.con
  const effectiveMaxHp = calcEffectiveMaxHp(char.maxHp ?? 1, char.level ?? 1, baseConMod, effConMod)

  const acOptions = { hasUncannyDodge: classFlags.hasUncannyDodge }
  const effectiveAc = calcEffectiveArmorClass(
    wildShapeView.armorClass,
    baseDexMod,
    effDexMod,
    conditions,
    activeBuffs,
    acOptions
  )
  const detailedAc = calcDetailedAcBreakdowns(
    wildShapeView.armorClass,
    effDexMod,
    conditions,
    activeBuffs,
    acOptions
  )
  const effectiveSaves = calcEffectiveSaves(
    char.savingThrows,
    char.abilities,
    effectiveAbilities,
    conditions,
    activeBuffs
  )

  return {
    classFlags,
    conditions,
    allBuffs,
    activeBuffIds,
    activeBuffs,
    virtualMechanicsBuffs,
    wildShapeView,
    effectiveAbilities,
    baseDexMod,
    effDexMod,
    baseConMod,
    effConMod,
    effectiveMaxHp,
    acOptions,
    effectiveAc,
    detailedAc,
    effectiveSaves,
  }
}
