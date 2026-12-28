// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ClassMechanicsPanel } from './ClassMechanicsPanel'
import { useSessionStore } from '../../store/useSessionStore'
import { useCharacterStore } from '../../store/useCharacterStore'
import { useLocaleStore } from '../../store/useLocaleStore'
import type { SessionState } from '../../types/session'
import {
  noorieChar,
  shotrixChar,
  knamChar,
  mazikeenChar,
  monkChar as agelmundChar,
  rogueChar as marianoChar,
} from '../../../tests/e2e/fixtures'

const mockSession = (characterId: string, currentHp: number): SessionState => ({
  characterId,
  currentHp,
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
  companionHp: {},
  companionTempHp: {},
  companionConditions: {},
  itemQuantities: {},
  coins: { cp: 0, sp: 0, gp: 0, pp: 0 },
  currentRound: 1,
})

describe('ClassMechanicsPanel Component', () => {
  beforeEach(() => {
    useCharacterStore.setState({
      characters: [noorieChar, shotrixChar, knamChar, mazikeenChar, agelmundChar, marianoChar],
      activeCharacterId: 'noorie',
    })
    useSessionStore.setState({
      sessions: {
        noorie: mockSession('noorie', 32),
        'shotrix-blackburn': mockSession('shotrix-blackburn', 28),
        knam: mockSession('knam', 44),
        'mazikeen-noctis': mockSession('mazikeen-noctis', 24),
        agelmund: mockSession('agelmund', 36),
        'mariano-cardamomo': mockSession('mariano-cardamomo', 47),
      },
    })
  })

  // 1. Turnless UI verification (integrates with removal of round/turn tracker)
  it('does not render round counters or Fine Turno PG button in turnless mode', () => {
    render(
      <ClassMechanicsPanel
        char={noorieChar}
        effectiveAbilities={{ scores: noorieChar.abilities, mods: { str: 2, dex: 2, con: 1, int: 0, wis: 4, cha: 0 } }}
      />
    )

    expect(screen.queryByRole('button', { name: /fine turno pg/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/round .* di combattimento/i)).not.toBeInTheDocument()
  })

  // 2. Noorie (Druid)
  it('renders Noorie Wild Shape Beast Shape I selector and activates Wolf form', () => {
    render(
      <ClassMechanicsPanel
        char={noorieChar}
        effectiveAbilities={{ scores: noorieChar.abilities, mods: { str: 2, dex: 2, con: 1, int: 0, wis: 4, cha: 0 } }}
      />
    )

    expect(screen.getByText(/wild shape \(beast shape i\)/i)).toBeInTheDocument()
    const activateBtn = screen.getByRole('button', { name: /attiva wild shape|activate wild shape/i })
    expect(activateBtn).toBeInTheDocument()

    fireEvent.click(activateBtn)

    // Form is now active
    expect(screen.getByText(/(forma|form): wolf/i)).toBeInTheDocument()
    expect(
      screen.getByText(/componenti verbali e somatiche bloccate|verbal and somatic spell components blocked/i)
    ).toBeInTheDocument()

    const revertBtn = screen.getByRole('button', { name: /ritorna a forma umanoide|revert to humanoid form/i })
    expect(revertBtn).toBeInTheDocument()
    fireEvent.click(revertBtn)

    expect(screen.queryByText(/(forma|form): wolf/i)).not.toBeInTheDocument()
  })

  // 3. Shotrix (Magus)
  it('renders Shotrix Spellstrike quick-arms, Spell Combat, and toggleable Arcane Weapon', () => {
    render(
      <ClassMechanicsPanel
        char={shotrixChar}
        effectiveAbilities={{ scores: shotrixChar.abilities, mods: { str: 0, dex: 4, con: 1, int: 3, wis: 0, cha: -1 } }}
      />
    )

    expect(screen.getByText(/magus combat engine/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /shocking grasp/i })).toBeInTheDocument()

    // Arm Shocking Grasp
    fireEvent.click(screen.getByRole('button', { name: /shocking grasp/i }))
    expect(screen.getAllByText(/shocking grasp/i).length).toBeGreaterThan(0)
    expect(screen.getByText(/4d6/i)).toBeInTheDocument()
    expect(screen.getByText(/\+3 (txc|atk) vs (bersaglio in metallo|metal target)/i)).toBeInTheDocument()

    // Arcane Pool toggle button
    const arcaneBtn = screen.getByRole('button', { name: /potenzia arma|enhance weapon/i })
    fireEvent.click(arcaneBtn)
    expect(screen.getAllByText(/(arma arcana|arcane weapon) \+1/i).length).toBeGreaterThan(0)

    // Toggle off manually without needing turns
    const deactivateArcaneBtn = screen.getByRole('button', { name: /(arma arcana|arcane weapon) \+1 \((attiva|active)/i })
    fireEvent.click(deactivateArcaneBtn)
    expect(screen.getByRole('button', { name: /potenzia arma|enhance weapon/i })).toBeInTheDocument()
  })

  // 4. Knam (Bloodrager)
  it('renders Knam Bloodrage activation, handles fatigue and allows 1-click fatigue removal', () => {
    render(
      <ClassMechanicsPanel
        char={knamChar}
        effectiveAbilities={{ scores: knamChar.abilities, mods: { str: 4, dex: 2, con: 3, int: 0, wis: 1, cha: 1 } }}
      />
    )

    const rageBtn = screen.getByRole('button', { name: /entra in ira di sangue|enter bloodrage/i })
    expect(rageBtn).toBeInTheDocument()

    fireEvent.click(rageBtn)

    // Bloodrage active
    expect(screen.getByText(/(morso|bite) \(ring of rat fangs\): (sbloccato|unlocked)/i)).toBeInTheDocument()
    expect(screen.getByText(/portata 3m \(aberrante\)|10 ft reach \(aberrant\)/i)).toBeInTheDocument()

    const exitBtn = screen.getByRole('button', { name: /termina ira di sangue|exit bloodrage/i })
    fireEvent.click(exitBtn)

    // Now fatigued, with 1-click removal button
    const clearFatigueBtn = screen.getByRole('button', { name: /rimuovi affaticato|clear fatigued/i })
    expect(clearFatigueBtn).toBeInTheDocument()
    fireEvent.click(clearFatigueBtn)
    expect(screen.queryByRole('button', { name: /rimuovi affaticato|clear fatigued/i })).not.toBeInTheDocument()
  })

  // 5. Mazikeen (Witch)
  it('renders Mazikeen Hex Weave, DC 17, and repeatable Cackle button', () => {
    render(
      <ClassMechanicsPanel
        char={mazikeenChar}
        effectiveAbilities={{ scores: mazikeenChar.abilities, mods: { str: -1, dex: 2, con: 1, int: 5, wis: 1, cha: 0 } }}
      />
    )

    expect(screen.getByText(/(cd fatture|hex dc): 17/i)).toBeInTheDocument()

    // Apply Evil Eye
    const targetInput = screen.getByPlaceholderText(/nome bersaglio|target name/i)
    fireEvent.change(targetInput, { target: { value: 'Goblin Boss' } })

    const applyBtn = screen.getByRole('button', { name: /applica fattura|apply hex/i })
    fireEvent.click(applyBtn)

    expect(screen.getByText(/goblin boss/i)).toBeInTheDocument()
    expect(screen.getByText(/-2 ac/i)).toBeInTheDocument()
    expect(screen.getByText(/8 r/i)).toBeInTheDocument()

    // Use Cackle (extends duration and remains clickable in turnless mode)
    const cackleBtn = screen.getByRole('button', { name: /cackle/i })
    fireEvent.click(cackleBtn)
    expect(screen.getByText(/9 r/i)).toBeInTheDocument()
    expect(cackleBtn).not.toBeDisabled()
  })

  // 6. Agelmund (Monk)
  it('renders Agelmund Ki Pool actions as on/off toggles, Stunning Fist DC 14, and Wholeness of Body', () => {
    render(
      <ClassMechanicsPanel
        char={agelmundChar}
        effectiveAbilities={{ scores: agelmundChar.abilities, mods: { str: 3, dex: 3, con: 2, int: 0, wis: 2, cha: -1 } }}
      />
    )

    expect(screen.getByText(/(cd|dc) stunning fist: 14/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /extra flurry attack/i })).toBeInTheDocument()
    const kiDefBtn = screen.getByRole('button', { name: /ki defense/i })
    expect(kiDefBtn).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /wholeness of body/i })).toBeInTheDocument()

    // Activate Ki Defense
    fireEvent.click(kiDefBtn)
    expect(screen.getByText(/ki defense \+4 (ca|ac)/i)).toBeInTheDocument()

    // Click again to toggle off
    fireEvent.click(kiDefBtn)
    expect(screen.queryByText(/attivo nell'hud|active in hud/i)).not.toBeInTheDocument()
  })

  it('Wholeness of Body heals with 2 Ki, opens dice roll, and disables when Ki < 2', () => {
    useSessionStore.getState().applyDamage('agelmund', 16) // 36 - 16 = 20 HP

    const { rerender } = render(
      <ClassMechanicsPanel
        char={agelmundChar}
        effectiveAbilities={{ scores: agelmundChar.abilities, mods: { str: 3, dex: 3, con: 2, int: 0, wis: 2, cha: -1 } }}
      />
    )

    const wholenessBtn = screen.getByRole('button', { name: /wholeness of body/i })
    expect(wholenessBtn).not.toBeDisabled()

    // Click to heal
    fireEvent.click(wholenessBtn)

    // HP should have increased from 20
    const sessAfter = useSessionStore.getState().getSession('agelmund')
    expect(sessAfter.currentHp).toBeGreaterThan(20)
    expect(sessAfter.spentResources['ki-pool']).toBe(2)

    // Now spend remaining ki so only 1 Ki remains (max 6, spent 2 -> set spent to 5, 1 remains)
    useSessionStore.setState((s) => ({
      sessions: {
        ...s.sessions,
        agelmund: {
          ...s.sessions['agelmund'],
          spentResources: { ...s.sessions['agelmund'].spentResources, 'ki-pool': 5 },
        },
      },
    }))

    rerender(
      <ClassMechanicsPanel
        char={agelmundChar}
        effectiveAbilities={{ scores: agelmundChar.abilities, mods: { str: 3, dex: 3, con: 2, int: 0, wis: 2, cha: -1 } }}
      />
    )

    expect(screen.getByRole('button', { name: /wholeness of body/i })).toBeDisabled()
    expect(screen.getByText(/ki insufficiente \(servono 2 ki\)|not enough ki \(needs 2 ki\)/i)).toBeInTheDocument()
  })

  // 7. Mariano (Rogue)
  it('renders Mariano Debilitating Injury badges and Underhanded button with restore', () => {
    render(
      <ClassMechanicsPanel
        char={marianoChar}
        effectiveAbilities={{ scores: marianoChar.abilities, mods: { str: -1, dex: 5, con: 2, int: 2, wis: 0, cha: 1 } }}
      />
    )

    expect(screen.getByText(/\+3 favored class crit confirm daggers/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /bewildered/i })).toBeInTheDocument()

    // Apply Debilitating Injury
    const applyInjuryBtn = screen.getByRole('button', { name: /applica promemoria|apply reminder/i })
    fireEvent.click(applyInjuryBtn)

    expect(screen.getByText(/bewildered (su bersaglio|on target)/i)).toBeInTheDocument()

    // Underhanded
    const underhandedBtn = screen.getByRole('button', { name: /18 flat sneak damage/i })
    fireEvent.click(underhandedBtn)
    expect(underhandedBtn).toBeDisabled()

    // Restore Underhanded
    const restoreBtn = screen.getByRole('button', { name: /ripristina|restore/i })
    fireEvent.click(restoreBtn)
    expect(underhandedBtn).not.toBeDisabled()
  })

  it('switches UI copy cleanly between English and Italian locales', () => {
    useLocaleStore.setState({ locale: 'en' })
    const { rerender } = render(
      <ClassMechanicsPanel
        char={mazikeenChar}
        effectiveAbilities={{ scores: mazikeenChar.abilities, mods: { str: -1, dex: 2, con: 1, int: 5, wis: 1, cha: 0 } }}
      />
    )
    expect(screen.getByText('Class Mechanics')).toBeInTheDocument()
    expect(screen.getByText('Hex DC: 17')).toBeInTheDocument()

    useLocaleStore.setState({ locale: 'it' })
    rerender(
      <ClassMechanicsPanel
        char={mazikeenChar}
        effectiveAbilities={{ scores: mazikeenChar.abilities, mods: { str: -1, dex: 2, con: 1, int: 5, wis: 1, cha: 0 } }}
      />
    )
    expect(screen.getByText('Meccaniche di Classe')).toBeInTheDocument()
    expect(screen.getByText('CD Fatture: 17')).toBeInTheDocument()

    useLocaleStore.setState({ locale: 'en' })
  })
})
