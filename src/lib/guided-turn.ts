/**
 * src/lib/guided-turn.ts
 * Pure Pathfinder 1e rules & calculation helpers powering the Guided Turn Playbook.
 */

import type { FullCharacter } from '../store/useCharacterStore'
import type { SessionState } from '../types/session'
import type { AbilityKey, EffectiveAbilities } from './stat-calc'
import { getCastingAbilityKey } from './stat-calc'
import { SPELLSTRIKE_SPELLS, type SpellstrikeSpellDef } from './class-combat'

export type GuidedArchetype =
  | 'magus'
  | 'monk'
  | 'bloodrager'
  | 'rogue'
  | 'witch'
  | 'druid'
  | 'generic'

export interface GuidedSpellstrikeOption {
  id: string
  name: string
  level: number
  damageDice: string
  damageBonus: number
  damageType: string
  isCantrip: boolean
  hasMetalBonus: boolean
  spellResistance: boolean
  preparedTotal: number
  preparedSpent: number
  preparedRemaining: number
  defensiveDc: number
  noteIt?: string
  noteEn?: string
}

export interface ConcentrationBreakdown {
  total: number
  casterLevel: number
  castingAbility: AbilityKey
  castingMod: number
  combatCastingBonus: number
  traitBonus: number
  sacrificeBonus: number
  breakdown: { label: string; value: number }[]
}

/**
 * Resolves which signature guided-turn routine a character uses.
 */
export function resolveGuidedArchetype(char: FullCharacter): GuidedArchetype {
  const id = char.id.toLowerCase()
  const cls = char.class.toLowerCase()
  if (id === 'shotrix-blackburn' || /magus/.test(cls)) return 'magus'
  if (id === 'agelmund' || /monk/.test(cls)) return 'monk'
  if (id === 'knam' || /bloodrager/.test(cls)) return 'bloodrager'
  if (id === 'mariano-cardamomo' || /rogue/.test(cls)) return 'rogue'
  if (id === 'mazikeen-noctis' || /witch/.test(cls)) return 'witch'
  if (id === 'noorie' || /druid/.test(cls)) return 'druid'
  return 'generic'
}

/**
 * PF1e Defensive Casting DC: 15 + 2 × spell level.
 * Cantrips (level 0) = DC 15; 1st-level = DC 17; 2nd-level = DC 19.
 */
export function calcDefensiveCastingDc(spellLevel: number): number {
  return 15 + 2 * Math.max(0, spellLevel)
}

/**
 * Detects a concentration trait bonus (e.g. Focused Mind / Desperate Focus +2 Trait)
 * documented on the character's feats or class abilities.
 */
export function detectConcentrationTraitBonus(char: FullCharacter): number {
  const texts = [
    ...(char.feats ?? []).map((f) => `${f.name} ${f.shortDesc} ${f.fullDesc}`),
    ...(char.classAbilities ?? []).map((a) => `${a.name} ${a.description}`),
  ]
  for (const text of texts) {
    const traitMatch = text.match(/\+\s*(\d+)\s*(?:trait\b|tratto\b)[^.]*concentrat/i)
    if (traitMatch) return parseInt(traitMatch[1], 10)
    const reverseMatch = text.match(/concentrat[^.]*\+\s*(\d+)\s*(?:trait\b|tratto\b)/i)
    if (reverseMatch) return parseInt(reverseMatch[1], 10)
  }
  return 0
}

/**
 * Computes the character's full Concentration check bonus and breakdown,
 * including CL, casting ability modifier, Combat Casting (+4 when defensive),
 * concentration traits (e.g. Shotrix's +2 Trait), and Magus defensive sacrifice (+0..+4).
 */
export function calcCharacterConcentration(
  char: FullCharacter,
  effectiveAbilities: EffectiveAbilities,
  options: { isDefensive?: boolean; sacrifice?: number; isIt?: boolean } = {}
): ConcentrationBreakdown {
  const { isDefensive = true, sacrifice = 0, isIt = false } = options
  const casterLevel = Math.max(1, char.level ?? 1)
  const castingAbility = getCastingAbilityKey(char.class)
  const castingMod = effectiveAbilities.mods[castingAbility] ?? 0
  const hasCombatCasting = Boolean(char.feats?.some((f) => /combat casting/i.test(f.name)))
  const combatCastingBonus = isDefensive && hasCombatCasting ? 4 : 0
  const traitBonus = detectConcentrationTraitBonus(char)
  const sacrificeBonus = isDefensive ? Math.max(0, Math.min(4, sacrifice)) : 0

  const breakdown: { label: string; value: number }[] = [
    { label: isIt ? 'Livello Incantatore' : 'Caster Level', value: casterLevel },
    { label: `${castingAbility.toUpperCase()} Mod`, value: castingMod },
  ]
  if (traitBonus > 0) {
    breakdown.push({ label: isIt ? 'Tratto Concentrazione' : 'Concentration Trait', value: traitBonus })
  }
  if (combatCastingBonus > 0) {
    breakdown.push({ label: 'Combat Casting', value: combatCastingBonus })
  }
  if (sacrificeBonus > 0) {
    breakdown.push({ label: isIt ? 'Sacrificio Spell Combat' : 'Spell Combat Sacrifice', value: sacrificeBonus })
  }

  const total = casterLevel + castingMod + traitBonus + combatCastingBonus + sacrificeBonus

  return {
    total,
    casterLevel,
    castingAbility,
    castingMod,
    combatCastingBonus,
    traitBonus,
    sacrificeBonus,
    breakdown,
  }
}

/**
 * Builds the list of Spellstrike-eligible spells for a Magus, including
 * touch damage spells (Shocking Grasp, Frostbite, Chill Touch) and Arcane Mark (cantrip).
 */
export function getMagusSpellstrikeOptions(
  char: FullCharacter,
  session: SessionState
): GuidedSpellstrikeOption[] {
  const cl = Math.max(1, char.level ?? 1)
  const options: GuidedSpellstrikeOption[] = []

  const knownTouchIds = Object.keys(SPELLSTRIKE_SPELLS)
  for (const id of knownTouchIds) {
    const def: SpellstrikeSpellDef = SPELLSTRIKE_SPELLS[id]
    const sheetSpell = char.spells?.find((s) => s.id === id)
    const diceCount = def.dicePerCasterLevel ? Math.max(1, Math.min(def.maxDice, cl)) : def.maxDice
    const preparedTotal = session.preparedSpells?.[id] ?? 0
    const preparedSpent = session.spentPreparedSpells?.[id] ?? 0
    const preparedRemaining = Math.max(0, preparedTotal - preparedSpent)
    const damageBonus = id === 'frostbite' ? (sheetSpell?.damageBonus ?? cl) : (sheetSpell?.damageBonus ?? 0)

    options.push({
      id,
      name: sheetSpell?.name ?? def.name,
      level: sheetSpell?.level ?? def.level,
      damageDice: `${diceCount}d${def.dieSides}`,
      damageBonus,
      damageType: def.damageType,
      isCantrip: false,
      hasMetalBonus: def.metalBonus,
      spellResistance: sheetSpell?.spellResistance ?? true,
      preparedTotal,
      preparedSpent,
      preparedRemaining,
      defensiveDc: calcDefensiveCastingDc(sheetSpell?.level ?? def.level),
      noteIt:
        id === 'shocking-grasp'
          ? '+3 TxC contro armature o armi di metallo.'
          : id === 'frostbite'
          ? `Danni non letali + Affaticato (${cl} cariche).`
          : id === 'chill-touch'
          ? `1 danno FOR (Tempra CD ${10 + 1 + Math.floor((char.abilities.int - 10) / 2)} nega) · ${cl} cariche.`
          : undefined,
      noteEn:
        id === 'shocking-grasp'
          ? '+3 attack vs metal armor or weapons.'
          : id === 'frostbite'
          ? `Nonlethal damage + Fatigued (${cl} charges).`
          : id === 'chill-touch'
          ? `1 STR damage (Fort DC ${10 + 1 + Math.floor((char.abilities.int - 10) / 2)} negates) · ${cl} charges.`
          : undefined,
    })
  }

  // Arcane Mark cantrip (free extra melee attack via Spellstrike without spending a slot)
  const arcaneMark = char.spells?.find((s) => s.id === 'arcane-mark' || /arcane mark/i.test(s.name))
  if (arcaneMark) {
    options.push({
      id: arcaneMark.id,
      name: arcaneMark.name,
      level: 0,
      damageDice: '',
      damageBonus: 0,
      damageType: 'utility',
      isCantrip: true,
      hasMetalBonus: false,
      spellResistance: false,
      preparedTotal: 1,
      preparedSpent: 0,
      preparedRemaining: 1,
      defensiveDc: calcDefensiveCastingDc(0),
      noteIt: 'Trucchetto infinito: genera un attacco extra gratuito con Spellstrike senza consumare slot.',
      noteEn: 'At-will cantrip: grants a free extra Spellstrike melee attack without spending a slot.',
    })
  }

  return options
}

/**
 * Evaluates a d20 check result against a known DC.
 */
export function evaluateCheckOutcome(total: number, dc: number): 'pass' | 'fail' {
  return total >= dc ? 'pass' : 'fail'
}

/**
 * Formats a signed modifier (e.g. +5, -2, +0).
 */
export function formatSigned(value: number): string {
  return value >= 0 ? `+${value}` : `${value}`
}
