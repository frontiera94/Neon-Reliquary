import { useTranslation } from '../../../i18n'
import type { CalibrateBox, MasterMapTool } from './types'

interface ViewportControlsOverlayProps {
  zoom: number
  isFullscreen: boolean
  isWallDrawingMode: boolean
  masterTool: MasterMapTool
  isCalibrateMode: boolean
  calBox: CalibrateBox | null
  onZoomOut: () => void
  onZoomIn: () => void
  onFitToScreen: () => void
  onResetZoom: () => void
  onCenterSelected: () => void
  onToggleFullscreen: () => void
  onApplyCalibration: () => void
  onCancelCalibration: () => void
  onPanDelta: (dx: number, dy: number) => void
}

export function ViewportControlsOverlay({
  zoom,
  isFullscreen,
  isWallDrawingMode,
  masterTool,
  isCalibrateMode,
  calBox,
  onZoomOut,
  onZoomIn,
  onFitToScreen,
  onResetZoom,
  onCenterSelected,
  onToggleFullscreen,
  onApplyCalibration,
  onCancelCalibration,
  onPanDelta,
}: ViewportControlsOverlayProps) {
  const { t } = useTranslation()

  return (
    <>
      {/* Floating Zoom, Camera & Fullscreen Controls */}
      <div className="absolute top-3 right-3 z-30 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-surface-container/90 backdrop-blur-md border border-white/10 shadow-lg">
        <button
          type="button"
          onClick={onZoomOut}
          aria-label={t('battlemap.zoomOut')}
          title={t('battlemap.zoomOut')}
          className="px-2 py-1 rounded-lg text-xs font-mono text-tertiary hover:text-primary hover:bg-white/5 transition-colors cursor-pointer"
        >
          −
        </button>
        <span className="font-mono text-[11px] text-on-surface min-w-[42px] text-center">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={onZoomIn}
          aria-label={t('battlemap.zoomIn')}
          title={t('battlemap.zoomIn')}
          className="px-2 py-1 rounded-lg text-xs font-mono text-tertiary hover:text-primary hover:bg-white/5 transition-colors cursor-pointer"
        >
          +
        </button>
        <div className="w-px h-4 bg-white/10 mx-0.5" />
        <button
          type="button"
          data-testid="viewport-fit-btn"
          onClick={onFitToScreen}
          aria-label={t('battlemap.fitToScreen')}
          title={t('battlemap.fitToScreen')}
          className="px-2 py-1 rounded-lg text-[10px] font-label uppercase tracking-wider text-tertiary hover:text-primary hover:bg-white/5 transition-colors cursor-pointer"
        >
          FIT
        </button>
        <button
          type="button"
          onClick={onResetZoom}
          aria-label={t('battlemap.resetZoom')}
          title={t('battlemap.resetZoom')}
          className="px-2 py-1 rounded-lg text-[10px] font-label uppercase tracking-wider text-tertiary hover:text-primary hover:bg-white/5 transition-colors cursor-pointer"
        >
          1:1
        </button>
        <button
          type="button"
          onClick={onCenterSelected}
          aria-label={t('battlemap.centerOnActive')}
          title={t('battlemap.centerOnActive')}
          className="px-2 py-1 rounded-lg text-[10px] font-label uppercase tracking-wider text-primary bg-primary/10 border border-primary/30 hover:bg-primary/20 transition-colors cursor-pointer"
        >
          ⌖
        </button>
        <button
          type="button"
          data-testid="viewport-fullscreen-btn"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? t('battlemap.exitFullscreen') : t('battlemap.fullscreen')}
          title={isFullscreen ? t('battlemap.exitFullscreen') : t('battlemap.fullscreen')}
          className="px-2 py-1 rounded-lg text-xs text-tertiary hover:text-primary hover:bg-white/5 transition-colors cursor-pointer"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-sm leading-none align-middle">
            {isFullscreen ? 'fullscreen_exit' : 'fullscreen'}
          </span>
        </button>
      </div>

      {/* Polyline hint when drawing walls */}
      {isWallDrawingMode && masterTool === 'wall' && (
        <div className="absolute top-3 left-3 z-30 px-3 py-1.5 rounded-xl bg-black/75 border border-primary/30 text-[10px] text-primary/90 pointer-events-none">
          {t('battlemap.polylineHint')}
        </div>
      )}

      {/* Calibration floating Apply/Cancel bar */}
      {isCalibrateMode && (
        <div className="absolute top-3 left-3 z-30 flex items-center gap-2 px-3 py-2 rounded-xl bg-surface-container/95 border border-primary/40 shadow-lg text-xs">
          <span className="text-[11px] text-on-surface max-w-[260px]">
            {t('battlemap.calibrateHint')}
          </span>
          {calBox && calBox.w >= 18 && calBox.h >= 18 && (
            <>
              <button
                type="button"
                data-testid="calibrate-apply-btn"
                onClick={onApplyCalibration}
                className="px-2.5 py-1 rounded-lg bg-primary/20 border border-primary/50 text-primary font-bold uppercase text-[10px] transition-colors cursor-pointer"
              >
                {t('battlemap.calibrateApply')}
              </button>
              <button
                type="button"
                onClick={onCancelCalibration}
                className="px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-tertiary text-[10px] uppercase transition-colors cursor-pointer"
              >
                {t('battlemap.calibrateCancel')}
              </button>
            </>
          )}
        </div>
      )}

      {/* Pan Bar (arrow pan nudges for touch/trackpad convenience) */}
      <div className="absolute bottom-3 right-3 z-30 flex items-center gap-1 px-2 py-1 rounded-xl bg-surface-container/85 backdrop-blur-md border border-white/10 text-xs text-tertiary">
        <button
          type="button"
          onClick={() => onPanDelta(96, 0)}
          className="px-1.5 py-0.5 hover:text-primary transition-colors cursor-pointer"
          aria-label={t('battlemap.panLeft')}
        >
          ◀
        </button>
        <button
          type="button"
          onClick={() => onPanDelta(0, 96)}
          className="px-1.5 py-0.5 hover:text-primary transition-colors cursor-pointer"
          aria-label={t('battlemap.panUp')}
        >
          ▲
        </button>
        <button
          type="button"
          onClick={() => onPanDelta(0, -96)}
          className="px-1.5 py-0.5 hover:text-primary transition-colors cursor-pointer"
          aria-label={t('battlemap.panDown')}
        >
          ▼
        </button>
        <button
          type="button"
          onClick={() => onPanDelta(-96, 0)}
          className="px-1.5 py-0.5 hover:text-primary transition-colors cursor-pointer"
          aria-label={t('battlemap.panRight')}
        >
          ▶
        </button>
      </div>
    </>
  )
}
