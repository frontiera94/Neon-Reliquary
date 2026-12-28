import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type {
  AoEShape,
  AoETemplate,
  EnemyHealthStatus,
  FacingDirectionDeg,
  MapToken,
  MapWallSegment,
  TacticalMapState,
  TokenAccentColor,
} from '../../types/map'
import {
  cellKey,
  computeAoECells,
  computeEnemyHealthStatus,
  computePF1eDistanceFeet,
  computePartyVisibility,
  computeReachableCellsPF1e,
  computeTokenVisionPolygon,
  getTokenOccupiedCells,
  hasLineOfSight,
  isCellInBounds,
  isEnemyVisibleToParty,
  isWallVisibleToParty,
  parseCellKey,
  rotateFacingStep,
  snapGridCoordinate,
  validatePlayerTokenMove,
} from '../../lib/battlemap-engine'
import { useCharacterStore } from '../../store/useCharacterStore'
import { useSessionStore } from '../../store/useSessionStore'
import { getCharacterLore } from '../../lib/character-lore'
import { CharacterEmblem } from '../character/CharacterEmblem'
import { useTranslation, getConditionInfo } from '../../i18n'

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

const ACCENT_HEX: Record<TokenAccentColor, string> = {
  cyan: '#00f0ff',
  magenta: '#d946ef',
  crimson: '#ff4b60',
  violet: '#a855f7',
  amber: '#fbbf24',
  emerald: '#10b981',
}

const ENEMY_STATUS_STYLE: Record<
  EnemyHealthStatus,
  { color: string; labelKey: string }
> = {
  healthy: { color: '#10b981', labelKey: 'battlemap.enemyHealthy' },
  wounded: { color: '#fbbf24', labelKey: 'battlemap.enemyWounded' },
  critical: { color: '#ff4b60', labelKey: 'battlemap.enemyCritical' },
  defeated: { color: '#64748b', labelKey: 'battlemap.enemyDefeated' },
}

const MIN_ZOOM = 0.35
const MAX_ZOOM = 2.75
const DRAG_THRESHOLD_PX = 5
const CLIENT_PING_TTL_MS = 8500

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(z.toFixed(2))))
}

function clampInt(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)))
}

function tryCapturePointer(el: HTMLElement | null, pointerId: number) {
  try {
    el?.setPointerCapture?.(pointerId)
  } catch {
    // Ignore in environments where pointer capture is unavailable (e.g. JSDOM)
  }
}

function tryReleasePointer(el: HTMLElement | null, pointerId: number) {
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

interface TokenDragState {
  tokenId: string
  startX: number
  startY: number
  col: number
  row: number
  size: 1 | 2 | 3
  color: TokenAccentColor
  active: boolean
}

interface PanCandidateState {
  pointerId: number
  startX: number
  startY: number
  panX: number
  panY: number
  active: boolean
}

interface CalibrateRect {
  x1: number
  y1: number
  x2: number
  y2: number
}

export function BattlemapViewport({
  map,
  imageUrl,
  role,
  selectedTokenId,
  onSelectToken,
  onMoveToken,
  onCellPing,
  pingMode = false,
  playerTool = 'move',
  masterTool = 'select',
  snapWallsToGrid = true,
  fogBrushSize = 1,
  serverClockOffsetMs = 0,
  onRotateSelectedToken,
  onUndo,
  highlightedWallId = null,
  aoeConfig = { shape: 'burst', radiusFeet: 20, color: 'amber' },
  onPlaceAoE,
  onCalibrateGrid,
  onViewportCenterChange,
  onAddWall,
  onDeleteWall,
  onToggleDoor,
  onFogPaintCells,
}: BattlemapViewportProps) {
  const { t, locale } = useTranslation()
  const characters = useCharacterStore((s) => s.characters)
  const sessions = useSessionStore((s) => s.sessions)
  const gridPatternId = useId().replace(/:/g, '_')

  const containerRef = useRef<HTMLDivElement | null>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 16, y: 16 })
  const [isFullscreen, setIsFullscreen] = useState(false)
  const cameraRef = useRef({ zoom: 1, pan: { x: 16, y: 16 } })
  const lastFittedMapIdRef = useRef<string | null>(null)
  const lastReportedCenterRef = useRef<string>('')
  const onViewportCenterChangeRef = useRef(onViewportCenterChange)

  useEffect(() => {
    onViewportCenterChangeRef.current = onViewportCenterChange
  }, [onViewportCenterChange])

  useEffect(() => {
    cameraRef.current = { zoom, pan }
  }, [zoom, pan])

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map())
  const pinchStateRef = useRef<{
    dist: number
    zoom: number
    panX: number
    panY: number
    midX: number
    midY: number
  } | null>(null)
  const panCandidateRef = useRef<PanCandidateState | null>(null)
  const [isPanning, setIsPanning] = useState(false)

  const [dragState, setDragState] = useState<TokenDragState | null>(null)
  const dragStateRef = useRef<TokenDragState | null>(null)
  const updateDragState = useCallback((next: TokenDragState | null) => {
    dragStateRef.current = next
    setDragState(next)
  }, [])

  const fogStrokeRef = useRef<Set<string> | null>(null)
  const [fogPreviewCells, setFogPreviewCells] = useState<string[]>([])
  const [hoverCell, setHoverCell] = useState<{ col: number; row: number } | null>(null)

  const suppressNextClickRef = useRef(false)
  const [wallAnchorState, setWallAnchorState] = useState<{
    mapId: string
    tool: MasterMapTool
    x: number
    y: number
  } | null>(null)
  const [wallPreviewState, setWallPreviewState] = useState<{
    mapId: string
    tool: MasterMapTool
    x: number
    y: number
  } | null>(null)
  const wallAnchor = useMemo(
    () =>
      wallAnchorState && wallAnchorState.mapId === map.id && wallAnchorState.tool === masterTool
        ? { x: wallAnchorState.x, y: wallAnchorState.y }
        : null,
    [wallAnchorState, map.id, masterTool]
  )
  const wallPreview = useMemo(
    () =>
      wallPreviewState && wallPreviewState.mapId === map.id && wallPreviewState.tool === masterTool
        ? { x: wallPreviewState.x, y: wallPreviewState.y }
        : null,
    [wallPreviewState, map.id, masterTool]
  )

  // Ruler state (scoped to mapId so leaving ruler mode or switching maps auto-clears without effect setState)
  const [rulerState, setRulerState] = useState<{
    mapId: string
    start: { col: number; row: number }
    end: { col: number; row: number }
    locked: boolean
  } | null>(null)

  // AoE placement origin (for cone/line)
  const [aoeOriginState, setAoeOriginState] = useState<{
    mapId: string
    col: number
    row: number
  } | null>(null)

  // Visual 3x3 calibration drag rectangle (raw stage pixels)
  const calibrateDraggingRef = useRef(false)
  const [calibrateRectState, setCalibrateRectState] = useState<{
    mapId: string
    rect: CalibrateRect
  } | null>(null)

  const [now, setNow] = useState(() => Date.now())

  const { grid, walls, tokens, fog, pings } = map
  const cellPx = grid.cellSizePx
  const gridWidthPx = grid.cols * cellPx
  const gridHeightPx = grid.rows * cellPx
  const stageWidth = Math.max(map.imageWidth || gridWidthPx, grid.offsetX + gridWidthPx)
  const stageHeight = Math.max(map.imageHeight || gridHeightPx, grid.offsetY + gridHeightPx)

  const effectivePingMode =
    role === 'player' ? pingMode || playerTool === 'ping' : pingMode || masterTool === 'ping'
  const isRulerMode =
    (role === 'player' && playerTool === 'ruler') ||
    (role === 'master' && masterTool === 'ruler')
  const isWallDrawingMode = role === 'master' && (masterTool === 'wall' || masterTool === 'door')
  const isFogPaintingMode =
    role === 'master' && (masterTool === 'fogReveal' || masterTool === 'fogHide')
  const isAoEMode = role === 'master' && masterTool === 'aoe'
  const isCalibrateMode = role === 'master' && masterTool === 'calibrate'

  const rulerStart = isRulerMode && rulerState?.mapId === map.id ? rulerState.start : null
  const rulerEnd = isRulerMode && rulerState?.mapId === map.id ? rulerState.end : null
  const rulerLocked = isRulerMode && rulerState?.mapId === map.id ? rulerState.locked : false
  const aoeOrigin = useMemo(
    () =>
      isAoEMode && aoeOriginState?.mapId === map.id
        ? { col: aoeOriginState.col, row: aoeOriginState.row }
        : null,
    [isAoEMode, aoeOriginState, map.id]
  )
  const calibrateRect =
    isCalibrateMode && calibrateRectState?.mapId === map.id ? calibrateRectState.rect : null

  const setRulerStart = useCallback(
    (pt: { col: number; row: number } | null) => {
      if (!pt) {
        setRulerState(null)
        return
      }
      setRulerState((prev) => ({
        mapId: map.id,
        start: pt,
        end: prev?.mapId === map.id ? prev.end : pt,
        locked: false,
      }))
    },
    [map.id]
  )

  const setRulerEnd = useCallback(
    (pt: { col: number; row: number } | null) => {
      if (!pt) {
        setRulerState(null)
        return
      }
      setRulerState((prev) =>
        prev && prev.mapId === map.id ? { ...prev, end: pt } : prev
      )
    },
    [map.id]
  )

  const setRulerLocked = useCallback(
    (locked: boolean) => {
      setRulerState((prev) =>
        prev && prev.mapId === map.id ? { ...prev, locked } : prev
      )
    },
    [map.id]
  )

  const setAoeOrigin = useCallback(
    (pt: { col: number; row: number } | null) => {
      setAoeOriginState(pt ? { mapId: map.id, col: pt.col, row: pt.row } : null)
    },
    [map.id]
  )

  const setCalibrateRect = useCallback(
    (next: CalibrateRect | null | ((prev: CalibrateRect | null) => CalibrateRect | null)) => {
      setCalibrateRectState((prev) => {
        const cur = prev && prev.mapId === map.id ? prev.rect : null
        const resolved = typeof next === 'function' ? next(cur) : next
        return resolved ? { mapId: map.id, rect: resolved } : null
      })
    },
    [map.id]
  )

  const fitToScreen = useCallback(() => {
    const container = containerRef.current
    if (!container) return
    const rect = container.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const fitZoom = Math.max(
      MIN_ZOOM,
      Math.min(
        1.5,
        Number(
          Math.min((rect.width - 32) / stageWidth, (rect.height - 32) / stageHeight).toFixed(2)
        )
      )
    )
    setZoom(fitZoom)
    setPan({
      x: Math.round((rect.width - stageWidth * fitZoom) / 2),
      y: Math.round((rect.height - stageHeight * fitZoom) / 2),
    })
  }, [stageWidth, stageHeight])

  // Auto-fit strictly when switching to a DIFFERENT map (never reset camera during grid calibration)
  useEffect(() => {
    if (lastFittedMapIdRef.current === map.id) return
    lastFittedMapIdRef.current = map.id
    fitToScreen()
  }, [map.id, fitToScreen])

  // Report visible viewport center cell for smart enemy spawning
  useEffect(() => {
    const cb = onViewportCenterChangeRef.current
    const container = containerRef.current
    if (!cb || !container) return
    const rect = container.getBoundingClientRect()
    const viewW = rect.width || 800
    const viewH = rect.height || 600
    const stageX = (viewW / 2 - pan.x) / zoom
    const stageY = (viewH / 2 - pan.y) / zoom
    const col = clampInt(Math.floor((stageX - grid.offsetX) / cellPx), 0, grid.cols - 1)
    const row = clampInt(Math.floor((stageY - grid.offsetY) / cellPx), 0, grid.rows - 1)
    const key = `${col},${row}`
    if (lastReportedCenterRef.current !== key) {
      lastReportedCenterRef.current = key
      cb({ col, row })
    }
  }, [pan.x, pan.y, zoom, grid.offsetX, grid.offsetY, grid.cols, grid.rows, cellPx])

  // Clear calibration drag flag when leaving calibrate mode
  useEffect(() => {
    if (!isCalibrateMode) {
      calibrateDraggingRef.current = false
    }
  }, [isCalibrateMode])

  // Sync native fullscreen exit
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false)
      }
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  const toggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => {
      const next = !prev
      if (next) {
        containerRef.current?.requestFullscreen?.().catch(() => {})
      } else if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {})
      }
      return next
    })
  }, [])

  // Local ping expiry timer (active only while pings exist)
  useEffect(() => {
    if (pings.length === 0) return
    const timer = setInterval(() => {
      setNow(Date.now())
    }, 1000)
    return () => clearInterval(timer)
  }, [pings.length])

  // Non-passive wheel listener for smooth cursor-centered zoom without scrolling page
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = container.getBoundingClientRect()
      const { zoom: prevZoom, pan: prevPan } = cameraRef.current
      const factor = e.deltaY < 0 ? 1.12 : 0.89
      const nextZoom = clampZoom(prevZoom * factor)
      if (nextZoom === prevZoom) return

      const mouseX = e.clientX - rect.left
      const mouseY = e.clientY - rect.top
      const scale = nextZoom / prevZoom
      setZoom(nextZoom)
      setPan({
        x: Math.round(mouseX - (mouseX - prevPan.x) * scale),
        y: Math.round(mouseY - (mouseY - prevPan.y) * scale),
      })
    }
    container.addEventListener('wheel', onWheel, { passive: false })
    return () => container.removeEventListener('wheel', onWheel)
  }, [])

  const scheduleResetSuppressClick = () => {
    suppressNextClickRef.current = true
    setTimeout(() => {
      suppressNextClickRef.current = false
    }, 0)
  }

  const visibility = useMemo(
    () => computePartyVisibility(tokens, grid, walls, fog),
    [tokens, grid, walls, fog]
  )

  const selectedToken = useMemo(
    () => tokens.find((tok) => tok.id === selectedTokenId) ?? null,
    [tokens, selectedTokenId]
  )

  const selectedTokenSpeedFeet = useMemo(() => {
    if (!selectedToken) return 30
    if (selectedToken.type === 'pc' && selectedToken.characterId) {
      const char = characters.find((c) => c.id === selectedToken.characterId)
      if (char) return char.speed
    }
    return selectedToken.speedFeet ?? 30
  }, [selectedToken, characters])

  const visibleEnemyCellSet = useMemo(() => {
    const set = new Set<string>()
    for (const tok of tokens) {
      if (tok.type !== 'enemy') continue
      if (role === 'master' || isEnemyVisibleToParty(tok, visibility.visibleSet)) {
        for (const c of getTokenOccupiedCells(tok)) {
          set.add(cellKey(c.col, c.row))
        }
      }
    }
    return set
  }, [tokens, role, visibility.visibleSet])

  const otherTokenCellSet = useMemo(() => {
    const set = new Set<string>()
    if (!selectedToken) return set
    for (const tok of tokens) {
      if (tok.id === selectedToken.id) continue
      if (tok.type === 'enemy') continue
      for (const c of getTokenOccupiedCells(tok)) {
        set.add(cellKey(c.col, c.row))
      }
    }
    return set
  }, [tokens, selectedToken])

  // Keyboard shortcuts: Q/E rotate, Arrows/WASD step, F fit, Ctrl+Z undo, Escape cancel/deselect
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement as HTMLElement | null
      const tag = active?.tagName
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        active?.isContentEditable
      ) {
        return
      }

      if (e.key === 'Escape') {
        if (wallAnchor) {
          setWallAnchorState(null)
          setWallPreviewState(null)
        } else if (rulerStart) {
          setRulerStart(null)
          setRulerEnd(null)
          setRulerLocked(false)
        } else if (aoeOrigin) {
          setAoeOrigin(null)
        } else if (calibrateRect) {
          calibrateDraggingRef.current = false
          setCalibrateRect(null)
        } else if (isFullscreen) {
          setIsFullscreen(false)
          if (document.fullscreenElement) {
            document.exitFullscreen?.().catch(() => {})
          }
        } else {
          onSelectToken(null)
        }
        return
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && role === 'master') {
        if (onUndo) {
          e.preventDefault()
          onUndo()
        }
        return
      }

      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault()
        fitToScreen()
        return
      }

      if (!selectedToken) return
      const isAllied = selectedToken.type === 'pc' || selectedToken.type === 'companion'

      if ((e.key === 'q' || e.key === 'Q') && isAllied && onRotateSelectedToken) {
        e.preventDefault()
        onRotateSelectedToken(rotateFacingStep(selectedToken.facingDeg, -1))
        return
      }
      if ((e.key === 'e' || e.key === 'E') && isAllied && onRotateSelectedToken) {
        e.preventDefault()
        onRotateSelectedToken(rotateFacingStep(selectedToken.facingDeg, 1))
        return
      }

      if (role === 'player' && !isAllied) return
      if (role === 'master' && masterTool !== 'select') return

      let dc = 0
      let dr = 0
      switch (e.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
          dr = -1
          break
        case 'ArrowDown':
        case 's':
        case 'S':
          dr = 1
          break
        case 'ArrowLeft':
        case 'a':
        case 'A':
          dc = -1
          break
        case 'ArrowRight':
        case 'd':
        case 'D':
          dc = 1
          break
        default:
          return
      }
      e.preventDefault()
      const nextCol = Math.max(0, Math.min(grid.cols - selectedToken.size, selectedToken.col + dc))
      const nextRow = Math.max(0, Math.min(grid.rows - selectedToken.size, selectedToken.row + dr))
      if (nextCol !== selectedToken.col || nextRow !== selectedToken.row) {
        onMoveToken(selectedToken.id, nextCol, nextRow)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    wallAnchor,
    rulerStart,
    aoeOrigin,
    calibrateRect,
    isFullscreen,
    onSelectToken,
    role,
    onUndo,
    fitToScreen,
    selectedToken,
    onRotateSelectedToken,
    masterTool,
    grid.cols,
    grid.rows,
    onMoveToken,
    setAoeOrigin,
    setCalibrateRect,
    setRulerEnd,
    setRulerLocked,
    setRulerStart,
  ])

  const reachableCells = useMemo(() => {
    if (!selectedToken) return new Map<string, number>()
    if (selectedToken.type !== 'pc' && selectedToken.type !== 'companion') {
      return new Map<string, number>()
    }
    if (role === 'master' && masterTool !== 'select') {
      return new Map<string, number>()
    }
    if (role === 'player' && (effectivePingMode || isRulerMode)) {
      return new Map<string, number>()
    }
    return computeReachableCellsPF1e(
      { ...selectedToken, speedFeet: selectedTokenSpeedFeet },
      grid,
      walls,
      visibleEnemyCellSet
    )
  }, [
    selectedToken,
    selectedTokenSpeedFeet,
    grid,
    walls,
    visibleEnemyCellSet,
    role,
    masterTool,
    effectivePingMode,
    isRulerMode,
  ])

  // Single SVG path for PF1e reachable cells (expands multi-cell token footprints)
  const reachablePath = useMemo(() => {
    if (reachableCells.size === 0 || !selectedToken) return ''
    const size = selectedToken.size
    const rendered = new Set<string>()
    const parts: string[] = []
    for (const [key, cost] of reachableCells) {
      if (cost <= 0) continue
      const parsed = parseCellKey(key)
      if (!parsed) continue
      for (let dr = 0; dr < size; dr++) {
        for (let dc = 0; dc < size; dc++) {
          const c = parsed.col + dc
          const r = parsed.row + dr
          if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) continue
          const cellK = cellKey(c, r)
          if (rendered.has(cellK)) continue
          rendered.add(cellK)
          parts.push(`M${c * cellPx} ${r * cellPx}h${cellPx}v${cellPx}h-${cellPx}z`)
        }
      }
    }
    return parts.join('')
  }, [reachableCells, selectedToken, grid.cols, grid.rows, cellPx])

  // Path preview + distance badge for hovered/dragged destination cell
  const movePreview = useMemo(() => {
    if (!selectedToken) return null
    if (effectivePingMode || isRulerMode || isWallDrawingMode || isFogPaintingMode || isAoEMode || isCalibrateMode) {
      return null
    }
    if (role === 'master' && masterTool !== 'select') return null
    if (role === 'player' && selectedToken.type !== 'pc' && selectedToken.type !== 'companion') {
      return null
    }
    const dest = dragState?.active && dragState.tokenId === selectedToken.id
      ? { col: dragState.col, row: dragState.row }
      : hoverCell
        ? {
            col: Math.max(0, Math.min(grid.cols - selectedToken.size, hoverCell.col)),
            row: Math.max(0, Math.min(grid.rows - selectedToken.size, hoverCell.row)),
          }
        : null
    if (!dest) return null
    if (dest.col === selectedToken.col && dest.row === selectedToken.row) return null

    const startX = (selectedToken.col + selectedToken.size / 2) * cellPx
    const startY = (selectedToken.row + selectedToken.size / 2) * cellPx
    const endX = (dest.col + selectedToken.size / 2) * cellPx
    const endY = (dest.row + selectedToken.size / 2) * cellPx

    if (role === 'master') {
      const feet = computePF1eDistanceFeet(selectedToken.col, selectedToken.row, dest.col, dest.row)
      return {
        ok: true,
        distanceFeet: feet,
        points: `${startX},${startY} ${endX},${endY}`,
        labelX: endX,
        labelY: Math.max(14, endY - selectedToken.size * cellPx * 0.55),
        color: '#00f0ff',
      }
    }

    const res = validatePlayerTokenMove(
      selectedToken,
      dest.col,
      dest.row,
      grid,
      walls,
      visibleEnemyCellSet,
      otherTokenCellSet
    )
    if (!res.ok) {
      return {
        ok: false,
        distanceFeet: 0,
        points: `${startX},${startY} ${endX},${endY}`,
        labelX: endX,
        labelY: Math.max(14, endY - selectedToken.size * cellPx * 0.55),
        color: '#ff4b60',
      }
    }
    const feet = res.distanceFeet ?? 0
    const color =
      feet <= selectedTokenSpeedFeet
        ? '#00f0ff'
        : feet <= selectedTokenSpeedFeet * 2
          ? '#fbbf24'
          : '#ff4b60'
    const points = (res.path ?? [])
      .map((p) => `${(p.col + selectedToken.size / 2) * cellPx},${(p.row + selectedToken.size / 2) * cellPx}`)
      .join(' ')
    return {
      ok: true,
      distanceFeet: feet,
      points,
      labelX: endX,
      labelY: Math.max(14, endY - selectedToken.size * cellPx * 0.55),
      color,
    }
  }, [
    selectedToken,
    effectivePingMode,
    isRulerMode,
    isWallDrawingMode,
    isFogPaintingMode,
    isAoEMode,
    isCalibrateMode,
    role,
    masterTool,
    dragState,
    hoverCell,
    grid,
    walls,
    visibleEnemyCellSet,
    otherTokenCellSet,
    cellPx,
    selectedTokenSpeedFeet,
  ])

  // Two memoized SVG paths for Fog of War (Unexplored vs Explored Shroud)
  const { unexploredFogPath, exploredFogPath } = useMemo(() => {
    const unexploredParts: string[] = []
    const exploredParts: string[] = []
    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        const key = cellKey(c, r)
        if (visibility.visibleSet.has(key)) continue
        const cmd = `M${c * cellPx} ${r * cellPx}h${cellPx}v${cellPx}h-${cellPx}z`
        if (visibility.exploredSet.has(key)) {
          exploredParts.push(cmd)
        } else {
          unexploredParts.push(cmd)
        }
      }
    }
    return {
      unexploredFogPath: unexploredParts.join(''),
      exploredFogPath: exploredParts.join(''),
    }
  }, [grid.rows, grid.cols, cellPx, visibility.visibleSet, visibility.exploredSet])

  // Fog brush stroke preview path
  const fogPreviewPath = useMemo(() => {
    if (fogPreviewCells.length === 0) return ''
    const parts: string[] = []
    for (const key of fogPreviewCells) {
      const parsed = parseCellKey(key)
      if (!parsed) continue
      parts.push(`M${parsed.col * cellPx} ${parsed.row * cellPx}h${cellPx}v${cellPx}h-${cellPx}z`)
    }
    return parts.join('')
  }, [fogPreviewCells, cellPx])

  // AoE templates SVG paths
  const renderedTemplates = useMemo(() => {
    const list = map.templates ?? []
    return list.map((tpl) => {
      const cells = computeAoECells(tpl, grid)
      const path = cells
        .map((c) => `M${c.col * cellPx} ${c.row * cellPx}h${cellPx}v${cellPx}h-${cellPx}z`)
        .join('')
      return {
        tpl,
        path,
        hex: ACCENT_HEX[tpl.color] ?? '#fbbf24',
      }
    })
  }, [map.templates, grid, cellPx])

  // Live AoE placement preview
  const aoePreview = useMemo(() => {
    if (!isAoEMode || !hoverCell) return null
    const origin = aoeConfig.shape === 'burst' ? hoverCell : aoeOrigin ?? hoverCell
    const target = aoeConfig.shape === 'burst' ? undefined : hoverCell
    const cells = computeAoECells(
      {
        shape: aoeConfig.shape,
        originCol: origin.col,
        originRow: origin.row,
        targetCol: target?.col,
        targetRow: target?.row,
        radiusFeet: aoeConfig.radiusFeet,
      },
      grid
    )
    const path = cells
      .map((c) => `M${c.col * cellPx} ${c.row * cellPx}h${cellPx}v${cellPx}h-${cellPx}z`)
      .join('')
    return { path, hex: ACCENT_HEX[aoeConfig.color] ?? '#fbbf24' }
  }, [isAoEMode, hoverCell, aoeOrigin, aoeConfig, grid, cellPx])

  const alliedCones = useMemo(() => {
    return tokens
      .filter((tok) => tok.type === 'pc' || tok.type === 'companion')
      .map((tok) => ({
        token: tok,
        points: computeTokenVisionPolygon(tok, grid, walls, 72),
      }))
  }, [tokens, grid, walls])

  const renderedTokens = useMemo(() => {
    if (role === 'master') return tokens
    return tokens.filter(
      (tok) =>
        tok.type === 'pc' ||
        tok.type === 'companion' ||
        isEnemyVisibleToParty(tok, visibility.visibleSet)
    )
  }, [tokens, role, visibility.visibleSet])

  const activePings = useMemo(
    () => pings.filter((p) => (now + serverClockOffsetMs) - p.createdAt <= CLIENT_PING_TTL_MS),
    [pings, now, serverClockOffsetMs]
  )

  const clientPointToStage = (
    clientX: number,
    clientY: number
  ): { sx: number; sy: number } | null => {
    const container = containerRef.current
    if (!container) return null
    const rect = container.getBoundingClientRect()
    return {
      sx: (clientX - rect.left - pan.x) / zoom,
      sy: (clientY - rect.top - pan.y) / zoom,
    }
  }

  const clientPointToGrid = (
    clientX: number,
    clientY: number
  ): { gx: number; gy: number } | null => {
    const stagePt = clientPointToStage(clientX, clientY)
    if (!stagePt) return null
    return {
      gx: (stagePt.sx - grid.offsetX) / cellPx,
      gy: (stagePt.sy - grid.offsetY) / cellPx,
    }
  }

  const clientPointToCell = (
    clientX: number,
    clientY: number
  ): { col: number; row: number } | null => {
    const pt = clientPointToGrid(clientX, clientY)
    if (!pt) return null
    return {
      col: Math.max(0, Math.min(grid.cols - 1, Math.floor(pt.gx))),
      row: Math.max(0, Math.min(grid.rows - 1, Math.floor(pt.gy))),
    }
  }

  const getBrushCells = (centerCol: number, centerRow: number): string[] => {
    const radius = Math.floor(fogBrushSize / 2)
    const cells: string[] = []
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        const c = centerCol + dc
        const r = centerRow + dr
        if (isCellInBounds(c, r, grid.cols, grid.rows)) {
          cells.push(cellKey(c, r))
        }
      }
    }
    return cells
  }

  const normalizeWallPoint = (gx: number, gy: number) => {
    const clampedX = Math.max(0, Math.min(grid.cols, gx))
    const clampedY = Math.max(0, Math.min(grid.rows, gy))
    if (snapWallsToGrid) {
      return {
        x: snapGridCoordinate(clampedX, 1),
        y: snapGridCoordinate(clampedY, 1),
      }
    }
    return {
      x: Number(clampedX.toFixed(2)),
      y: Number(clampedY.toFixed(2)),
    }
  }

  const handleCellClick = (col: number, row: number) => {
    if (isRulerMode) {
      if (!rulerStart || rulerLocked) {
        setRulerStart({ col, row })
        setRulerEnd({ col, row })
        setRulerLocked(false)
      } else {
        setRulerEnd({ col, row })
        setRulerLocked(true)
      }
      return
    }

    if (isAoEMode) {
      if (aoeConfig.shape === 'burst') {
        onPlaceAoE?.({
          shape: 'burst',
          originCol: col,
          originRow: row,
          radiusFeet: aoeConfig.radiusFeet,
          color: aoeConfig.color,
        })
      } else if (!aoeOrigin) {
        setAoeOrigin({ col, row })
      } else {
        onPlaceAoE?.({
          shape: aoeConfig.shape,
          originCol: aoeOrigin.col,
          originRow: aoeOrigin.row,
          targetCol: col,
          targetRow: row,
          radiusFeet: aoeConfig.radiusFeet,
          color: aoeConfig.color,
        })
        setAoeOrigin(null)
      }
      return
    }

    if (role === 'player') {
      if (effectivePingMode) {
        onCellPing(col, row)
        return
      }
      if (selectedToken && (selectedToken.type === 'pc' || selectedToken.type === 'companion')) {
        const targetCol = Math.max(0, Math.min(grid.cols - selectedToken.size, col))
        const targetRow = Math.max(0, Math.min(grid.rows - selectedToken.size, row))
        onMoveToken(selectedToken.id, targetCol, targetRow)
      }
      return
    }

    // Master interactions
    if (effectivePingMode) {
      onCellPing(col, row)
      return
    }
    if (masterTool === 'fogReveal') {
      onFogPaintCells?.(getBrushCells(col, row), 'reveal')
      return
    }
    if (masterTool === 'fogHide') {
      onFogPaintCells?.(getBrushCells(col, row), 'hide')
      return
    }
    if (masterTool === 'select' && selectedToken) {
      const targetCol = Math.max(0, Math.min(grid.cols - selectedToken.size, col))
      const targetRow = Math.max(0, Math.min(grid.rows - selectedToken.size, row))
      onMoveToken(selectedToken.id, targetCol, targetRow)
    }
  }

  const handleGridSurfaceClick = (e: React.MouseEvent<SVGRectElement>) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false
      return
    }
    if (isCalibrateMode) return
    const cell = clientPointToCell(e.clientX, e.clientY)
    if (!cell) return
    handleCellClick(cell.col, cell.row)
  }

  const handleGridSurfacePointerDown = (e: React.PointerEvent<SVGRectElement>) => {
    if (
      role === 'master' &&
      (masterTool === 'fogReveal' || masterTool === 'fogHide') &&
      e.button === 0 &&
      !e.altKey
    ) {
      e.stopPropagation()
      const cell = clientPointToCell(e.clientX, e.clientY)
      if (!cell) return
      const cells = getBrushCells(cell.col, cell.row)
      fogStrokeRef.current = new Set(cells)
      setFogPreviewCells(cells)
      tryCapturePointer(containerRef.current, e.pointerId)
    }
  }

  const handleWallLayerClick = (e: React.MouseEvent<SVGRectElement>) => {
    if (role !== 'master' || (masterTool !== 'wall' && masterTool !== 'door')) return
    e.stopPropagation()
    const pt = clientPointToGrid(e.clientX, e.clientY)
    if (!pt) return
    const snapped = normalizeWallPoint(pt.gx, pt.gy)

    if (!wallAnchor) {
      setWallAnchorState({ mapId: map.id, tool: masterTool, ...snapped })
      setWallPreviewState({ mapId: map.id, tool: masterTool, ...snapped })
      return
    }

    if (Math.hypot(snapped.x - wallAnchor.x, snapped.y - wallAnchor.y) >= 0.25) {
      onAddWall?.({
        x1: wallAnchor.x,
        y1: wallAnchor.y,
        x2: snapped.x,
        y2: snapped.y,
        kind: masterTool === 'door' ? 'door' : 'wall',
        ...(masterTool === 'door' ? { open: false } : {}),
      })
      if (masterTool === 'wall') {
        // Continuous polyline wall drawing: chain anchor to end point
        setWallAnchorState({ mapId: map.id, tool: 'wall', ...snapped })
        setWallPreviewState({ mapId: map.id, tool: 'wall', ...snapped })
        return
      }
    }
    setWallAnchorState(null)
    setWallPreviewState(null)
  }

  const handleWallLayerMove = (e: React.MouseEvent<SVGRectElement>) => {
    if (!wallAnchor) return
    const pt = clientPointToGrid(e.clientX, e.clientY)
    if (!pt) return
    setWallPreviewState({ mapId: map.id, tool: masterTool, ...normalizeWallPoint(pt.gx, pt.gy) })
  }

  const finishWallChain = () => {
    setWallAnchorState(null)
    setWallPreviewState(null)
  }

  const centerOnToken = (tok: MapToken | null) => {
    const target = tok ?? tokens.find((t) => t.type === 'pc') ?? tokens[0]
    if (!target || !containerRef.current) {
      setPan({ x: 16, y: 16 })
      return
    }
    const rect = containerRef.current.getBoundingClientRect()
    const viewW = rect.width || 800
    const viewH = rect.height || 600
    const cx = grid.offsetX + (target.col + target.size / 2) * cellPx
    const cy = grid.offsetY + (target.row + target.size / 2) * cellPx
    setPan({
      x: Math.round(viewW / 2 - cx * zoom),
      y: Math.round(viewH / 2 - cy * zoom),
    })
  }

  const handleApplyCalibration = () => {
    if (!calibrateRect || !onCalibrateGrid) return
    const x = Math.min(calibrateRect.x1, calibrateRect.x2)
    const y = Math.min(calibrateRect.y1, calibrateRect.y2)
    const w = Math.abs(calibrateRect.x2 - calibrateRect.x1)
    const h = Math.abs(calibrateRect.y2 - calibrateRect.y1)
    if (w < 18 || h < 18) return
    const cellSizePx = clampInt((w + h) / 2 / 3, 12, 512)
    const offsetX = Math.round(x % cellSizePx)
    const offsetY = Math.round(y % cellSizePx)
    const imgW = map.imageWidth || stageWidth
    const imgH = map.imageHeight || stageHeight
    const cols = clampInt(Math.floor((imgW - offsetX) / cellSizePx), 4, 80)
    const rows = clampInt(Math.floor((imgH - offsetY) / cellSizePx), 4, 80)
    onCalibrateGrid({ cellSizePx, offsetX, offsetY, cols, rows })
    setCalibrateRect(null)
  }

  const handleContainerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })

    // Two-finger touch pinch-to-zoom & pan
    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values())
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1
      const rect = containerRef.current?.getBoundingClientRect()
      const midX = (pts[0].x + pts[1].x) / 2 - (rect?.left ?? 0)
      const midY = (pts[0].y + pts[1].y) / 2 - (rect?.top ?? 0)
      pinchStateRef.current = {
        dist,
        zoom,
        panX: pan.x,
        panY: pan.y,
        midX,
        midY,
      }
      panCandidateRef.current = null
      setIsPanning(false)
      updateDragState(null)
      return
    }

    // Visual 3x3 calibration drag
    if (isCalibrateMode && e.button === 0 && !e.altKey) {
      const stagePt = clientPointToStage(e.clientX, e.clientY)
      if (stagePt) {
        calibrateDraggingRef.current = true
        setCalibrateRect({ x1: stagePt.sx, y1: stagePt.sy, x2: stagePt.sx, y2: stagePt.sy })
        tryCapturePointer(containerRef.current, e.pointerId)
      }
      return
    }

    const forcePan = e.button === 1 || (e.button === 0 && e.altKey)
    const allowLeftPan =
      e.button === 0 && !isWallDrawingMode && !isFogPaintingMode && !isCalibrateMode

    if (forcePan || allowLeftPan) {
      panCandidateRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        panX: pan.x,
        panY: pan.y,
        active: forcePan,
      }
      if (forcePan) {
        setIsPanning(true)
        tryCapturePointer(containerRef.current, e.pointerId)
      }
    }
  }

  const handleContainerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }

    // 1. Pinch-to-zoom
    if (pinchStateRef.current && activePointersRef.current.size >= 2) {
      const pts = Array.from(activePointersRef.current.values())
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1
      const rect = containerRef.current?.getBoundingClientRect()
      const midX = (pts[0].x + pts[1].x) / 2 - (rect?.left ?? 0)
      const midY = (pts[0].y + pts[1].y) / 2 - (rect?.top ?? 0)
      const ps = pinchStateRef.current
      const nextZoom = clampZoom(ps.zoom * (dist / ps.dist))
      const scale = nextZoom / ps.zoom
      setZoom(nextZoom)
      setPan({
        x: Math.round(midX - (ps.midX - ps.panX) * scale),
        y: Math.round(midY - (ps.midY - ps.panY) * scale),
      })
      return
    }

    // 1B. Calibration drag
    if (calibrateDraggingRef.current && isCalibrateMode) {
      const stagePt = clientPointToStage(e.clientX, e.clientY)
      if (stagePt) {
        setCalibrateRect((prev) => (prev ? { ...prev, x2: stagePt.sx, y2: stagePt.sy } : null))
      }
      return
    }

    // 2. Active Fog brush stroke
    if (fogStrokeRef.current && isFogPaintingMode) {
      const cell = clientPointToCell(e.clientX, e.clientY)
      if (cell) {
        const brush = getBrushCells(cell.col, cell.row)
        let changed = false
        for (const k of brush) {
          if (!fogStrokeRef.current.has(k)) {
            fogStrokeRef.current.add(k)
            changed = true
          }
        }
        if (changed) {
          setFogPreviewCells(Array.from(fogStrokeRef.current))
        }
      }
      return
    }

    // 3. Active Token drag
    const currentDrag = dragStateRef.current
    if (currentDrag) {
      const movedPx = Math.hypot(e.clientX - currentDrag.startX, e.clientY - currentDrag.startY)
      if (currentDrag.active || movedPx >= DRAG_THRESHOLD_PX) {
        const pt = clientPointToGrid(e.clientX, e.clientY)
        if (pt) {
          const rawCol = Math.round(pt.gx - currentDrag.size / 2)
          const rawRow = Math.round(pt.gy - currentDrag.size / 2)
          const nextCol = Math.max(0, Math.min(grid.cols - currentDrag.size, rawCol))
          const nextRow = Math.max(0, Math.min(grid.rows - currentDrag.size, rawRow))
          updateDragState({ ...currentDrag, active: true, col: nextCol, row: nextRow })
        }
      }
      return
    }

    // 4. Camera panning
    const pc = panCandidateRef.current
    if (pc && pc.pointerId === e.pointerId) {
      const dx = e.clientX - pc.startX
      const dy = e.clientY - pc.startY
      if (!pc.active && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
        pc.active = true
        setIsPanning(true)
        tryCapturePointer(containerRef.current, e.pointerId)
      }
      if (pc.active) {
        setPan({
          x: pc.panX + dx,
          y: pc.panY + dy,
        })
      }
      return
    }

    // 5. Hover cell highlight & ruler live tracking
    if (!isWallDrawingMode) {
      const pt = clientPointToGrid(e.clientX, e.clientY)
      if (pt && pt.gx >= 0 && pt.gy >= 0 && pt.gx < grid.cols && pt.gy < grid.rows) {
        const col = Math.floor(pt.gx)
        const row = Math.floor(pt.gy)
        setHoverCell((prev) => (prev?.col === col && prev?.row === row ? prev : { col, row }))
        if (isRulerMode && rulerStart && !rulerLocked) {
          setRulerEnd({ col, row })
        }
      } else if (hoverCell) {
        setHoverCell(null)
      }
    }
  }

  const handleContainerPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId)
    if (activePointersRef.current.size < 2) {
      pinchStateRef.current = null
    }
    tryReleasePointer(containerRef.current, e.pointerId)

    // Calibration drag end
    if (calibrateDraggingRef.current) {
      calibrateDraggingRef.current = false
      return
    }

    // 1. Flush Fog brush stroke
    if (fogStrokeRef.current) {
      const painted = Array.from(fogStrokeRef.current)
      fogStrokeRef.current = null
      setFogPreviewCells([])
      if (painted.length > 0) {
        scheduleResetSuppressClick()
        onFogPaintCells?.(painted, masterTool === 'fogReveal' ? 'reveal' : 'hide')
      }
      return
    }

    // 2. Finish Token drag
    const currentDrag = dragStateRef.current
    if (currentDrag) {
      updateDragState(null)
      if (currentDrag.active) {
        scheduleResetSuppressClick()
        onMoveToken(currentDrag.tokenId, currentDrag.col, currentDrag.row)
      }
      return
    }

    // 3. Finish Pan
    const pc = panCandidateRef.current
    if (pc && pc.pointerId === e.pointerId) {
      if (pc.active) {
        scheduleResetSuppressClick()
      }
      panCandidateRef.current = null
      setIsPanning(false)
    }
  }

  const rulerStats = useMemo(() => {
    if (!isRulerMode || !rulerStart || !rulerEnd) return null
    const feet = computePF1eDistanceFeet(rulerStart.col, rulerStart.row, rulerEnd.col, rulerEnd.row)
    const los = hasLineOfSight(rulerStart.col, rulerStart.row, rulerEnd.col, rulerEnd.row, walls)
    const x1 = (rulerStart.col + 0.5) * cellPx
    const y1 = (rulerStart.row + 0.5) * cellPx
    const x2 = (rulerEnd.col + 0.5) * cellPx
    const y2 = (rulerEnd.row + 0.5) * cellPx
    return { feet, los, x1, y1, x2, y2, mx: (x1 + x2) / 2, my: (y1 + y2) / 2 }
  }, [isRulerMode, rulerStart, rulerEnd, walls, cellPx])

  const calBox = useMemo(() => {
    if (!calibrateRect) return null
    const x = Math.min(calibrateRect.x1, calibrateRect.x2)
    const y = Math.min(calibrateRect.y1, calibrateRect.y2)
    const w = Math.abs(calibrateRect.x2 - calibrateRect.x1)
    const h = Math.abs(calibrateRect.y2 - calibrateRect.y1)
    return { x, y, w, h }
  }, [calibrateRect])

  return (
    <div
      ref={containerRef}
      data-testid="battlemap-viewport"
      onPointerDown={handleContainerPointerDown}
      onPointerMove={handleContainerPointerMove}
      onPointerUp={handleContainerPointerUp}
      onPointerCancel={handleContainerPointerUp}
      onPointerLeave={() => setHoverCell(null)}
      className={`relative overflow-hidden bg-surface-container-lowest border border-white/10 shadow-2xl select-none touch-none ${
        isFullscreen
          ? 'fixed inset-0 z-[65] h-screen w-screen rounded-none'
          : 'w-full h-[68vh] min-h-[440px] rounded-2xl'
      } ${isPanning ? 'cursor-grabbing' : ''}`}
    >
      {/* Floating Zoom, Camera & Fullscreen Controls */}
      <div className="absolute top-3 right-3 z-30 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-surface-container/90 backdrop-blur-md border border-white/10 shadow-lg">
        <button
          type="button"
          onClick={() => setZoom((z) => clampZoom(z - 0.15))}
          aria-label={t('battlemap.zoomOut')}
          title={t('battlemap.zoomOut')}
          className="px-2 py-1 rounded-lg text-xs font-mono text-tertiary hover:text-primary hover:bg-white/5 cursor-pointer"
        >
          −
        </button>
        <span className="font-mono text-[11px] text-on-surface min-w-[42px] text-center">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setZoom((z) => clampZoom(z + 0.15))}
          aria-label={t('battlemap.zoomIn')}
          title={t('battlemap.zoomIn')}
          className="px-2 py-1 rounded-lg text-xs font-mono text-tertiary hover:text-primary hover:bg-white/5 cursor-pointer"
        >
          +
        </button>
        <div className="w-px h-4 bg-white/10 mx-0.5" />
        <button
          type="button"
          data-testid="viewport-fit-btn"
          onClick={fitToScreen}
          aria-label={t('battlemap.fitToScreen')}
          title={t('battlemap.fitToScreen')}
          className="px-2 py-1 rounded-lg text-[10px] font-label uppercase tracking-wider text-tertiary hover:text-primary hover:bg-white/5 cursor-pointer"
        >
          FIT
        </button>
        <button
          type="button"
          onClick={() => {
            setZoom(1)
            setPan({ x: 16, y: 16 })
          }}
          aria-label={t('battlemap.resetZoom')}
          title={t('battlemap.resetZoom')}
          className="px-2 py-1 rounded-lg text-[10px] font-label uppercase tracking-wider text-tertiary hover:text-primary hover:bg-white/5 cursor-pointer"
        >
          1:1
        </button>
        <button
          type="button"
          onClick={() => centerOnToken(selectedToken)}
          aria-label={t('battlemap.centerOnActive')}
          title={t('battlemap.centerOnActive')}
          className="px-2 py-1 rounded-lg text-[10px] font-label uppercase tracking-wider text-primary bg-primary/10 border border-primary/30 hover:bg-primary/20 cursor-pointer"
        >
          ⌖
        </button>
        <button
          type="button"
          data-testid="viewport-fullscreen-btn"
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? t('battlemap.exitFullscreen') : t('battlemap.fullscreen')}
          title={isFullscreen ? t('battlemap.exitFullscreen') : t('battlemap.fullscreen')}
          className="px-2 py-1 rounded-lg text-xs text-tertiary hover:text-primary hover:bg-white/5 cursor-pointer"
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
                onClick={handleApplyCalibration}
                className="px-2.5 py-1 rounded-lg bg-primary/20 border border-primary/50 text-primary font-bold uppercase text-[10px] cursor-pointer"
              >
                {t('battlemap.calibrateApply')}
              </button>
              <button
                type="button"
                onClick={() => setCalibrateRect(null)}
                className="px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-tertiary text-[10px] uppercase cursor-pointer"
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
          onClick={() => setPan((p) => ({ ...p, x: p.x + 96 }))}
          className="px-1.5 py-0.5 hover:text-primary cursor-pointer"
          aria-label={t('battlemap.panLeft')}
        >
          ◀
        </button>
        <button
          type="button"
          onClick={() => setPan((p) => ({ ...p, y: p.y + 96 }))}
          className="px-1.5 py-0.5 hover:text-primary cursor-pointer"
          aria-label={t('battlemap.panUp')}
        >
          ▲
        </button>
        <button
          type="button"
          onClick={() => setPan((p) => ({ ...p, y: p.y - 96 }))}
          className="px-1.5 py-0.5 hover:text-primary cursor-pointer"
          aria-label={t('battlemap.panDown')}
        >
          ▼
        </button>
        <button
          type="button"
          onClick={() => setPan((p) => ({ ...p, x: p.x - 96 }))}
          className="px-1.5 py-0.5 hover:text-primary cursor-pointer"
          aria-label={t('battlemap.panRight')}
        >
          ▶
        </button>
      </div>

      {/* Transformed Stage */}
      <div
        style={{
          width: `${stageWidth}px`,
          height: `${stageHeight}px`,
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: '0 0',
        }}
        className="relative"
      >
        {/* 1. Base Map Image or Blueprint Backdrop */}
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={map.name}
            draggable={false}
            style={{
              width: `${map.imageWidth || stageWidth}px`,
              height: `${map.imageHeight || stageHeight}px`,
            }}
            className="absolute top-0 left-0 object-fill pointer-events-none select-none"
          />
        ) : (
          <div
            style={{ width: `${stageWidth}px`, height: `${stageHeight}px` }}
            className="absolute inset-0 bg-gradient-to-br from-[#0c1020] via-[#090b14] to-[#120b1c] pointer-events-none"
          />
        )}

        {/* 2. Main Tactical SVG Overlay */}
        <svg
          width={stageWidth}
          height={stageHeight}
          viewBox={`0 0 ${stageWidth} ${stageHeight}`}
          className="absolute top-0 left-0 overflow-visible"
        >
          <defs>
            <pattern
              id={gridPatternId}
              width={cellPx}
              height={cellPx}
              patternUnits="userSpaceOnUse"
            >
              <path
                d={`M ${cellPx} 0 L 0 0 0 ${cellPx}`}
                fill="none"
                stroke={`rgba(255, 255, 255, ${grid.gridOpacity})`}
                strokeWidth={1}
              />
            </pattern>
          </defs>

          <g transform={`translate(${grid.offsetX}, ${grid.offsetY})`}>
            {/* 2A. Pattern-based Grid + Single Interactive Grid Surface */}
            <rect
              x={0}
              y={0}
              width={gridWidthPx}
              height={gridHeightPx}
              fill={`url(#${gridPatternId})`}
              stroke={`rgba(255, 255, 255, ${grid.gridOpacity})`}
              strokeWidth={1}
              pointerEvents="none"
            />

            {/* PF1e Reachable Movement Highlight (Single Path) */}
            {reachablePath && (
              <path
                data-testid="reachable-cells-layer"
                d={reachablePath}
                fill="rgba(0, 240, 255, 0.14)"
                stroke="rgba(0, 240, 255, 0.5)"
                strokeWidth={1.2}
                pointerEvents="none"
              />
            )}

            {/* Shared AoE Templates */}
            {renderedTemplates.map(({ tpl, path, hex }) => (
              <g key={tpl.id} data-testid={`aoe-template-${tpl.id}`} pointerEvents="none">
                <path
                  d={path}
                  fill={hex}
                  fillOpacity={0.22}
                  stroke={hex}
                  strokeOpacity={0.7}
                  strokeWidth={1.5}
                />
                {tpl.label && (
                  <text
                    x={(tpl.originCol + 0.5) * cellPx}
                    y={(tpl.originRow + 0.5) * cellPx}
                    textAnchor="middle"
                    fill="#fff"
                    fontSize={10}
                    fontWeight="bold"
                  >
                    {tpl.label}
                  </text>
                )}
              </g>
            ))}

            {/* Live AoE Placement Preview */}
            {aoePreview && aoePreview.path && (
              <path
                data-testid="aoe-preview-layer"
                d={aoePreview.path}
                fill={aoePreview.hex}
                fillOpacity={0.18}
                stroke={aoePreview.hex}
                strokeWidth={2}
                strokeDasharray="5 3"
                pointerEvents="none"
              />
            )}

            {/* Hover Cell Highlight */}
            {hoverCell && !isWallDrawingMode && !isCalibrateMode && (
              <rect
                x={hoverCell.col * cellPx}
                y={hoverCell.row * cellPx}
                width={cellPx}
                height={cellPx}
                fill="rgba(255, 255, 255, 0.06)"
                stroke="rgba(0, 240, 255, 0.4)"
                strokeWidth={1}
                pointerEvents="none"
              />
            )}

            {/* Single Grid Interaction Surface */}
            <rect
              data-testid="grid-interaction-surface"
              x={0}
              y={0}
              width={gridWidthPx}
              height={gridHeightPx}
              fill="transparent"
              onClick={handleGridSurfaceClick}
              onPointerDown={handleGridSurfacePointerDown}
              className={
                isFogPaintingMode || isRulerMode || isAoEMode || isCalibrateMode
                  ? 'cursor-crosshair'
                  : isPanning
                    ? 'cursor-grabbing'
                    : 'cursor-pointer'
              }
            />

            {/* 2B. Smooth Vision Cone Glow Polygons */}
            {alliedCones.map(({ token, points }) => {
              const polyStr = points
                .map((p) => `${(p.x * cellPx).toFixed(1)},${(p.y * cellPx).toFixed(1)}`)
                .join(' ')
              const accent = ACCENT_HEX[token.color] ?? '#00f0ff'
              return (
                <polygon
                  key={`cone-${token.id}`}
                  data-testid={`vision-cone-${token.id}`}
                  points={polyStr}
                  fill={accent}
                  fillOpacity={token.id === selectedTokenId ? 0.16 : 0.08}
                  stroke={accent}
                  strokeOpacity={token.id === selectedTokenId ? 0.55 : 0.25}
                  strokeWidth={1.5}
                  pointerEvents="none"
                />
              )
            })}

            {/* 2C. Fog of War Composite Paths (Explored Shroud + Unexplored Darkness) */}
            {exploredFogPath && (
              <path
                data-testid="fog-layer-explored"
                d={exploredFogPath}
                fill="#05050b"
                fillOpacity={role === 'master' ? 0.22 : 0.68}
                pointerEvents="none"
              />
            )}
            {unexploredFogPath && (
              <path
                data-testid="fog-layer-unexplored"
                d={unexploredFogPath}
                fill="#05050b"
                fillOpacity={role === 'master' ? 0.44 : 0.97}
                pointerEvents="none"
              />
            )}
            {fogPreviewPath && (
              <path
                data-testid="fog-brush-preview"
                d={fogPreviewPath}
                fill={
                  masterTool === 'fogReveal' ? 'rgba(16, 185, 129, 0.32)' : 'rgba(255, 75, 96, 0.32)'
                }
                stroke={masterTool === 'fogReveal' ? '#10b981' : '#ff4b60'}
                strokeWidth={1.5}
                pointerEvents="none"
              />
            )}

            {/* Path Preview & Distance Badge */}
            {movePreview && (
              <g data-testid="move-path-preview" pointerEvents="none">
                <polyline
                  points={movePreview.points}
                  fill="none"
                  stroke={movePreview.color}
                  strokeWidth={2.5}
                  strokeDasharray={movePreview.ok ? '7 5' : '4 4'}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <rect
                  x={movePreview.labelX - 24}
                  y={movePreview.labelY - 10}
                  width={48}
                  height={20}
                  rx={6}
                  fill="rgba(6, 6, 13, 0.9)"
                  stroke={movePreview.color}
                  strokeWidth={1.2}
                />
                <text
                  x={movePreview.labelX}
                  y={movePreview.labelY + 4}
                  textAnchor="middle"
                  fill={movePreview.color}
                  fontSize={10}
                  fontWeight="bold"
                >
                  {movePreview.ok ? `${movePreview.distanceFeet} ft` : '✕'}
                </text>
              </g>
            )}

            {/* Token Drag Ghost Preview */}
            {dragState?.active && (
              <rect
                data-testid="token-drag-ghost"
                x={dragState.col * cellPx + 2}
                y={dragState.row * cellPx + 2}
                width={dragState.size * cellPx - 4}
                height={dragState.size * cellPx - 4}
                rx={dragState.size * cellPx * 0.5}
                fill={ACCENT_HEX[dragState.color] ?? '#00f0ff'}
                fillOpacity={0.18}
                stroke={ACCENT_HEX[dragState.color] ?? '#00f0ff'}
                strokeWidth={2.5}
                strokeDasharray="6 4"
                pointerEvents="none"
              />
            )}

            {/* 2D. Walls & Doors Layer */}
            {walls.map((seg) => {
              const isDoor = seg.kind === 'door'
              const isOpen = Boolean(seg.open)
              const isHighlighted = seg.id === highlightedWallId

              if (role === 'player' && !isWallVisibleToParty(seg, visibility.exploredSet)) {
                return null
              }

              const x1 = seg.x1 * cellPx
              const y1 = seg.y1 * cellPx
              const x2 = seg.x2 * cellPx
              const y2 = seg.y2 * cellPx

              const strokeColor = isDoor
                ? isOpen
                  ? '#10b981'
                  : '#fbbf24'
                : '#d946ef'

              const canMasterInteract =
                role === 'master' &&
                (masterTool === 'eraseWall' || (masterTool === 'select' && isDoor))
              const canPlayerInteract =
                role === 'player' &&
                Boolean(map.grid.allowPlayerDoors) &&
                isDoor &&
                !effectivePingMode &&
                playerTool === 'move'

              return (
                <g key={seg.id}>
                  {isHighlighted && (
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="#00f0ff"
                      strokeWidth={14}
                      strokeOpacity={0.45}
                      strokeLinecap="round"
                      pointerEvents="none"
                    />
                  )}
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={strokeColor}
                    strokeWidth={isDoor ? 6 : 4}
                    strokeDasharray={isDoor && isOpen ? '8 6' : undefined}
                    strokeLinecap="round"
                    pointerEvents="none"
                  />
                  {(canMasterInteract || canPlayerInteract) && (
                    <line
                      data-testid={`wall-seg-${seg.id}`}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="transparent"
                      strokeWidth={18}
                      strokeLinecap="round"
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation()
                        if (role === 'master' && masterTool === 'eraseWall') {
                          onDeleteWall?.(seg.id)
                        } else if (isDoor) {
                          onToggleDoor?.(seg.id)
                        }
                      }}
                    >
                      <title>
                        {role === 'master' && masterTool === 'eraseWall'
                          ? t('battlemap.toolEraseWall')
                          : isOpen
                            ? t('battlemap.doorOpen')
                            : t('battlemap.doorClosed')}
                      </title>
                    </line>
                  )}
                </g>
              )
            })}

            {/* 2E. Active Wall/Door Drawing Surface & Preview */}
            {isWallDrawingMode && (
              <>
                {wallAnchor && wallPreview && (
                  <line
                    x1={wallAnchor.x * cellPx}
                    y1={wallAnchor.y * cellPx}
                    x2={wallPreview.x * cellPx}
                    y2={wallPreview.y * cellPx}
                    stroke={masterTool === 'door' ? '#fbbf24' : '#00f0ff'}
                    strokeWidth={4}
                    strokeDasharray="6 4"
                    pointerEvents="none"
                  />
                )}
                <rect
                  data-testid="wall-drawing-surface"
                  x={0}
                  y={0}
                  width={gridWidthPx}
                  height={gridHeightPx}
                  fill="transparent"
                  className="cursor-crosshair"
                  onClick={handleWallLayerClick}
                  onMouseMove={handleWallLayerMove}
                  onDoubleClick={(e) => {
                    e.stopPropagation()
                    finishWallChain()
                  }}
                  onContextMenu={(e) => {
                    if (wallAnchor) {
                      e.preventDefault()
                      finishWallChain()
                    }
                  }}
                />
              </>
            )}

            {/* 2F. PF1e Ruler Overlay */}
            {rulerStats && (
              <g data-testid="ruler-overlay" pointerEvents="none">
                <line
                  x1={rulerStats.x1}
                  y1={rulerStats.y1}
                  x2={rulerStats.x2}
                  y2={rulerStats.y2}
                  stroke={rulerStats.los ? '#10b981' : '#ff4b60'}
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                />
                <circle cx={rulerStats.x1} cy={rulerStats.y1} r={4} fill="#00f0ff" />
                <circle
                  cx={rulerStats.x2}
                  cy={rulerStats.y2}
                  r={4}
                  fill={rulerStats.los ? '#10b981' : '#ff4b60'}
                />
                <rect
                  x={rulerStats.mx - 48}
                  y={rulerStats.my - 12}
                  width={96}
                  height={22}
                  rx={6}
                  fill="rgba(6, 6, 13, 0.92)"
                  stroke={rulerStats.los ? '#10b981' : '#ff4b60'}
                  strokeWidth={1.2}
                />
                <text
                  x={rulerStats.mx}
                  y={rulerStats.my + 3}
                  textAnchor="middle"
                  fill="#fff"
                  fontSize={10}
                  fontWeight="bold"
                >
                  {t('battlemap.rulerDistance', { feet: rulerStats.feet })} ·{' '}
                  {rulerStats.los ? '✓' : '✕'}
                </text>
              </g>
            )}

            {/* 2G. Shared Radar Pings with Animated Ripple */}
            {activePings.map((p) => {
              const cx = (p.col + 0.5) * cellPx
              const cy = (p.row + 0.5) * cellPx
              const pingHex =
                p.color === 'magenta' ? '#d946ef' : p.color === 'amber' ? '#fbbf24' : '#00f0ff'
              return (
                <g key={p.id} data-testid={`map-ping-${p.col}-${p.row}`} pointerEvents="none">
                  <circle cx={cx} cy={cy} r={cellPx * 0.2} fill="none" stroke={pingHex} strokeWidth={2.5}>
                    <animate
                      attributeName="r"
                      from={cellPx * 0.15}
                      to={cellPx * 0.95}
                      dur="1.4s"
                      repeatCount="indefinite"
                    />
                    <animate
                      attributeName="opacity"
                      from="0.95"
                      to="0"
                      dur="1.4s"
                      repeatCount="indefinite"
                    />
                  </circle>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={cellPx * 0.42}
                    fill="none"
                    stroke={pingHex}
                    strokeWidth={3}
                  />
                  <circle cx={cx} cy={cy} r={5} fill={pingHex} />
                  <text
                    x={cx}
                    y={cy - cellPx * 0.52}
                    textAnchor="middle"
                    fill={pingHex}
                    fontSize={11}
                    fontWeight="bold"
                  >
                    {p.senderName}
                  </text>
                </g>
              )
            })}
          </g>

          {/* 2H. Visual 3x3 Grid Calibration Overlay (stage pixels) */}
          {isCalibrateMode && calBox && (
            <g data-testid="calibrate-overlay" pointerEvents="none">
              <rect
                x={calBox.x}
                y={calBox.y}
                width={calBox.w}
                height={calBox.h}
                fill="rgba(0, 240, 255, 0.12)"
                stroke="#00f0ff"
                strokeWidth={2}
              />
              {[1, 2].map((i) => (
                <g key={i}>
                  <line
                    x1={calBox.x + (calBox.w * i) / 3}
                    y1={calBox.y}
                    x2={calBox.x + (calBox.w * i) / 3}
                    y2={calBox.y + calBox.h}
                    stroke="#00f0ff"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                  />
                  <line
                    x1={calBox.x}
                    y1={calBox.y + (calBox.h * i) / 3}
                    x2={calBox.x + calBox.w}
                    y2={calBox.y + (calBox.h * i) / 3}
                    stroke="#00f0ff"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                  />
                </g>
              ))}
            </g>
          )}
        </svg>

        {/* 3. Interactive Token Pogs Layer */}
        {renderedTokens.map((tok) => {
          const isSelected = tok.id === selectedTokenId
          const isActiveTurn = map.activeTurnTokenId === tok.id
          const isDraggingThis = dragState?.active && dragState.tokenId === tok.id
          const sizePx = tok.size * cellPx
          const leftPx = grid.offsetX + tok.col * cellPx
          const topPx = grid.offsetY + tok.row * cellPx
          const accentHex = ACCENT_HEX[tok.color] ?? '#00f0ff'

          const linkedChar = tok.characterId
            ? characters.find((c) => c.id === tok.characterId)
            : undefined
          const linkedSession = tok.characterId ? sessions[tok.characterId] : undefined

          let hpRatio = 1
          let hpTitle = ''
          let conditionLabels: string[] = []

          if (tok.type === 'pc') {
            const maxHp = linkedChar?.maxHp ?? 10
            const curHp = linkedSession?.currentHp ?? maxHp
            hpRatio = Math.max(0, Math.min(1, curHp / Math.max(1, maxHp)))
            hpTitle = `${curHp}/${maxHp} HP`
            conditionLabels = (linkedSession?.conditions ?? []).map(
              (c) => getConditionInfo(c, locale).name
            )
          } else if (tok.type === 'companion' && tok.companionId) {
            const comp = linkedChar?.companions?.find((c) => c.id === tok.companionId)
            const compMax = comp?.maxHp ?? tok.maxHp ?? 15
            const compCur = linkedSession?.companionHp?.[tok.companionId] ?? compMax
            hpRatio = Math.max(0, Math.min(1, compCur / Math.max(1, compMax)))
            hpTitle = `${compCur}/${compMax} HP`
            conditionLabels = (linkedSession?.companionConditions?.[tok.companionId] ?? []).map(
              (c) => getConditionInfo(c, locale).name
            )
          } else if (tok.type === 'enemy') {
            conditionLabels = (tok.conditions ?? []).map((c) => getConditionInfo(c, locale).name)
            if (role === 'master') {
              const maxHp = tok.maxHp ?? 15
              const curHp = tok.currentHp ?? maxHp
              hpRatio = Math.max(0, Math.min(1, curHp / Math.max(1, maxHp)))
              hpTitle = `${curHp}/${maxHp} HP`
            } else {
              const st = tok.healthStatus ?? computeEnemyHealthStatus(tok.currentHp, tok.maxHp)
              hpRatio =
                st === 'healthy' ? 1 : st === 'wounded' ? 0.5 : st === 'critical' ? 0.2 : 0
              hpTitle = t(ENEMY_STATUS_STYLE[st].labelKey)
            }
          }

          const enemyStatus: EnemyHealthStatus =
            tok.healthStatus ?? computeEnemyHealthStatus(tok.currentHp, tok.maxHp)
          const ringColor =
            tok.type === 'enemy'
              ? ENEMY_STATUS_STYLE[enemyStatus].color
              : hpRatio <= 0.25
                ? '#ff4b60'
                : hpRatio <= 0.5
                  ? '#fbbf24'
                  : accentHex

          const radius = 44
          const circumference = 2 * Math.PI * radius
          const strokeDashoffset = circumference * (1 - hpRatio)

          const canInteract =
            !isWallDrawingMode &&
            !isFogPaintingMode &&
            !isRulerMode &&
            !isAoEMode &&
            !isCalibrateMode &&
            (role === 'master' ? masterTool === 'select' : !effectivePingMode)

          return (
            <button
              key={tok.id}
              type="button"
              data-testid={`map-token-${tok.id}`}
              aria-label={`${tok.name}${hpTitle ? ` (${hpTitle})` : ''}`}
              title={`${tok.name}${hpTitle ? ` · ${hpTitle}` : ''}${
                conditionLabels.length > 0 ? ` · ${conditionLabels.join(', ')}` : ''
              }`}
              style={{
                left: `${leftPx}px`,
                top: `${topPx}px`,
                width: `${sizePx}px`,
                height: `${sizePx}px`,
                opacity: isDraggingThis ? 0.5 : tok.type === 'enemy' && tok.isHidden ? 0.55 : 1,
                pointerEvents: canInteract ? 'auto' : 'none',
              }}
              onPointerDown={(e) => {
                if (e.button === 1 || (e.button === 0 && e.altKey)) return
                e.stopPropagation()
                if (role === 'player' && tok.type === 'enemy') return
                onSelectToken(tok.id)
                updateDragState({
                  tokenId: tok.id,
                  startX: e.clientX,
                  startY: e.clientY,
                  col: tok.col,
                  row: tok.row,
                  size: tok.size,
                  color: tok.color,
                  active: false,
                })
                tryCapturePointer(containerRef.current, e.pointerId)
              }}
              onClick={(e) => {
                e.stopPropagation()
                if (role === 'player' && tok.type === 'enemy') return
                onSelectToken(tok.id)
              }}
              className={`absolute z-20 p-1 rounded-full flex items-center justify-center transition-shadow cursor-pointer ${
                isActiveTurn
                  ? 'ring-2 ring-amber-400 animate-pulse shadow-[0_0_22px_rgba(251,191,36,0.75)]'
                  : isSelected
                    ? 'ring-2 ring-primary shadow-[0_0_20px_rgba(0,240,255,0.65)]'
                    : 'hover:brightness-110'
              }`}
            >
              {/* Token Circular Pog + HP Ring + Facing Indicator */}
              <div className="relative w-full h-full rounded-full bg-surface-container-low/95 border border-white/15 flex items-center justify-center overflow-visible">
                {/* Circular HP Progress Arc */}
                <svg
                  viewBox="0 0 100 100"
                  className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
                >
                  <circle
                    cx="50"
                    cy="50"
                    r={radius}
                    fill="none"
                    stroke="rgba(255,255,255,0.1)"
                    strokeWidth="6"
                  />
                  <circle
                    data-testid={`token-hp-ring-${tok.id}`}
                    cx="50"
                    cy="50"
                    r={radius}
                    fill="none"
                    stroke={ringColor}
                    strokeWidth="6"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    strokeLinecap="round"
                  />
                </svg>

                {/* Directional Facing Notch (for PC & Companion tokens) */}
                {(tok.type === 'pc' || tok.type === 'companion') && (
                  <div
                    style={{ transform: `rotate(${tok.facingDeg}deg)` }}
                    className="absolute inset-0 pointer-events-none flex items-center justify-end"
                  >
                    <span
                      style={{ backgroundColor: accentHex }}
                      className="w-2.5 h-2.5 -mr-1 rounded-full shadow-[0_0_8px_currentColor]"
                    />
                  </div>
                )}

                {/* Emblem or Label */}
                {tok.type === 'pc' && tok.characterId ? (
                  <div className="w-[74%] h-[74%] rounded-full overflow-hidden">
                    <CharacterEmblem
                      characterId={tok.characterId}
                      variant="avatar"
                      lore={getCharacterLore(tok.characterId)}
                    />
                  </div>
                ) : (
                  <span
                    style={{ color: accentHex }}
                    className="font-headline font-black text-xs tracking-tight uppercase"
                  >
                    {tok.label}
                  </span>
                )}

                {/* Condition Badge */}
                {conditionLabels.length > 0 && (
                  <span
                    data-testid={`token-conditions-${tok.id}`}
                    className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full bg-error text-[10px] font-bold text-white leading-none shadow"
                  >
                    !{conditionLabels.length}
                  </span>
                )}

                {/* Active Turn Badge */}
                {isActiveTurn && (
                  <span
                    data-testid={`token-turn-badge-${tok.id}`}
                    className="absolute -top-3 left-1/2 -translate-x-1/2 px-1 py-0.5 rounded bg-amber-400 text-[10px] font-black uppercase text-black leading-none shadow"
                  >
                    ★
                  </span>
                )}

                {/* Enemy Stealth Badge (Master only) */}
                {role === 'master' && tok.type === 'enemy' && tok.isHidden && (
                  <span
                    data-testid={`token-hidden-badge-${tok.id}`}
                    className="absolute -top-1 -left-1 px-1 py-0.5 rounded bg-purple-600 text-[10px] font-bold uppercase text-white leading-none"
                  >
                    INV
                  </span>
                )}

                {/* Bottom Nameplate / Enemy Status */}
                <span className="absolute -bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap px-1.5 py-0.5 rounded bg-black/85 border border-white/10 text-[10px] font-label text-on-surface leading-none pointer-events-none">
                  {tok.name}
                  {tok.type === 'enemy' &&
                    (role === 'master'
                      ? ` (${tok.currentHp ?? 0}/${tok.maxHp ?? 0})`
                      : ` · ${t(ENEMY_STATUS_STYLE[enemyStatus].labelKey)}`)}
                </span>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
