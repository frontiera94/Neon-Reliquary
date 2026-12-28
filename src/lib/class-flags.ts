import type { FullCharacter } from '../store/useCharacterStore'

export interface CharacterClassFlags {
  isDruid: boolean
  isMagus: boolean
  isBloodrager: boolean
  isWitch: boolean
  isMonk: boolean
  isRogue: boolean
  hasUncannyDodge: boolean
  hasNaturalSpell: boolean
}

/**
 * Resolves class/archetype flags from character class name (with legacy
 * campaign character-ID fallbacks kept centralized here instead of duplicated
 * across pages and components).
 */
export function getCharacterClassFlags(
  char: Pick<FullCharacter, 'id' | 'class' | 'feats' | 'classAbilities'>
): CharacterClassFlags {
  const cls = char.class ?? ''
  return {
    isDruid: char.id === 'noorie' || /druid/i.test(cls),
    isMagus: char.id === 'shotrix-blackburn' || /magus/i.test(cls),
    isBloodrager: char.id === 'knam' || /bloodrager/i.test(cls),
    isWitch: char.id === 'mazikeen-noctis' || /witch/i.test(cls),
    isMonk: char.id === 'agelmund' || /monk/i.test(cls),
    isRogue: char.id === 'mariano-cardamomo' || /rogue/i.test(cls),
    hasUncannyDodge: Boolean(
      char.classAbilities?.some((a) => /uncanny dodge/i.test(a.name)) ||
      char.feats?.some((f) => /uncanny dodge/i.test(f.name))
    ),
    hasNaturalSpell: Boolean(
      char.feats?.some((f) => /natural spell/i.test(f.name)) ||
      char.classAbilities?.some((a) => /natural spell/i.test(a.name))
    ),
  }
}
