// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import shotrixData from '../../../data/shotrix-blackburn.json'
import agelmundData from '../../../data/agelmund.json'
import knamData from '../../../data/knam.json'
import marianoData from '../../../data/mariano-cardamomo.json'
import mazikeenData from '../../../data/mazikeen-noctis.json'
import noorieData from '../../../data/noorie.json'
import { CombatPage } from '../../../pages/CombatPage'
import { useCharacterStore, type FullCharacter } from '../../../store/useCharacterStore'
import { useSessionStore } from '../../../store/useSessionStore'
import { useDiceStore } from '../../../store/useDiceStore'
import { useLocaleStore } from '../../../store/useLocaleStore'
import type { SessionState } from '../../../types/session'

const shotrix = shotrixData as unknown as FullCharacter
const agelmund = agelmundData as unknown as FullCharacter
const knam = knamData as unknown as FullCharacter
const mariano = marianoData as unknown as FullCharacter
const mazikeen = mazikeenData as unknown as FullCharacter
const noorie = noorieData as unknown as FullCharacter

const makeSession = (char: FullCharacter): SessionState => ({
  characterId: char.id,
  currentHp: char.maxHp,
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

describe('GuidedTurnModal integration in CombatPage', () => {
  beforeEach(() => {
    useLocaleStore.setState({ locale: 'it' })
    useDiceStore.setState({ isOpen: false, isRolling: false, pendingRoll: null, lastResult: null, history: [] })
    const allChars = [shotrix, agelmund, knam, mariano, mazikeen, noorie]
    useCharacterStore.setState({
      characters: allChars,
      activeCharacterId: shotrix.id,
    })
    useSessionStore.setState({
      sessions: Object.fromEntries(allChars.map((c) => [c.id, makeSession(c)])),
    })
  })

  it('opens Magus guided turn, allows inline spell preparation correction, rolls concentration into DiceRollLog, and advances turn', () => {
    render(
      <MemoryRouter>
        <CombatPage />
      </MemoryRouter>
    )

    // Open modal from CombatPage trigger
    fireEvent.click(screen.getByTestId('open-guided-turn-btn'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText(/Spell Combat \+ Spellstrike/i)).toBeInTheDocument()

    // Shocking Grasp has 0 prepared -> inline correction banner appears
    expect(screen.getByText(/Dimenticato di preparare Shocking Grasp/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /\+1 Prepara al volo/i }))

    // Session store now has 1 prepared copy of shocking-grasp
    expect(useSessionStore.getState().getSession(shotrix.id).preparedSpells?.['shocking-grasp']).toBe(1)

    // Activate Arcane Pool (+2) and verify 1 pool point spent
    fireEvent.click(screen.getByRole('button', { name: /Potenzia Arma \+2/i }))
    expect(useSessionStore.getState().getSession(shotrix.id).spentResources['arcane-pool']).toBe(1)

    // Inline correction: recover 1 pool point
    fireEvent.click(screen.getByRole('button', { name: /\+1 Pool/i }))
    expect(useSessionStore.getState().getSession(shotrix.id).spentResources['arcane-pool']).toBe(0)

    // Commit Spell Combat & arm Shocking Grasp
    fireEvent.click(screen.getByRole('button', { name: /Attiva Spell Combat & Carica Shocking Grasp/i }))
    const afterArm = useSessionStore.getState().getSession(shotrix.id)
    expect(afterArm.classMechanics?.magus?.spellCombatActive).toBe(true)
    expect(afterArm.classMechanics?.magus?.heldSpellstrike?.spellId).toBe('shocking-grasp')

    // Threatened in melee -> roll defensive concentration inline
    fireEvent.click(screen.getByRole('button', { name: /Sì, lancio sulla difensiva/i }))
    fireEvent.click(screen.getByRole('button', { name: /Tira Concentrazione \(1d20 \+15\)/i }))

    // Roll is logged in useDiceStore.history without opening DiceOverlayModal
    expect(useDiceStore.getState().isOpen).toBe(false)
    expect(useDiceStore.getState().history.length).toBe(1)
    expect(useDiceStore.getState().history[0].label).toMatch(/Concentrazione Difensiva/i)

    // End Turn advances round to 2
    fireEvent.click(screen.getByRole('button', { name: /Fine Turno \(Round 2\)/i }))
    expect(useSessionStore.getState().getSession(shotrix.id).currentRound).toBe(2)
    expect(screen.getByTestId('guided-turn-round')).toHaveTextContent(/2/)
  })

  it('renders tailored signature routines for all other 5 party members', () => {
    const cases: Array<{ char: FullCharacter; expectedHeading: RegExp }> = [
      { char: agelmund, expectedHeading: /Raffica di Colpi & Ki/i },
      { char: knam, expectedHeading: /Assalto in Ira di Sangue/i },
      { char: mariano, expectedHeading: /Attacco Furtivo & Debilitating Injury/i },
      { char: mazikeen, expectedHeading: /Fattura \+ Risata/i },
      { char: noorie, expectedHeading: /Turno Druidico & Ignis/i },
    ]

    for (const c of cases) {
      useCharacterStore.setState({ activeCharacterId: c.char.id })
      const { unmount } = render(
        <MemoryRouter>
          <CombatPage />
        </MemoryRouter>
      )
      fireEvent.click(screen.getByTestId('open-guided-turn-btn'))
      expect(screen.getByText(c.expectedHeading)).toBeInTheDocument()
      unmount()
    }
  })
})
