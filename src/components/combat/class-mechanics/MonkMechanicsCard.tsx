import { useSessionStore } from '../../../store/useSessionStore'
import { useDiceStore } from '../../../store/useDiceStore'
import type { FullCharacter } from '../../../store/useCharacterStore'

interface MonkMechanicsCardProps {
  char: FullCharacter
  isIt: boolean
  stunningFistDc: number
  kiExtraAttackActive: boolean
  kiDefenseRounds: number
  kiSpeedRounds: number
  stunningFistDeclared: 'stunned' | 'fatigued' | null
  kiPoolMax: number
  kiRemaining: number
  stunningFistMax: number
  monkFlurryLabel: string
}

export function MonkMechanicsCard({
  char,
  isIt,
  stunningFistDc,
  kiExtraAttackActive,
  kiDefenseRounds,
  kiSpeedRounds,
  stunningFistDeclared,
  kiPoolMax,
  kiRemaining,
  stunningFistMax,
  monkFlurryLabel,
}: MonkMechanicsCardProps) {
  const openRoll = useDiceStore((s) => s.openRoll)
  const activateKiExtraAttack = useSessionStore((s) => s.activateKiExtraAttack)
  const activateKiDefense = useSessionStore((s) => s.activateKiDefense)
  const activateKiSpeed = useSessionStore((s) => s.activateKiSpeed)
  const triggerWholeness = useSessionStore((s) => s.useWholenessOfBody)
  const declareStunningFist = useSessionStore((s) => s.declareStunningFist)
  const spendResource = useSessionStore((s) => s.spendResource)
  const recoverResource = useSessionStore((s) => s.recoverResource)

  const dcLabel = isIt ? 'CD' : 'DC'
  const acLabel = isIt ? 'CA' : 'AC'

  return (
    <div className="space-y-3 rounded-xl border border-primary/20 bg-surface-container-high/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-base">sports_martial_arts</span>
          <h3 className="font-headline text-sm font-bold text-white uppercase tracking-wider">
            Ki Pool & Martial Arts
          </h3>
        </div>
        <span className="font-label text-xs font-bold text-primary">
          {dcLabel} Stunning Fist: {stunningFistDc}
        </span>
      </div>

      {/* Ki Actions Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            if (kiExtraAttackActive) {
              activateKiExtraAttack(char.id, false)
              recoverResource(char.id, 'ki-pool')
            } else if (kiRemaining > 0) {
              activateKiExtraAttack(char.id, true)
              spendResource(char.id, 'ki-pool', kiPoolMax)
            }
          }}
          disabled={!kiExtraAttackActive && kiRemaining <= 0}
          className={`flex items-center justify-between gap-2 rounded-lg border p-2 transition-colors cursor-pointer ${
            kiExtraAttackActive
              ? 'border-primary bg-primary/25 shadow-[0_0_12px_rgba(0,240,255,0.25)]'
              : 'border-primary/30 bg-primary/10 hover:bg-primary/20 disabled:opacity-40 disabled:cursor-not-allowed'
          }`}
        >
          <div className="text-left">
            <span className="block font-headline text-xs font-bold text-white">Extra Flurry Attack</span>
            <span className="block font-label text-[10px] text-tertiary">
              {kiExtraAttackActive
                ? isIt ? 'Attivo nel Full Attack (Clicca per disattivare)' : 'Active in Full Attack (Click to disable)'
                : isIt ? `3° attacco (${monkFlurryLabel})` : `Extra attack (${monkFlurryLabel})`}
            </span>
          </div>
          <span className="rounded bg-primary/20 px-1.5 py-0.5 font-label text-[10px] font-bold text-primary">
            {kiExtraAttackActive ? 'ON' : '1 Ki'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (kiDefenseRounds > 0) {
              activateKiDefense(char.id, false)
            } else {
              activateKiDefense(char.id, true)
              spendResource(char.id, 'ki-pool', kiPoolMax)
            }
          }}
          className={`flex items-center justify-between gap-2 rounded-lg border p-2 transition-colors cursor-pointer ${
            kiDefenseRounds > 0
              ? 'border-primary bg-primary/25 shadow-[0_0_12px_rgba(0,240,255,0.25)]'
              : 'border-primary/30 bg-primary/10 hover:bg-primary/20'
          }`}
        >
          <div className="text-left">
            <span className="block font-headline text-xs font-bold text-white">
              Ki Defense (+4 {acLabel})
            </span>
            <span className="block font-label text-[10px] text-tertiary">
              {kiDefenseRounds > 0
                ? isIt ? "Attivo nell'HUD (Clicca per disattivare)" : 'Active in HUD (Click to disable)'
                : isIt ? '+4 Schivare a Tot/Contatto/DMC' : '+4 Dodge to AC/Touch/CMD'}
            </span>
          </div>
          <span className="rounded bg-primary/20 px-1.5 py-0.5 font-label text-[10px] font-bold text-primary">
            {kiDefenseRounds > 0 ? 'ON' : '1 Ki'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (kiSpeedRounds > 0) {
              activateKiSpeed(char.id, false)
            } else {
              activateKiSpeed(char.id, true)
              spendResource(char.id, 'ki-pool', kiPoolMax)
            }
          }}
          className={`flex items-center justify-between gap-2 rounded-lg border p-2 transition-colors cursor-pointer ${
            kiSpeedRounds > 0
              ? 'border-primary bg-primary/25 shadow-[0_0_12px_rgba(0,240,255,0.25)]'
              : 'border-primary/30 bg-primary/10 hover:bg-primary/20'
          }`}
        >
          <div className="text-left">
            <span className="block font-headline text-xs font-bold text-white">
              {isIt ? 'Ki Speed (+6m)' : 'Ki Speed (+20 ft)'}
            </span>
            <span className="block font-label text-[10px] text-tertiary">
              {kiSpeedRounds > 0
                ? isIt ? 'Attivo (Clicca per disattivare)' : 'Active (Click to disable)'
                : isIt ? '+20 ft velocità' : '+20 ft speed'}
            </span>
          </div>
          <span className="rounded bg-primary/20 px-1.5 py-0.5 font-label text-[10px] font-bold text-primary">
            {kiSpeedRounds > 0 ? 'ON' : '1 Ki'}
          </span>
        </button>

        <button
          type="button"
          disabled={kiRemaining < 2}
          onClick={() => {
            if (kiRemaining < 2) return
            const monkLv = char.level ?? 4
            const rollD8 = Math.floor(Math.random() * 8) + 1
            const totalHealed = rollD8 + monkLv
            triggerWholeness(char.id, totalHealed)
            spendResource(char.id, 'ki-pool', kiPoolMax)
            spendResource(char.id, 'ki-pool', kiPoolMax)
            openRoll({
              diceType: 8,
              count: 1,
              modifier: monkLv,
              label: isIt
                ? `Wholeness of Body — Cura ${totalHealed} HP (1d8+${monkLv})`
                : `Wholeness of Body — Heals ${totalHealed} HP (1d8+${monkLv})`,
              breakdown: [
                { label: isIt ? 'Tiro Dado 1d8' : '1d8 Die Roll', value: rollD8 },
                { label: isIt ? `Livello Monaco (${char.name})` : `Monk Level (${char.name})`, value: monkLv },
              ],
            })
          }}
          className={`flex items-center justify-between gap-2 rounded-lg border p-2 transition-colors ${
            kiRemaining < 2
              ? 'border-white/10 bg-white/5 opacity-50 cursor-not-allowed'
              : 'border-primary/30 bg-primary/10 hover:bg-primary/20 cursor-pointer'
          }`}
        >
          <div className="text-left">
            <span className="block font-headline text-xs font-bold text-white">Wholeness of Body</span>
            <span className="block font-label text-[10px] text-tertiary">
              {kiRemaining < 2
                ? isIt ? 'Ki insufficiente (servono 2 Ki)' : 'Not enough Ki (needs 2 Ki)'
                : isIt ? `Cura istantanea 1d8+${char.level ?? 4} HP` : `Instant heal 1d8+${char.level ?? 4} HP`}
            </span>
          </div>
          <span
            className={`rounded px-1.5 py-0.5 font-label text-[10px] font-bold ${
              kiRemaining < 2 ? 'bg-white/10 text-tertiary' : 'bg-primary/20 text-primary'
            }`}
          >
            2 Ki
          </span>
        </button>
      </div>

      {/* Stunning Fist & Jabbing Style */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
        <div className="flex items-center gap-1.5">
          <span className="font-label text-[11px] text-tertiary">Stunning Fist:</span>
          <button
            type="button"
            onClick={() => {
              if (stunningFistDeclared === 'stunned') {
                declareStunningFist(char.id, null)
              } else {
                declareStunningFist(char.id, 'stunned')
                spendResource(char.id, 'stunning-fist', stunningFistMax)
              }
            }}
            className={`rounded px-2 py-0.5 font-label text-[10px] font-bold transition-colors cursor-pointer ${
              stunningFistDeclared === 'stunned'
                ? 'border border-primary bg-primary text-black'
                : 'border border-white/10 bg-surface-container text-tertiary hover:text-white'
            }`}
          >
            Stunned ({dcLabel} {stunningFistDc})
          </button>
          <button
            type="button"
            onClick={() => {
              if (stunningFistDeclared === 'fatigued') {
                declareStunningFist(char.id, null)
              } else {
                declareStunningFist(char.id, 'fatigued')
                spendResource(char.id, 'stunning-fist', stunningFistMax)
              }
            }}
            className={`rounded px-2 py-0.5 font-label text-[10px] font-bold transition-colors cursor-pointer ${
              stunningFistDeclared === 'fatigued'
                ? 'border border-primary bg-primary text-black'
                : 'border border-white/10 bg-surface-container text-tertiary hover:text-white'
            }`}
          >
            Fatigued ({dcLabel} {stunningFistDc})
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            openRoll({
              diceType: 6,
              count: 1,
              modifier: 0,
              label: 'Jabbing Style Bonus Damage',
            })
          }}
          className="rounded border border-secondary/30 bg-secondary/10 px-2 py-1 font-label text-[10px] font-bold text-secondary hover:bg-secondary/20 transition-colors cursor-pointer"
        >
          +1d6 Jabbing Style Dmg
        </button>
      </div>
    </div>
  )
}
