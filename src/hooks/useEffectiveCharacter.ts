import { useMemo } from 'react'
import type { FullCharacter } from '../store/useCharacterStore'
import type { SessionState } from '../types/session'
import {
  computeEffectiveCharacter,
  type EffectiveCharacterSnapshot,
} from '../lib/effective-character'

export function useEffectiveCharacter(
  char: FullCharacter | null | undefined,
  session: SessionState | null | undefined
): EffectiveCharacterSnapshot | null {
  return useMemo(() => {
    if (!char) return null
    return computeEffectiveCharacter(char, session)
  }, [char, session])
}
