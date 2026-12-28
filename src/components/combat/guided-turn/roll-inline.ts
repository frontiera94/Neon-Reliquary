import { rollDice } from '../../../lib/dice-engine'
import { useDiceStore } from '../../../store/useDiceStore'
import type { DiceRoll, RollResult } from '../../../types/dice'

/**
 * Rolls a dice check inline using the CSPRNG dice engine and logs it into
 * useDiceStore.history (visible in DiceRollLog) without opening the blocking overlay.
 */
export function rollInlineAndLog(roll: DiceRoll): RollResult {
  const result = rollDice(roll)
  useDiceStore.getState().setResult(result)
  return result
}
