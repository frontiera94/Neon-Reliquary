import type { FullCharacter } from '../../../store/useCharacterStore'
import type { AbilityScore } from '../../../types/character'

export interface ClassMechanicsEffectiveAbilities {
  scores: AbilityScore | Record<string, number>
  mods: AbilityScore | Record<string, number>
}

export interface ClassMechanicsBaseCardProps {
  char: FullCharacter
  effectiveAbilities: ClassMechanicsEffectiveAbilities
  isIt: boolean
}
