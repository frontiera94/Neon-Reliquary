import type {
  AoEShape,
  AoETemplate,
  EnemyHealthStatus,
  FacingDirectionDeg,
  MapToken,
  MapWallSegment,
  TacticalMapState,
  TokenAccentColor,
} from '../../../types/map'

export type MasterMapTool =
  | 'select'
  | 'wall'
  | 'door'
  | 'eraseWall'
  | 'fogReveal'
  | 'fogHide'
  | 'ping'
  | 'ruler'
  | 'aoe'
  | 'calibrate'

export type PlayerMapTool = 'move' | 'ping' | 'ruler'

export type FogBrushSize = 1 | 3 | 5

export const ACCENT_HEX: Record<TokenAccentColor, string> = {
  cyan: '#00f0ff',
  magenta: '#d946ef',
  crimson: '#ff4b60',
  violet: '#a855f7',
  amber: '#fbbf24',
  emerald: '#10b981',
}

export const ENEMY_STATUS_STYLE: Record<
  EnemyHealthStatus,
  { color: string; labelKey: string }
> = {
  healthy: { color: '#10b981', labelKey: 'battlemap.enemyHealthy' },
  wounded: { color: '#fbbf24', labelKey: 'battlemap.enemyWounded' },
  critical: { color: '#ff4b60', labelKey: 'battlemap.enemyCritical' },
  defeated: { color: '#64748b', labelKey: 'battlemap.enemyDefeated' },
}

export const MIN_ZOOM = 0.35
export const MAX_ZOOM = 2.75
export const DRAG_THRESHOLD_PX = 5
export const CLIENT_PING_TTL_MS = 8500

export function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(z.toFixed(2))))
}

export function clampInt(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)))
}

export function tryCapturePointer(el: HTMLElement | null, pointerId: number) {
  try {
    el?.setPointerCapture?.(pointerId)
  } catch {
    // Ignore in environments where pointer capture is unavailable (e.g. JSDOM)
  }
}

export function tryReleasePointer(el: HTMLElement | null, pointerId: number) {
  try {
    if (el?.hasPointerCapture?.(pointerId)) {
      el.releasePointerCapture(pointerId)
    }
  } catch {
    // Ignore
  }
}

export interface BattlemapViewportProps {
  map: TacticalMapState
  imageUrl: string
  role: 'player' | 'master'
  selectedTokenId: string | null
  onSelectToken: (tokenId: string | null) => void
  onMoveToken: (tokenId: string, col: number, row: number) => void
  onCellPing: (col: number, row: number) => void
  pingMode?: boolean
  playerTool?: PlayerMapTool
  masterTool?: MasterMapTool
  snapWallsToGrid?: boolean
  fogBrushSize?: FogBrushSize
  serverClockOffsetMs?: number
  onRotateSelectedToken?: (deg: FacingDirectionDeg) => void
  onUndo?: () => void
  highlightedWallId?: string | null
  aoeConfig?: { shape: AoEShape; radiusFeet: number; color: TokenAccentColor }
  onPlaceAoE?: (template: Omit<AoETemplate, 'id' | 'createdAt'>) => void
  onCalibrateGrid?: (patch: {
    cellSizePx: number
    offsetX: number
    offsetY: number
    cols: number
    rows: number
  }) => void
  onViewportCenterChange?: (cell: { col: number; row: number }) => void
  onAddWall?: (segment: Omit<MapWallSegment, 'id'>) => void
  onDeleteWall?: (wallId: string) => void
  onToggleDoor?: (wallId: string) => void
  onFogPaintCells?: (cells: string[], mode: 'reveal' | 'hide') => void
}

export interface TokenDragState {
  tokenId: string
  startX: number
  startY: number
  col: number
  row: number
  size: 1 | 2 | 3
  color: TokenAccentColor
  active: boolean
}

export interface PanCandidateState {
  pointerId: number
  startX: number
  startY: number
  panX: number
  panY: number
  active: boolean
}

export interface CalibrateRect {
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface CalibrateBox {
  x: number
  y: number
  w: number
  h: number
}

export interface RenderedTemplateItem {
  tpl: AoETemplate
  path: string
  hex: string
}

export interface MovePreviewData {
  ok: boolean
  distanceFeet: number
  points: string
  labelX: number
  labelY: number
  color: string
}

export interface RulerStatsData {
  feet: number
  los: boolean
  x1: number
  y1: number
  x2: number
  y2: number
  mx: number
  my: number
}

export interface AlliedVisionCone {
  token: MapToken
  points: Array<{ x: number; y: number }>
}
