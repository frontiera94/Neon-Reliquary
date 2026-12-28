import type { ConditionType } from '../../../types/combat'
import type {
  FacingDirectionDeg,
  MapToken,
  TacticalMapState,
  TokenAccentColor,
  TokenSizeCells,
} from '../../../types/map'
import { FacingCompassDial } from '../FacingCompassDial'
import { getConditionInfo, useTranslation } from '../../../i18n'

const ENEMY_COLORS: readonly TokenAccentColor[] = [
  'crimson',
  'violet',
  'amber',
  'magenta',
  'emerald',
  'cyan',
]

const ALL_CONDITIONS: readonly ConditionType[] = [
  'shaken',
  'sickened',
  'fatigued',
  'exhausted',
  'blinded',
  'confused',
  'dazed',
  'frightened',
  'nauseated',
  'paralyzed',
  'prone',
  'stunned',
]

export interface MasterGridDraft {
  cols: string
  rows: string
  cellSizePx: string
  offsetX: string
  offsetY: string
  visionRangeCells: string
  gridOpacity: number
  coneAngleDeg: number
  allowPlayerDoors: boolean
}

interface MasterTokenInspectorPanelProps {
  masterMap: TacticalMapState
  selectedToken: MapToken | null
  initiativeTokens: MapToken[]
  gridDraft: MasterGridDraft | null
  onSelectToken: (tokenId: string) => void
  onUpdateToken: (tokenId: string, patch: Partial<MapToken>) => void
  onToggleEnemyCondition: (tokenId: string, condition: ConditionType) => void
  onRotateToken: (tokenId: string, deg: FacingDirectionDeg) => void
  onSetActiveTurnToken: (tokenId: string | null) => void
  onNextTurn: () => void
  onGridDraftChange: (patch: Partial<MasterGridDraft>, immediate?: boolean) => void
  onGridBlur: () => void
}

export function MasterTokenInspectorPanel({
  masterMap,
  selectedToken,
  initiativeTokens,
  gridDraft,
  onSelectToken,
  onUpdateToken,
  onToggleEnemyCondition,
  onRotateToken,
  onSetActiveTurnToken,
  onNextTurn,
  onGridDraftChange,
  onGridBlur,
}: MasterTokenInspectorPanelProps) {
  const { t, locale } = useTranslation()

  return (
    <>
      {/* Selected Token Inspector */}
      {selectedToken && (
        <section
          data-testid="selected-token-inspector"
          className="rounded-2xl bg-surface-container/85 backdrop-blur-md border border-white/10 p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-xs font-bold uppercase tracking-widest text-primary truncate">
              {t('battlemap.editToken')}
            </h2>
            <button
              type="button"
              onClick={() => onSetActiveTurnToken(selectedToken.id)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-bold uppercase cursor-pointer"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-xs">star</span>
              <span>{t('battlemap.activeTurnBadge')}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <label className="col-span-2 space-y-1">
              <span className="text-[10px] text-tertiary uppercase">{t('battlemap.tokenName')}</span>
              <input
                type="text"
                value={selectedToken.name}
                data-testid="token-name-input"
                onChange={(e) => onUpdateToken(selectedToken.id, { name: e.target.value })}
                className="w-full rounded-lg bg-black/40 border border-white/10 px-2 py-1 text-xs text-on-surface"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-tertiary uppercase">
                {t('battlemap.initiativeLabel')}
              </span>
              <input
                type="number"
                min={-20}
                max={99}
                value={selectedToken.initiative ?? ''}
                data-testid="token-initiative-input"
                onChange={(e) =>
                  onUpdateToken(selectedToken.id, {
                    initiative: e.target.value === '' ? undefined : Number(e.target.value),
                  })
                }
                className="w-full rounded-lg bg-black/40 border border-white/10 px-2 py-1 font-mono text-xs text-on-surface"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-tertiary uppercase">
                {t('battlemap.enemySizeAria')}
              </span>
              <select
                value={selectedToken.size}
                data-testid="token-size-select"
                onChange={(e) =>
                  onUpdateToken(selectedToken.id, {
                    size: Number(e.target.value) as TokenSizeCells,
                  })
                }
                className="w-full rounded-lg bg-black/40 border border-white/10 px-2 py-1 text-xs text-on-surface"
              >
                <option value={1}>1×1</option>
                <option value={2}>2×2</option>
                <option value={3}>3×3</option>
              </select>
            </label>

            {selectedToken.type === 'enemy' && (
              <label className="col-span-2 space-y-1">
                <span className="text-[10px] text-tertiary uppercase">
                  {t('battlemap.enemyHpAria')}
                </span>
                <input
                  type="number"
                  min={1}
                  max={9999}
                  value={selectedToken.maxHp ?? 15}
                  data-testid="token-max-hp-input"
                  onChange={(e) =>
                    onUpdateToken(selectedToken.id, {
                      maxHp: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full rounded-lg bg-black/40 border border-white/10 px-2 py-1 font-mono text-xs text-on-surface"
                />
              </label>
            )}

            {(selectedToken.type === 'pc' || selectedToken.type === 'companion') && (
              <>
                <label className="space-y-1">
                  <span className="text-[10px] text-tertiary uppercase">
                    {t('battlemap.tokenVisionRange')}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    placeholder={String(masterMap.grid.visionRangeCells)}
                    value={selectedToken.visionRangeCells ?? ''}
                    data-testid="token-vision-range-input"
                    onChange={(e) =>
                      onUpdateToken(selectedToken.id, {
                        visionRangeCells:
                          e.target.value === ''
                            ? undefined
                            : Math.max(1, Math.min(40, Number(e.target.value))),
                      })
                    }
                    className="w-full rounded-lg bg-black/40 border border-white/10 px-2 py-1 font-mono text-xs text-primary"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-tertiary uppercase">
                    {t('battlemap.tokenConeAngle')}
                  </span>
                  <select
                    value={selectedToken.coneAngleDeg ?? ''}
                    data-testid="token-cone-angle-select"
                    onChange={(e) =>
                      onUpdateToken(selectedToken.id, {
                        coneAngleDeg: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg bg-black/40 border border-white/10 px-2 py-1 text-xs text-on-surface"
                  >
                    <option value="">{t('battlemap.useMapDefault')}</option>
                    <option value={90}>90°</option>
                    <option value={120}>120°</option>
                    <option value={180}>180°</option>
                    <option value={360}>360°</option>
                  </select>
                </label>
              </>
            )}
          </div>

          {/* Color Swatches */}
          <div className="flex items-center gap-1.5">
            {ENEMY_COLORS.map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => onUpdateToken(selectedToken.id, { color: col })}
                aria-label={`Token color ${col}`}
                aria-pressed={selectedToken.color === col}
                className={`w-5 h-5 rounded-full border cursor-pointer ${
                  selectedToken.color === col
                    ? 'border-white scale-110'
                    : 'border-white/20 opacity-65'
                }`}
                style={{
                  backgroundColor:
                    col === 'crimson'
                      ? '#ff4b60'
                      : col === 'violet'
                        ? '#a855f7'
                        : col === 'amber'
                          ? '#fbbf24'
                          : col === 'magenta'
                            ? '#d946ef'
                            : col === 'emerald'
                              ? '#10b981'
                              : '#00f0ff',
                }}
              />
            ))}
          </div>

          {/* Enemy PF1e Conditions Chips */}
          {selectedToken.type === 'enemy' && (
            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <span className="text-[10px] text-tertiary uppercase block">
                {t('battlemap.tokenConditions')}
              </span>
              <div className="flex flex-wrap gap-1">
                {ALL_CONDITIONS.map((cond) => {
                  const active = (selectedToken.conditions ?? []).includes(cond)
                  return (
                    <button
                      key={cond}
                      type="button"
                      data-testid={`enemy-cond-${selectedToken.id}-${cond}`}
                      onClick={() => onToggleEnemyCondition(selectedToken.id, cond)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-medium border cursor-pointer transition-colors ${
                        active
                          ? 'bg-error/25 border-error/50 text-error font-bold'
                          : 'bg-black/30 border-white/10 text-tertiary hover:text-on-surface'
                      }`}
                    >
                      {getConditionInfo(cond, locale).name}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Allied Facing Compass Dial */}
          {(selectedToken.type === 'pc' || selectedToken.type === 'companion') && (
            <div className="pt-2 border-t border-white/10">
              <FacingCompassDial
                facingDeg={selectedToken.facingDeg}
                coneAngleDeg={selectedToken.coneAngleDeg ?? masterMap.grid.coneAngleDeg}
                onChangeFacing={(deg) => onRotateToken(selectedToken.id, deg)}
              />
            </div>
          )}
        </section>
      )}

      {/* Initiative / Turn Tracker */}
      {initiativeTokens.length > 0 && (
        <section
          data-testid="initiative-tracker-panel"
          className="rounded-2xl bg-surface-container/85 backdrop-blur-md border border-white/10 p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-xs font-bold uppercase tracking-widest text-amber-300">
              {t('battlemap.initiativeTracker')}
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                data-testid="initiative-next-turn-btn"
                onClick={onNextTurn}
                className="px-2 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-bold uppercase cursor-pointer"
              >
                {t('battlemap.nextTurn')}
              </button>
              {masterMap.activeTurnTokenId && (
                <button
                  type="button"
                  onClick={() => onSetActiveTurnToken(null)}
                  aria-label={t('battlemap.clearTurn')}
                  title={t('battlemap.clearTurn')}
                  className="p-1 rounded-lg bg-white/5 border border-white/10 text-tertiary hover:text-white transition-colors cursor-pointer flex items-center justify-center"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-xs">close</span>
                </button>
              )}
            </div>
          </div>
          <div className="space-y-1 max-h-40 overflow-y-auto">
            {initiativeTokens.map((tok) => {
              const isTurn = masterMap.activeTurnTokenId === tok.id
              return (
                <button
                  key={`init-${tok.id}`}
                  type="button"
                  onClick={() => {
                    onSetActiveTurnToken(tok.id)
                    onSelectToken(tok.id)
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1 rounded-lg text-[11px] border transition-colors cursor-pointer ${
                    isTurn
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-200 font-bold'
                      : 'bg-black/25 border-white/5 text-tertiary hover:text-on-surface'
                  }`}
                >
                  <span className="truncate inline-flex items-center gap-1">
                    {isTurn && (
                      <span aria-hidden="true" className="material-symbols-outlined text-xs shrink-0">star</span>
                    )}
                    <span className="truncate">{tok.name}</span>
                  </span>
                  <span className="font-mono text-[10px]">
                    {tok.initiative !== undefined ? tok.initiative : '—'}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {/* Grid & Vision Range Calibration */}
      {gridDraft && (
        <section className="rounded-2xl bg-surface-container/85 backdrop-blur-md border border-white/10 p-4 space-y-2.5">
          <h2 className="font-headline text-xs font-bold uppercase tracking-widest text-primary">
            {t('battlemap.gridSettings')}
          </h2>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <label className="space-y-1">
              <span className="text-[10px] text-tertiary uppercase">{t('battlemap.cols')}</span>
              <input
                type="number"
                min={4}
                max={80}
                value={gridDraft.cols}
                data-testid="grid-cols-input"
                onChange={(e) => onGridDraftChange({ cols: e.target.value })}
                onBlur={onGridBlur}
                className="w-full rounded-lg bg-black/40 border border-white/10 px-2 py-1 font-mono text-on-surface"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-tertiary uppercase">{t('battlemap.rows')}</span>
              <input
                type="number"
                min={4}
                max={80}
                value={gridDraft.rows}
                data-testid="grid-rows-input"
                onChange={(e) => onGridDraftChange({ rows: e.target.value })}
                onBlur={onGridBlur}
                className="w-full rounded-lg bg-black/40 border border-white/10 px-2 py-1 font-mono text-on-surface"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-tertiary uppercase">
                {t('battlemap.cellSizePx')}
              </span>
              <input
                type="number"
                min={12}
                max={512}
                value={gridDraft.cellSizePx}
                onChange={(e) => onGridDraftChange({ cellSizePx: e.target.value })}
                onBlur={onGridBlur}
                className="w-full rounded-lg bg-black/40 border border-white/10 px-2 py-1 font-mono text-on-surface"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-tertiary uppercase">
                {t('battlemap.visionRange')}
              </span>
              <input
                type="number"
                min={1}
                max={40}
                value={gridDraft.visionRangeCells}
                data-testid="vision-range-input"
                onChange={(e) => onGridDraftChange({ visionRangeCells: e.target.value })}
                onBlur={onGridBlur}
                className="w-full rounded-lg bg-black/40 border border-white/10 px-2 py-1 font-mono text-primary font-bold"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-tertiary uppercase">
                {t('battlemap.offsetX')}
              </span>
              <input
                type="number"
                value={gridDraft.offsetX}
                onChange={(e) => onGridDraftChange({ offsetX: e.target.value })}
                onBlur={onGridBlur}
                className="w-full rounded-lg bg-black/40 border border-white/10 px-2 py-1 font-mono text-on-surface"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-tertiary uppercase">
                {t('battlemap.offsetY')}
              </span>
              <input
                type="number"
                value={gridDraft.offsetY}
                onChange={(e) => onGridDraftChange({ offsetY: e.target.value })}
                onBlur={onGridBlur}
                className="w-full rounded-lg bg-black/40 border border-white/10 px-2 py-1 font-mono text-on-surface"
              />
            </label>
          </div>

          <div className="space-y-2 pt-1 border-t border-white/10 text-xs">
            <label className="block space-y-1">
              <span className="text-[10px] text-tertiary uppercase">
                {t('battlemap.coneAngle')}
              </span>
              <select
                value={gridDraft.coneAngleDeg}
                data-testid="vision-cone-select"
                onChange={(e) =>
                  onGridDraftChange({ coneAngleDeg: Number(e.target.value) }, true)
                }
                className="w-full rounded-lg bg-black/40 border border-white/10 px-2 py-1.5 text-xs text-on-surface"
              >
                <option value={90}>90°</option>
                <option value={120}>120°</option>
                <option value={180}>180°</option>
                <option value={360}>{t('battlemap.cone360')}</option>
              </select>
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between text-[10px] text-tertiary uppercase">
                <span>{t('battlemap.gridOpacity')}</span>
                <span className="font-mono text-on-surface">
                  {Math.round(gridDraft.gridOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={gridDraft.gridOpacity}
                data-testid="grid-opacity-input"
                onChange={(e) =>
                  onGridDraftChange({ gridOpacity: Number(e.target.value) })
                }
                className="w-full accent-primary cursor-pointer"
              />
            </label>

            <label className="flex items-center gap-2 text-[11px] text-tertiary cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={gridDraft.allowPlayerDoors}
                data-testid="allow-player-doors-checkbox"
                onChange={(e) =>
                  onGridDraftChange({ allowPlayerDoors: e.target.checked }, true)
                }
              />
              <span>{t('battlemap.allowPlayerDoors')}</span>
            </label>
          </div>
        </section>
      )}
    </>
  )
}
