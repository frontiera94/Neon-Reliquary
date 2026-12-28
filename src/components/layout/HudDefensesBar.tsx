import type { FullCharacter } from '../../store/useCharacterStore'
import { useDiceStore } from '../../store/useDiceStore'
import type { EffectiveArmorClass, EffectiveSaves, calcDetailedAcBreakdowns } from '../../lib/stat-calc'
import { StatBreakdownTooltip } from '../ui/StatBreakdownTooltip'
import { useTranslation, translateSaveName } from '../../i18n'

interface HudDefensesBarProps {
  char: FullCharacter
  effectiveAc: EffectiveArmorClass | null
  detailedAc: ReturnType<typeof calcDetailedAcBreakdowns> | null
  effectiveSaves: EffectiveSaves | null
}

function statColor(current: number, base: number): string {
  if (current > base) return 'text-primary font-black'
  if (current < base) return 'text-error font-black'
  return 'text-on-surface font-bold'
}

export function HudDefensesBar({
  char,
  effectiveAc,
  detailedAc,
  effectiveSaves,
}: HudDefensesBarProps) {
  const { locale, t } = useTranslation()
  const isIt = locale === 'it'

  return (
    <div className="flex w-full items-center justify-between gap-1.5 sm:justify-start sm:gap-2.5 xl:w-auto xl:shrink-0">
      {/* AC Capsule (Total, Touch, Flat-Footed) */}
      {effectiveAc && detailedAc && (
        <div
          className="flex flex-1 sm:flex-initial justify-around flex-nowrap items-center shrink-0 rounded-xl bg-surface-container/85 border border-white/10 p-0.5"
          role="group"
          aria-label={isIt ? 'Classe Armatura' : 'Armor Class'}
        >
          <StatBreakdownTooltip
            title={isIt ? 'Classe Armatura (Totale)' : 'Armor Class (Total)'}
            total={effectiveAc.total}
            breakdown={detailedAc.totalBreakdown}
            notes={effectiveAc.notes}
            align="left"
          >
            <div
              data-testid="ac-total"
              className="px-1.5 sm:px-2 h-[40px] rounded-lg hover:border-primary/40 hover:bg-surface-container-high transition-colors flex flex-col items-center justify-center min-w-[46px] sm:min-w-[50px] cursor-pointer"
            >
              <span className="font-label text-[10px] uppercase tracking-wider text-tertiary font-semibold leading-none">
                {t('hud.ac')}
              </span>
              <span className={`font-label text-xs sm:text-sm leading-tight mt-0.5 ${statColor(effectiveAc.total, char.armorClass.total)}`}>
                {effectiveAc.total}
              </span>
            </div>
          </StatBreakdownTooltip>

          <div className="h-4 w-px bg-white/10 my-auto" />

          <StatBreakdownTooltip
            title={isIt ? 'Classe Armatura a Contatto' : 'Touch Armor Class'}
            total={effectiveAc.touch}
            breakdown={detailedAc.touchBreakdown}
            notes={effectiveAc.notes}
            className="inline-flex"
            align="left"
          >
            <div
              data-testid="ac-touch"
              className="px-1.5 sm:px-2 h-[40px] rounded-lg hover:border-primary/40 hover:bg-surface-container-high transition-colors flex flex-col items-center justify-center min-w-[46px] sm:min-w-[50px] cursor-pointer"
            >
              <span className="font-label text-[10px] uppercase tracking-wider text-tertiary font-semibold leading-none">
                {isIt ? 'CONT' : 'TOUCH'}
              </span>
              <span className={`font-label text-xs sm:text-sm leading-tight mt-0.5 ${statColor(effectiveAc.touch, char.armorClass.touch)}`}>
                {effectiveAc.touch}
              </span>
            </div>
          </StatBreakdownTooltip>

          <div className="h-4 w-px bg-white/10 my-auto" />

          <StatBreakdownTooltip
            title={isIt ? 'Classe Armatura Impreparato' : 'Flat-Footed Armor Class'}
            total={effectiveAc.flatFooted}
            breakdown={detailedAc.flatFootedBreakdown}
            notes={effectiveAc.notes}
            className="inline-flex"
          >
            <div
              data-testid="ac-flat-footed"
              className="px-1.5 sm:px-2 h-[40px] rounded-lg hover:border-primary/40 hover:bg-surface-container-high transition-colors flex flex-col items-center justify-center min-w-[46px] sm:min-w-[50px] cursor-pointer"
            >
              <span className="font-label text-[10px] uppercase tracking-wider text-tertiary font-semibold leading-none">
                {isIt ? 'IMP' : 'FLAT'}
              </span>
              <span className={`font-label text-xs sm:text-sm leading-tight mt-0.5 ${statColor(effectiveAc.flatFooted, char.armorClass.flatFooted)}`}>
                {effectiveAc.flatFooted}
              </span>
            </div>
          </StatBreakdownTooltip>
        </div>
      )}

      {/* Interactive Saving Throws Capsule (Fort, Ref, Will) */}
      {effectiveSaves && (
        <div
          className="flex flex-1 sm:flex-initial justify-around flex-nowrap items-center shrink-0 rounded-xl bg-surface-container/85 border border-white/10 p-0.5"
          role="group"
          aria-label={isIt ? 'Tiri Salvezza' : 'Saving Throws'}
        >
          {(
            [
              {
                key: 'fort',
                label: translateSaveName('fort', locale, true).toUpperCase(),
                fullName: isIt ? 'Tiro Salvezza Tempra' : 'Fortitude Save',
                val: effectiveSaves.fort,
                base: char.savingThrows.fort,
                bkd: effectiveSaves.breakdowns.fortitude,
                align: 'center' as const,
              },
              {
                key: 'ref',
                label: translateSaveName('ref', locale, true).toUpperCase(),
                fullName: isIt ? 'Tiro Salvezza Riflessi' : 'Reflex Save',
                val: effectiveSaves.ref,
                base: char.savingThrows.ref,
                bkd: effectiveSaves.breakdowns.reflex,
                align: 'right' as const,
              },
              {
                key: 'will',
                label: translateSaveName('will', locale, true).toUpperCase(),
                fullName: isIt ? 'Tiro Salvezza Volontà' : 'Will Save',
                val: effectiveSaves.will,
                base: char.savingThrows.will,
                bkd: effectiveSaves.breakdowns.will,
                align: 'right' as const,
              },
            ] as const
          ).map((save, sIdx) => (
            <div key={save.key} className="flex items-center">
              {sIdx > 0 && <div className="h-4 w-px bg-white/10 my-auto" />}
              <StatBreakdownTooltip
                title={save.fullName}
                total={save.val >= 0 ? `+${save.val}` : `${save.val}`}
                breakdown={save.bkd}
                align={save.align}
              >
                <button
                  type="button"
                  onClick={() => {
                    useDiceStore.getState().openRoll({
                      diceType: 20,
                      count: 1,
                      modifier: save.val,
                      label: save.fullName,
                      breakdown: save.bkd,
                    })
                  }}
                  aria-label={`${t('common.roll')} ${save.fullName}`}
                  className="px-1.5 sm:px-2 h-[40px] rounded-lg hover:border-secondary/60 hover:bg-secondary/10 active:scale-95 transition-colors flex flex-col items-center justify-center min-w-[46px] sm:min-w-[50px] cursor-pointer group"
                >
                  <div className="flex items-center gap-0.5">
                    <span className="font-label text-[10px] uppercase tracking-wider text-secondary group-hover:text-primary transition-colors font-semibold leading-none">
                      {save.label}
                    </span>
                    <span aria-hidden="true" className="material-symbols-outlined text-[10px] text-tertiary group-hover:text-primary transition-colors leading-none">
                      casino
                    </span>
                  </div>
                  <span className={`font-label text-xs sm:text-sm leading-tight mt-0.5 ${statColor(save.val, save.base)}`}>
                    {save.val >= 0 ? `+${save.val}` : save.val}
                  </span>
                </button>
              </StatBreakdownTooltip>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
