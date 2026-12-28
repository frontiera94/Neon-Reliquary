import type { AoEShape, TokenAccentColor } from '../../../types/map'
import type { FogBrushSize, MasterMapTool } from '../BattlemapViewport'
import { useTranslation } from '../../../i18n'

const AOE_RADIUS_OPTIONS = [10, 15, 20, 30, 60] as const

interface MasterTacticalToolbarProps {
  masterTool: MasterMapTool
  snapWallsToGrid: boolean
  fogBrushSize: FogBrushSize
  aoeShape: AoEShape
  aoeRadiusFeet: number
  aoeColor: TokenAccentColor
  canUndoCurrentMap: boolean
  onSelectTool: (tool: MasterMapTool) => void
  onToggleWallSnap: () => void
  onSelectFogBrushSize: (size: FogBrushSize) => void
  onSelectAoeShape: (shape: AoEShape) => void
  onSelectAoeRadius: (radius: number) => void
  onSelectAoeColor: (color: TokenAccentColor) => void
  onClearAoE: () => void
  onUndo: () => void
  onFogOverride: (mode: 'revealAll' | 'hideAll' | 'reset') => void
}

export function MasterTacticalToolbar({
  masterTool,
  snapWallsToGrid,
  fogBrushSize,
  aoeShape,
  aoeRadiusFeet,
  aoeColor,
  canUndoCurrentMap,
  onSelectTool,
  onToggleWallSnap,
  onSelectFogBrushSize,
  onSelectAoeShape,
  onSelectAoeRadius,
  onSelectAoeColor,
  onClearAoE,
  onUndo,
  onFogOverride,
}: MasterTacticalToolbarProps) {
  const { t } = useTranslation()

  const toolButtons: { key: MasterMapTool; icon: string; label: string }[] = [
    { key: 'select', icon: 'open_with', label: t('battlemap.toolSelect') },
    { key: 'wall', icon: 'fence', label: t('battlemap.toolWall') },
    { key: 'door', icon: 'door_front', label: t('battlemap.toolDoor') },
    { key: 'eraseWall', icon: 'ink_eraser', label: t('battlemap.toolEraseWall') },
    { key: 'fogReveal', icon: 'visibility', label: t('battlemap.toolFogReveal') },
    { key: 'fogHide', icon: 'visibility_off', label: t('battlemap.toolFogHide') },
    { key: 'ping', icon: 'radar', label: t('battlemap.toolPing') },
    { key: 'ruler', icon: 'straighten', label: t('battlemap.toolRuler') },
    { key: 'aoe', icon: 'flare', label: t('battlemap.toolAoE') },
    { key: 'calibrate', icon: 'grid_on', label: t('battlemap.toolCalibrate') },
  ]

  return (
    <div className="rounded-2xl bg-surface-container/85 backdrop-blur-md border border-white/10 p-2.5 flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {toolButtons.map((btn) => {
          const active = masterTool === btn.key
          return (
            <button
              key={btn.key}
              type="button"
              data-testid={`master-tool-${btn.key}`}
              onClick={() => onSelectTool(btn.key)}
              className={`px-2.5 py-1.5 rounded-xl font-label text-[11px] uppercase tracking-wider flex items-center gap-1 border transition-colors cursor-pointer ${
                active
                  ? 'bg-primary/20 text-primary border-primary/50 font-bold shadow-[0_0_12px_rgba(0,240,255,0.25)]'
                  : 'bg-surface-container-high/50 text-tertiary border-white/10 hover:text-white'
              }`}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-sm">{btn.icon}</span>
              <span>{btn.label}</span>
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {(masterTool === 'wall' || masterTool === 'door') && (
          <button
            type="button"
            data-testid="toggle-wall-snap"
            onClick={onToggleWallSnap}
            className={`px-2.5 py-1.5 rounded-xl font-label text-[10px] uppercase tracking-wider border transition-colors cursor-pointer ${
              snapWallsToGrid
                ? 'bg-secondary/20 text-secondary border-secondary/45 font-bold'
                : 'bg-surface-container-high/60 text-tertiary border-white/10'
            }`}
          >
            {snapWallsToGrid ? t('battlemap.snapToGrid') : t('battlemap.freeAngleWalls')}
          </button>
        )}

        {(masterTool === 'fogReveal' || masterTool === 'fogHide') && (
          <div className="flex items-center gap-1 px-1.5 py-1 rounded-xl bg-surface-container-high/60 border border-white/10">
            <span className="text-[10px] text-tertiary uppercase px-1">
              {t('battlemap.fogBrush')}
            </span>
            {([1, 3, 5] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                data-testid={`fog-brush-${sz}`}
                onClick={() => onSelectFogBrushSize(sz)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                  fogBrushSize === sz
                    ? 'bg-primary/25 text-primary border border-primary/50'
                    : 'text-tertiary hover:text-white'
                }`}
              >
                {sz}×{sz}
              </button>
            ))}
          </div>
        )}

        {masterTool === 'aoe' && (
          <div
            data-testid="aoe-config-bar"
            className="flex flex-wrap items-center gap-1.5 px-2 py-1 rounded-xl bg-surface-container-high/60 border border-amber-400/30"
          >
            {(['burst', 'cone', 'line'] as const).map((shape) => (
              <button
                key={shape}
                type="button"
                data-testid={`aoe-shape-${shape}`}
                onClick={() => onSelectAoeShape(shape)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase transition-colors cursor-pointer ${
                  aoeShape === shape
                    ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                    : 'text-tertiary hover:text-white'
                }`}
              >
                {shape === 'burst'
                  ? t('battlemap.aoeBurst')
                  : shape === 'cone'
                    ? t('battlemap.aoeCone')
                    : t('battlemap.aoeLine')}
              </button>
            ))}
            <select
              value={aoeRadiusFeet}
              data-testid="aoe-radius-select"
              aria-label={t('battlemap.aoeRadiusFeet')}
              onChange={(e) => onSelectAoeRadius(Number(e.target.value))}
              className="rounded bg-black/50 border border-white/10 px-1.5 py-0.5 text-[10px] font-mono text-on-surface"
            >
              {AOE_RADIUS_OPTIONS.map((ft) => (
                <option key={ft} value={ft}>
                  {ft} ft
                </option>
              ))}
            </select>
            <div className="flex items-center gap-0.5">
              {(['amber', 'crimson', 'cyan', 'magenta', 'emerald'] as const).map((col) => (
                <button
                  key={col}
                  type="button"
                  aria-label={`AoE color ${col}`}
                  aria-pressed={aoeColor === col}
                  onClick={() => onSelectAoeColor(col)}
                  className={`w-3.5 h-3.5 rounded-full border cursor-pointer ${
                    aoeColor === col ? 'border-white scale-110' : 'border-white/20 opacity-65'
                  }`}
                  style={{
                    backgroundColor:
                      col === 'crimson'
                        ? '#ff4b60'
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
            <button
              type="button"
              data-testid="clear-aoe-btn"
              onClick={onClearAoE}
              className="px-2 py-0.5 rounded bg-error/20 border border-error/40 text-error text-[10px] font-bold uppercase cursor-pointer"
            >
              {t('battlemap.aoeClearAll')}
            </button>
          </div>
        )}

        <button
          type="button"
          data-testid="master-undo-btn"
          disabled={!canUndoCurrentMap}
          onClick={onUndo}
          className="px-2.5 py-1.5 rounded-xl bg-surface-container-high/60 border border-white/10 hover:border-primary/50 text-on-surface font-label text-[10px] uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-xs">undo</span>
          <span>{t('battlemap.undoAction')}</span>
        </button>

        <button
          type="button"
          data-testid="reveal-all-fog-btn"
          onClick={() => onFogOverride('revealAll')}
          className="px-2.5 py-1.5 rounded-xl bg-surface-container-high/60 border border-white/10 hover:border-emerald-400/50 text-emerald-300 font-label text-[10px] uppercase tracking-wider transition-colors cursor-pointer"
        >
          {t('battlemap.revealAllFog')}
        </button>

        <button
          type="button"
          data-testid="hide-all-fog-btn"
          onClick={() => onFogOverride('hideAll')}
          className="px-2.5 py-1.5 rounded-xl bg-surface-container-high/60 border border-white/10 hover:border-error/50 text-error font-label text-[10px] uppercase tracking-wider transition-colors cursor-pointer"
        >
          {t('battlemap.hideAllFog')}
        </button>

        <button
          type="button"
          data-testid="reset-fog-btn"
          onClick={() => onFogOverride('reset')}
          className="px-2.5 py-1.5 rounded-xl bg-surface-container-high/60 border border-white/10 hover:border-amber-400/50 text-amber-300 font-label text-[10px] uppercase tracking-wider transition-colors cursor-pointer"
        >
          {t('battlemap.resetFog')}
        </button>
      </div>
    </div>
  )
}
