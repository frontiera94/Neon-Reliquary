import { describe, it, expect } from 'vitest'
import shotrixData from '../data/shotrix-blackburn.json'
import agelmundData from '../data/agelmund.json'
import knamData from '../data/knam.json'
import marianoData from '../data/mariano-cardamomo.json'
import mazikeenData from '../data/mazikeen-noctis.json'
import noorieData from '../data/noorie.json'
import kaelenData from '../data/sample-kaelen.json'
import type { FullCharacter } from '../store/useCharacterStore'
import type { SessionState } from '../types/session'
import { calcEffectiveAbilities } from './stat-calc'
import {
  resolveGuidedArchetype,
  calcDefensiveCastingDc,
  detectConcentrationTraitBonus,
  calcCharacterConcentration,
  getMagusSpellstrikeOptions,
  evaluateCheckOutcome,
} from './guided-turn'

const shotrix = shotrixData as unknown as FullCharacter
const agelmund = agelmundData as unknown as FullCharacter
const knam = knamData as unknown as FullCharacter
const mariano = marianoData as unknown as FullCharacter
const mazikeen = mazikeenData as unknown as FullCharacter
const noorie = noorieData as unknown as FullCharacter
const kaelen = kaelenData as unknown as FullCharacter

const baseSession = (characterId: string): SessionState => ({
  characterId,
  currentHp: 40,
  tempHp: 0,
  nonlethalDamage: 0,
  spentResources: {},
  spentSpellSlots: {},
  spentPreparedSpells: {},
  preparedSpells: {},
  preparedSpellIds: [],
  activeBuffIds: [],
  conditions: [],
  ammo: {},
  activeSummon: null,
  itemQuantities: {},
  coins: { gp: 0, sp: 0, cp: 0 },
  currentRound: 1,
})

describe('guided-turn pure engine', () => {
  it('resolves all 6 party archetypes and generic fallback', () => {
    expect(resolveGuidedArchetype(shotrix)).toBe('magus')
    expect(resolveGuidedArchetype(agelmund)).toBe('monk')
    expect(resolveGuidedArchetype(knam)).toBe('bloodrager')
    expect(resolveGuidedArchetype(mariano)).toBe('rogue')
    expect(resolveGuidedArchetype(mazikeen)).toBe('witch')
    expect(resolveGuidedArchetype(noorie)).toBe('druid')
    expect(resolveGuidedArchetype(kaelen)).toBe('rogue')
    expect(resolveGuidedArchetype({ ...kaelen, id: 'custom-fighter', class: 'Fighter' })).toBe('generic')
  })

  it('computes PF1e defensive casting DC as 15 + 2 × spell level', () => {
    expect(calcDefensiveCastingDc(0)).toBe(15)
    expect(calcDefensiveCastingDc(1)).toBe(17)
    expect(calcDefensiveCastingDc(2)).toBe(19)
    expect(calcDefensiveCastingDc(3)).toBe(21)
  })

  it('computes Shotrix defensive concentration (+15 base, +19 with max sacrifice)', () => {
    const eff = calcEffectiveAbilities(shotrix.abilities, [], [])
    expect(detectConcentrationTraitBonus(shotrix)).toBe(2)

    const concBase = calcCharacterConcentration(shotrix, eff, { isDefensive: true, sacrifice: 0 })
    // CL 5 + INT 4 + Trait 2 + Combat Casting 4 = 15
    expect(concBase.total).toBe(15)
    expect(concBase.combatCastingBonus).toBe(4)
    expect(concBase.traitBonus).toBe(2)

    const concMax = calcCharacterConcentration(shotrix, eff, { isDefensive: true, sacrifice: 4 })
    expect(concMax.total).toBe(19)
  })

  it('computes Noorie defensive concentration (+14 = CL 5 + WIS 5 + Combat Casting 4)', () => {
    const eff = calcEffectiveAbilities(noorie.abilities, [], [])
    const conc = calcCharacterConcentration(noorie, eff, { isDefensive: true })
    expect(conc.total).toBe(14)
    expect(conc.castingAbility).toBe('wis')
  })

  it('builds Magus Spellstrike options including prepared counts and Arcane Mark cantrip', () => {
    const sess = {
      ...baseSession(shotrix.id),
      preparedSpells: { 'shocking-grasp': 2 },
      spentPreparedSpells: { 'shocking-grasp': 1 },
    }
    const opts = getMagusSpellstrikeOptions(shotrix, sess)
    const sg = opts.find((o) => o.id === 'shocking-grasp')
    const am = opts.find((o) => o.id === 'arcane-mark')

    expect(sg).toBeDefined()
    expect(sg?.damageDice).toBe('5d6')
    expect(sg?.preparedTotal).toBe(2)
    expect(sg?.preparedRemaining).toBe(1)
    expect(sg?.defensiveDc).toBe(17)
    expect(sg?.hasMetalBonus).toBe(true)

    expect(am).toBeDefined()
    expect(am?.isCantrip).toBe(true)
    expect(am?.defensiveDc).toBe(15)
  })

  it('evaluates check outcomes cleanly against DC', () => {
    expect(evaluateCheckOutcome(17, 17)).toBe('pass')
    expect(evaluateCheckOutcome(16, 17)).toBe('fail')
  })
})
