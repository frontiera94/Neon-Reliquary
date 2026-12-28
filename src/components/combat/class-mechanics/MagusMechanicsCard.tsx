import { useSessionStore } from '../../../store/useSessionStore'
import { useDiceStore } from '../../../store/useDiceStore'
import { SPELLSTRIKE_SPELLS, buildHeldSpellstrike } from '../../../lib/class-combat'
import { parseDiceFormula } from '../../../lib/dice-engine'
import type { HeldSpellstrike } from '../../../types/class-mechanics'
import type { FullCharacter } from '../../../store/useCharacterStore'

interface MagusMechanicsCardProps {
  char: FullCharacter
  isIt: boolean
  heldSpellstrike: HeldSpellstrike | null | undefined
  isSpellCombatActive: boolean
  defensiveSacrifice: number
  arcaneEnhancement: number
  arcanePoolActive: boolean
  arcanePoolMax: number
  preparedSpells?: Record<string, number>
  spentPreparedSpells?: Record<string, number>
}

export function MagusMechanicsCard({
  char,
  isIt,
  heldSpellstrike,
  isSpellCombatActive,
  defensiveSacrifice,
  arcaneEnhancement,
  arcanePoolActive,
  arcanePoolMax,
  preparedSpells,
  spentPreparedSpells,
}: MagusMechanicsCardProps) {
  const openRoll = useDiceStore((s) => s.openRoll)
  const setHeldSpellstrike = useSessionStore((s) => s.setHeldSpellstrike)
  const consumeSpellstrikeCharge = useSessionStore((s) => s.consumeSpellstrikeCharge)
  const setSpellCombat = useSessionStore((s) => s.setSpellCombat)
  const activateArcaneWeapon = useSessionStore((s) => s.activateArcaneWeapon)
  const spendResource = useSessionStore((s) => s.spendResource)
  const spendPreparedSpell = useSessionStore((s) => s.spendPreparedSpell)
  const recoverPreparedSpell = useSessionStore((s) => s.recoverPreparedSpell)

  const atkAbbr = isIt ? 'TxC' : 'Atk'

  return (
    <div className="space-y-3 rounded-xl border border-secondary/20 bg-surface-container-high/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-secondary text-base">electric_bolt</span>
          <h3 className="font-headline text-sm font-bold text-white uppercase tracking-wider">
            Magus Combat Engine
          </h3>
        </div>
        <span className="font-label text-[10px] uppercase text-tertiary">
          {char.name} · Lv {char.level ?? 4}
        </span>
      </div>

      {/* Spellstrike subsection */}
      <div className="space-y-2 rounded-lg border border-white/10 bg-surface-container/60 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-headline text-xs font-bold text-white uppercase tracking-wider">
            {isIt ? 'Spellstrike (Trattieni Carica)' : 'Spellstrike (Hold Charge)'}
          </span>
          {heldSpellstrike && (
            <span className="rounded-full border border-secondary/40 bg-secondary/15 px-2 py-0.5 font-label text-[10px] font-bold text-secondary">
              {isIt ? 'Cariche' : 'Charges'}: {heldSpellstrike.chargesRemaining}/{heldSpellstrike.chargesMax}
            </span>
          )}
        </div>

        {heldSpellstrike ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-secondary/30 bg-secondary/10 p-2">
            <div>
              <span className="font-label text-xs font-bold text-white">
                {heldSpellstrike.spellName}
              </span>
              <span className="font-label text-[11px] text-tertiary ml-2">
                {isIt ? 'Danni' : 'Damage'}: {heldSpellstrike.damageDice} ({heldSpellstrike.damageType})
              </span>
              {heldSpellstrike.hasMetalBonusToggle && (
                <label className="flex items-center gap-1.5 mt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(heldSpellstrike.metalBonusActive)}
                    onChange={(e) =>
                      setHeldSpellstrike(char.id, {
                        ...heldSpellstrike,
                        metalBonusActive: e.target.checked,
                      })
                    }
                    className="rounded border-white/20 text-secondary focus:ring-0"
                  />
                  <span className="font-label text-[10px] text-secondary font-bold">
                    {isIt ? '+3 TxC vs Bersaglio in Metallo' : '+3 Atk vs Metal Target'}
                  </span>
                </label>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const { count, sides } = parseDiceFormula(heldSpellstrike.damageDice)
                  openRoll({
                    diceType: sides,
                    count,
                    modifier: 0,
                    label: `${heldSpellstrike.spellName} Spellstrike Damage`,
                  })
                  consumeSpellstrikeCharge(char.id)
                }}
                className="rounded-md border border-secondary/40 bg-secondary/20 px-2.5 py-1 font-label text-[11px] font-bold text-secondary hover:bg-secondary/30 transition-colors cursor-pointer"
              >
                {isIt ? 'Tira Danni & Scarica' : 'Roll Damage & Discharge'}
              </button>
              <button
                type="button"
                onClick={() => setHeldSpellstrike(char.id, null)}
                className="rounded-md border border-white/10 bg-surface-container px-2 py-1 font-label text-[11px] text-tertiary hover:text-white transition-colors cursor-pointer"
              >
                {isIt ? 'Annulla' : 'Cancel'}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-label text-[10px] uppercase text-tertiary mr-1">
              {isIt ? 'Carica rapida:' : 'Quick Arm:'}
            </span>
            {Object.keys(SPELLSTRIKE_SPELLS).map((spellId) => {
              const def = SPELLSTRIKE_SPELLS[spellId]
              const prepTotal = preparedSpells?.[spellId] ?? 0
              const prepSpent = spentPreparedSpells?.[spellId] ?? 0
              const prepRemaining = Math.max(0, prepTotal - prepSpent)
              return (
                <button
                  key={spellId}
                  type="button"
                  onClick={() => {
                    setHeldSpellstrike(char.id, buildHeldSpellstrike(spellId, char.level ?? 4))
                    if (prepTotal > 0 && prepRemaining > 0) {
                      spendPreparedSpell(char.id, spellId, prepTotal)
                    }
                  }}
                  className="rounded-md border border-secondary/30 bg-secondary/10 px-2 py-1 font-label text-[10px] font-bold text-secondary hover:bg-secondary/20 transition-colors cursor-pointer"
                >
                  {def.name}
                  {prepTotal > 0 ? ` (${prepRemaining}/${prepTotal})` : ''}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* Spell Combat subsection */}
      <div className="space-y-2 rounded-lg border border-white/10 bg-surface-container/60 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={isSpellCombatActive}
              onChange={(e) => setSpellCombat(char.id, e.target.checked, defensiveSacrifice)}
              className="rounded border-white/20 text-secondary focus:ring-0"
            />
            <span className="font-headline text-xs font-bold text-white uppercase tracking-wider">
              {isIt ? 'Spell Combat (-2 TxC alle armi)' : 'Spell Combat (-2 Atk to weapons)'}
            </span>
          </label>
          {isSpellCombatActive && (
            <span className="font-label text-[10px] font-bold text-secondary">
              {isIt
                ? `Penalità TxC: -${2 + defensiveSacrifice} | Bonus Conc.: +${defensiveSacrifice}`
                : `Atk Penalty: -${2 + defensiveSacrifice} | Conc. Bonus: +${defensiveSacrifice}`}
            </span>
          )}
        </div>

        {isSpellCombatActive && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="font-label text-[10px] text-tertiary">
              {isIt ? 'Sacrificio Difensivo:' : 'Defensive Sacrifice:'}
            </span>
            {[0, 1, 2, 3, 4].map((pts) => (
              <button
                key={pts}
                type="button"
                onClick={() => setSpellCombat(char.id, true, pts)}
                className={`rounded px-2 py-0.5 font-label text-[10px] font-bold transition-colors cursor-pointer ${
                  defensiveSacrifice === pts
                    ? 'border border-secondary bg-secondary text-black'
                    : 'border border-white/10 bg-surface-container-high text-tertiary hover:text-white'
                }`}
              >
                -{pts} {atkAbbr} / +{pts} Conc
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Arcane Pool & Spell Recall subsection */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-surface-container/60 p-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (arcanePoolActive) {
                activateArcaneWeapon(char.id, 0)
              } else {
                activateArcaneWeapon(char.id, arcaneEnhancement)
                spendResource(char.id, 'arcane-pool', arcanePoolMax)
              }
            }}
            className={`rounded-lg border px-2.5 py-1 font-label text-[11px] font-bold uppercase transition-colors cursor-pointer ${
              arcanePoolActive
                ? 'border-primary bg-primary/20 text-primary shadow-[0_0_10px_rgba(0,240,255,0.25)]'
                : 'border-primary/30 bg-primary/10 text-primary hover:bg-primary/20'
            }`}
          >
            {arcanePoolActive
              ? isIt
                ? `Arma Arcana +${arcaneEnhancement} (Attiva · Disattiva)`
                : `Arcane Weapon +${arcaneEnhancement} (Active · Disable)`
              : isIt
                ? `Potenzia Arma (+${arcaneEnhancement})`
                : `Enhance Weapon (+${arcaneEnhancement})`}
          </button>
        </div>

        {/* Spell Recall trigger */}
        {spentPreparedSpells && Object.keys(spentPreparedSpells).length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-label text-[10px] text-tertiary">Recall:</span>
            {Object.entries(spentPreparedSpells)
              .filter(([, spent]) => spent > 0)
              .map(([spId]) => {
                const sp = char.spells.find((s) => s.id === spId)
                if (!sp) return null
                const cost = Math.max(1, sp.level)
                return (
                  <button
                    key={spId}
                    type="button"
                    onClick={() => {
                      recoverPreparedSpell(char.id, spId)
                      for (let i = 0; i < cost; i++) {
                        spendResource(char.id, 'arcane-pool', arcanePoolMax)
                      }
                    }}
                    title={
                      isIt
                        ? `Riprepara ${sp.name} spendendo ${cost} punti Arcane Pool`
                        : `Recall ${sp.name} spending ${cost} Arcane Pool point(s)`
                    }
                    className="rounded border border-secondary/30 bg-secondary/10 px-2 py-0.5 font-label text-[10px] font-bold text-secondary hover:bg-secondary/20 transition-colors cursor-pointer"
                  >
                    {sp.name} ({cost} pt)
                  </button>
                )
              })}
          </div>
        )}
      </div>
    </div>
  )
}
