import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type {
  EnemyHealthStatus,
  MapToken,
  MapWallSegment,
  TacticalMapState,
  TokenAccentColor,
} from '../../types/map'
import {
  cellKey,
  computeEnemyHealthStatus,
  computePartyVisibility,
  computeReachableCellsPF1e,
  computeTokenVisionPolygon,
  getTokenOccupiedCells,
  isCellInBounds,
  isEnemyVisibleToParty,
  isWallVisibleToParty,
  parseCellKey,
  snapGridCoordinate,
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
  masterTool?: MasterMapTool
  snapWallsToGrid?: boolean
  fogBrushSize?: FogBrushSize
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

export function BattlemapViewport({
  map,
  imageUrl,
  role,
  selectedTokenId,
  onSelectToken,
  onMoveToken,
  onCellPing,
  pingMode = false,
  masterTool = 'select',
  snapWallsToGrid = true,
  fogBrushSize = 1,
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
  const cameraRef = useRef({ zoom: 1, pan: { x: 16, y: 16 } })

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
  const [now, setNow] = useState(() => Date.now())

  const { grid, walls, tokens, fog, pings } = map
  const cellPx = grid.cellSizePx
  const gridWidthPx = grid.cols * cellPx
  const gridHeightPx = grid.rows * cellPx
  const stageWidth = Math.max(map.imageWidth || gridWidthPx, grid.offsetX + gridWidthPx)
  const stageHeight = Math.max(map.imageHeight || gridHeightPx, grid.offsetY + gridHeightPx)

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

  // Auto-fit when switching maps (no-op in JSDOM where rect.width === 0)
  useEffect(() => {
    fitToScreen()
  }, [map.id, fitToScreen])

  // Escape key cancels wall drawing or deselects token
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (wallAnchor) {
        setWallAnchorState(null)
        setWallPreviewState(null)
      } else {
        onSelectToken(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [wallAnchor, onSelectToken])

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

  const reachableCells = useMemo(() => {
    if (!selectedToken) return new Map<string, number>()
    if (selectedToken.type !== 'pc' && selectedToken.type !== 'companion') {
      return new Map<string, number>()
    }
    if (role === 'master' && masterTool !== 'select') {
      return new Map<string, number>()
    }
    return computeReachableCellsPF1e(
      { ...selectedToken, speedFeet: selectedTokenSpeedFeet },
      grid,
      walls,
      visibleEnemyCellSet
    )
  }, [selectedToken, selectedTokenSpeedFeet, grid, walls, visibleEnemyCellSet, role, masterTool])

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
    () => pings.filter((p) => now - p.createdAt <= CLIENT_PING_TTL_MS),
    [pings, now]
  )

  const clientPointToGrid = (
    clientX: number,
    clientY: number
  ): { gx: number; gy: number } | null => {
    const container = containerRef.current
    if (!container) return null
    const rect = container.getBoundingClientRect()
    const stageX = (clientX - rect.left - pan.x) / zoom
    const stageY = (clientY - rect.top - pan.y) / zoom
    const gx = (stageX - grid.offsetX) / cellPx
    const gy = (stageY - grid.offsetY) / cellPx
    return { gx, gy }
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
    if (role === 'player') {
      if (pingMode) {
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
    if (masterTool === 'ping' || pingMode) {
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

  const isWallDrawingMode = role === 'master' && (masterTool === 'wall' || masterTool === 'door')
  const isFogPaintingMode =
    role === 'master' && (masterTool === 'fogReveal' || masterTool === 'fogHide')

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

    const forcePan = e.button === 1 || (e.button === 0 && e.altKey)
    const allowLeftPan = e.button === 0 && !isWallDrawingMode && !isFogPaintingMode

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

    // 5. Hover cell highlight
    if (!isWallDrawingMode) {
      const pt = clientPointToGrid(e.clientX, e.clientY)
      if (pt && pt.gx >= 0 && pt.gy >= 0 && pt.gx < grid.cols && pt.gy < grid.rows) {
        const col = Math.floor(pt.gx)
        const row = Math.floor(pt.gy)
        setHoverCell((prev) => (prev?.col === col && prev?.row === row ? prev : { col, row }))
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

  return (
    <div
      ref={containerRef}
      data-testid="battlemap-viewport"
      onPointerDown={handleContainerPointerDown}
      onPointerMove={handleContainerPointerMove}
      onPointerUp={handleContainerPointerUp}
      onPointerCancel={handleContainerPointerUp}
      onPointerLeave={() => setHoverCell(null)}
      className={`relative w-full h-[68vh] min-h-[440px] rounded-2xl overflow-hidden bg-[#06060d] border border-white/10 shadow-2xl select-none touch-none ${
        isPanning ? 'cursor-grabbing' : ''
      }`}
    >
      {/* Floating Zoom & Camera Controls */}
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
      </div>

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
            style={{ width: `${map.imageWidth || stageWidth}px`, height: `${map.imageHeight || stageHeight}px` }}
            className="absolute top-0 left-0 object-fill pointer-events-none select-none"
          />
        ) : (
          <div
            style={{ width: `${stageWidth}px`, height: `${stageHeight}px` }}
            className="absolute inset-0 bg-gradient-to-br from-[#0c1020] via-[#090b14] to-[#120b1c] pointer-events-none"
          />
        )}

        {/* 2. Main Tactical SVG Overlay (Pattern Grid, PF1e Reach, Cones, Fog Paths, Walls/Doors, Pings) */}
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

            {/* Hover Cell Highlight */}
            {hoverCell && !isWallDrawingMode && (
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
                isFogPaintingMode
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
                fill={masterTool === 'fogReveal' ? 'rgba(16, 185, 129, 0.32)' : 'rgba(255, 75, 96, 0.32)'}
                stroke={masterTool === 'fogReveal' ? '#10b981' : '#ff4b60'}
                strokeWidth={1.5}
                pointerEvents="none"
              />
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

              return (
                <g key={seg.id}>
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
                  {canMasterInteract && (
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
                        if (masterTool === 'eraseWall') {
                          onDeleteWall?.(seg.id)
                        } else if (isDoor) {
                          onToggleDoor?.(seg.id)
                        }
                      }}
                    >
                      <title>
                        {masterTool === 'eraseWall'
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
                />
              </>
            )}

            {/* 2F. Shared Radar Pings */}
            {activePings.map((p) => {
              const cx = (p.col + 0.5) * cellPx
              const cy = (p.row + 0.5) * cellPx
              const pingHex =
                p.color === 'magenta' ? '#d946ef' : p.color === 'amber' ? '#fbbf24' : '#00f0ff'
              return (
                <g key={p.id} data-testid={`map-ping-${p.col}-${p.row}`} pointerEvents="none">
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
        </svg>

        {/* 3. Interactive Token Pogs Layer */}
        {renderedTokens.map((tok) => {
          const isSelected = tok.id === selectedTokenId
          const isDraggingThis = dragState?.active && dragState.tokenId === tok.id
          const sizePx = tok.size * cellPx
          const leftPx = grid.offsetX + tok.col * cellPx
          const topPx = grid.offsetY + tok.row * cellPx
          const accentHex = ACCENT_HEX[tok.color] ?? '#00f0ff'

          const linkedChar =
            tok.characterId ? characters.find((c) => c.id === tok.characterId) : undefined
          const linkedSession =
            tok.characterId ? sessions[tok.characterId] : undefined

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
          } else if (tok.type === 'companion' && tok.companionId && linkedSession) {
            const compMax = tok.maxHp ?? 15
            const compCur = linkedSession.companionHp?.[tok.companionId] ?? compMax
            hpRatio = Math.max(0, Math.min(1, compCur / Math.max(1, compMax)))
            hpTitle = `${compCur}/${compMax} HP`
            conditionLabels = (linkedSession.companionConditions?.[tok.companionId] ?? []).map(
              (c) => getConditionInfo(c, locale).name
            )
          } else if (tok.type === 'enemy') {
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
            (role === 'master' ? masterTool === 'select' : !pingMode)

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
                isSelected
                  ? 'ring-2 ring-primary shadow-[0_0_20px_rgba(0,240,255,0.65)]'
                  : 'hover:brightness-110'
              }`}
            >
              {/* Token Circular Pog + HP Ring + Facing Indicator */}
              <div className="relative w-full h-full rounded-full bg-[#0b0d18]/95 border border-white/15 flex items-center justify-center overflow-visible">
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
                    className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full bg-error text-[9px] font-bold text-white leading-none shadow"
                  >
                    !{conditionLabels.length}
                  </span>
                )}

                {/* Enemy Stealth Badge (Master only) */}
                {role === 'master' && tok.type === 'enemy' && tok.isHidden && (
                  <span
                    data-testid={`token-hidden-badge-${tok.id}`}
                    className="absolute -top-1 -left-1 px-1 py-0.5 rounded bg-purple-600 text-[8px] font-bold uppercase text-white leading-none"
                  >
                    INV
                  </span>
                )}

                {/* Bottom Nameplate / Enemy Status */}
                <span className="absolute -bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap px-1.5 py-0.5 rounded bg-black/85 border border-white/10 text-[9px] font-label text-on-surface leading-none pointer-events-none">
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
