import { createHash, timingSafeEqual } from 'node:crypto'
import { neon } from '@neondatabase/serverless'
import type { ApiRequest, ApiResponse, SqlTagFn } from './sessions'
import type { ConditionType } from '../src/types/combat'
import type {
  AoEShape,
  AoETemplate,
  EnemyHealthStatus,
  FacingDirectionDeg,
  GridConfig,
  MapFogState,
  MapPing,
  MapToken,
  MapWallSegment,
  TacticalMapState,
  TacticalMapSummary,
  TokenAccentColor,
  TokenSizeCells,
} from '../src/types/map'

const FACING_DIRS: readonly FacingDirectionDeg[] = [0, 45, 90, 135, 180, 225, 270, 315]
const VALID_CONDITIONS: ReadonlySet<string> = new Set<ConditionType>([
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
])
const ENGINE_EPS = 1e-7
const INNER_CELL_SAMPLES: readonly [number, number][] = [
  [0.24, 0.24],
  [0.76, 0.24],
  [0.24, 0.76],
  [0.76, 0.76],
]
const STEP_DIRS: readonly [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
]

function cellKey(col: number, row: number): string {
  return `${col},${row}`
}

function parseCellKey(key: string): { col: number; row: number } | null {
  const parts = key.split(',')
  if (parts.length !== 2) return null
  const col = Number(parts[0])
  const row = Number(parts[1])
  if (!Number.isInteger(col) || !Number.isInteger(row)) return null
  return { col, row }
}

function isCellInBounds(col: number, row: number, cols: number, rows: number): boolean {
  return Number.isInteger(col) && Number.isInteger(row) && col >= 0 && row >= 0 && col < cols && row < rows
}

function isTokenInBounds(
  col: number,
  row: number,
  size: TokenSizeCells,
  cols: number,
  rows: number
): boolean {
  return (
    Number.isInteger(col) &&
    Number.isInteger(row) &&
    col >= 0 &&
    row >= 0 &&
    col + size <= cols &&
    row + size <= rows
  )
}

function getTokenOccupiedCells(token: Pick<MapToken, 'col' | 'row' | 'size'>): { col: number; row: number }[] {
  const cells: { col: number; row: number }[] = []
  for (let dr = 0; dr < token.size; dr++) {
    for (let dc = 0; dc < token.size; dc++) {
      cells.push({ col: token.col + dc, row: token.row + dr })
    }
  }
  return cells
}

function tokenOverlapsBlockedCells(
  col: number,
  row: number,
  size: TokenSizeCells,
  blockedCells?: ReadonlySet<string>
): boolean {
  if (!blockedCells || blockedCells.size === 0) return false
  for (let dr = 0; dr < size; dr++) {
    for (let dc = 0; dc < size; dc++) {
      if (blockedCells.has(cellKey(col + dc, row + dr))) return true
    }
  }
  return false
}

function normalizeDeg(deg: number): number {
  const mod = deg % 360
  return mod < 0 ? mod + 360 : mod
}

function shortestAngleDiffDeg(a: number, b: number): number {
  const diff = normalizeDeg(a - b)
  return diff > 180 ? diff - 360 : diff
}

function isValidFacingDeg(value: unknown): value is FacingDirectionDeg {
  return typeof value === 'number' && (FACING_DIRS as readonly number[]).includes(value)
}

function getBlockingSegments(walls: readonly MapWallSegment[]): MapWallSegment[] {
  return walls.filter((w) => w.kind === 'wall' || !w.open)
}

function filterWallsInBounds(
  walls: readonly MapWallSegment[],
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): MapWallSegment[] {
  const result: MapWallSegment[] = []
  for (const seg of walls) {
    const segMinX = Math.min(seg.x1, seg.x2)
    const segMaxX = Math.max(seg.x1, seg.x2)
    if (segMaxX < minX || segMinX > maxX) continue
    const segMinY = Math.min(seg.y1, seg.y2)
    const segMaxY = Math.max(seg.y1, seg.y2)
    if (segMaxY < minY || segMinY > maxY) continue
    result.push(seg)
  }
  return result
}

function segmentsIntersectClosed(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): boolean {
  const rX = bx - ax
  const rY = by - ay
  const sX = dx - cx
  const sY = dy - cy
  const denom = rX * sY - rY * sX
  const qpX = cx - ax
  const qpY = cy - ay
  const qpCrossR = qpX * rY - qpY * rX

  if (Math.abs(denom) < 1e-9) {
    if (Math.abs(qpCrossR) > 1e-7) return false
    const rLenSq = rX * rX + rY * rY
    if (rLenSq < 1e-12) return false
    const t0 = (qpX * rX + qpY * rY) / rLenSq
    const t1 = ((dx - ax) * rX + (dy - ay) * rY) / rLenSq
    const minT = Math.min(t0, t1)
    const maxT = Math.max(t0, t1)
    return maxT >= -ENGINE_EPS && minT <= 1 + ENGINE_EPS
  }

  const t = (qpX * sY - qpY * sX) / denom
  const u = (qpX * rY - qpY * rX) / denom
  return t >= 1e-5 && t <= 1 + ENGINE_EPS && u >= -ENGINE_EPS && u <= 1 + ENGINE_EPS
}

function isSegmentBlocked(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  blockingWalls: readonly MapWallSegment[]
): boolean {
  for (const seg of blockingWalls) {
    if (segmentsIntersectClosed(ax, ay, bx, by, seg.x1, seg.y1, seg.x2, seg.y2)) {
      return true
    }
  }
  return false
}

function computeTokenVisibleCells(
  token: Pick<MapToken, 'col' | 'row' | 'size' | 'facingDeg' | 'visionRangeCells' | 'coneAngleDeg'>,
  grid: Pick<GridConfig, 'cols' | 'rows' | 'visionRangeCells' | 'coneAngleDeg'>,
  walls: readonly MapWallSegment[]
): Set<string> {
  const visible = new Set<string>()
  const occupied = getTokenOccupiedCells(token)
  const origins: { x: number; y: number }[] = []

  for (const cell of occupied) {
    if (isCellInBounds(cell.col, cell.row, grid.cols, grid.rows)) {
      visible.add(cellKey(cell.col, cell.row))
      origins.push({ x: cell.col + 0.5, y: cell.row + 0.5 })
    }
  }

  if (origins.length === 0) return visible

  const range = Math.max(1, token.visionRangeCells ?? grid.visionRangeCells)
  const rawCone = token.coneAngleDeg ?? grid.coneAngleDeg
  const coneDeg = rawCone > 0 ? rawCone : 90
  const isFullCircle = coneDeg >= 360
  const halfCone = coneDeg / 2

  const minCol = Math.max(0, Math.floor(token.col - range - 1))
  const maxCol = Math.min(grid.cols - 1, Math.ceil(token.col + token.size + range + 1))
  const minRow = Math.max(0, Math.floor(token.row - range - 1))
  const maxRow = Math.min(grid.rows - 1, Math.ceil(token.row + token.size + range + 1))

  const blocking = filterWallsInBounds(
    getBlockingSegments(walls),
    token.col - range - 1,
    token.row - range - 1,
    token.col + token.size + range + 1,
    token.row + token.size + range + 1
  )

  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      const key = cellKey(c, r)
      if (visible.has(key)) continue

      const cx = c + 0.5
      const cy = r + 0.5

      for (const origin of origins) {
        const dx = cx - origin.x
        const dy = cy - origin.y
        const dist = Math.hypot(dx, dy)
        if (dist > range + 0.08) continue

        if (!isFullCircle) {
          const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI
          if (Math.abs(shortestAngleDiffDeg(angleDeg, token.facingDeg)) > halfCone + 0.5) {
            continue
          }
        }

        if (!isSegmentBlocked(origin.x, origin.y, cx, cy, blocking)) {
          visible.add(key)
          break
        }

        let clearCount = 0
        for (const [sx, sy] of INNER_CELL_SAMPLES) {
          const px = c + sx
          const py = r + sy
          const sdx = px - origin.x
          const sdy = py - origin.y
          if (Math.hypot(sdx, sdy) > range + 0.35) continue
          if (!isFullCircle) {
            const sAngle = (Math.atan2(sdy, sdx) * 180) / Math.PI
            if (Math.abs(shortestAngleDiffDeg(sAngle, token.facingDeg)) > halfCone + 2) continue
          }
          if (!isSegmentBlocked(origin.x, origin.y, px, py, blocking)) {
            clearCount++
            if (clearCount >= 2) break
          }
        }

        if (clearCount >= 2) {
          visible.add(key)
          break
        }
      }
    }
  }

  return visible
}

function computePartyVisibility(
  tokens: readonly MapToken[],
  grid: Pick<GridConfig, 'cols' | 'rows' | 'visionRangeCells' | 'coneAngleDeg'>,
  walls: readonly MapWallSegment[],
  fog: MapFogState
): {
  visibleCells: string[]
  exploredCells: string[]
  visibleSet: Set<string>
  exploredSet: Set<string>
} {
  const rawVisible = new Set<string>()
  for (const token of tokens) {
    if (token.type !== 'pc' && token.type !== 'companion') continue
    const tokenVis = computeTokenVisibleCells(token, grid, walls)
    for (const k of tokenVis) rawVisible.add(k)
  }

  const manualHidden = new Set(fog.manualHiddenCells)
  const manualRevealed = new Set(fog.manualRevealedCells)

  const visibleSet = new Set<string>()
  for (const k of rawVisible) {
    if (!manualHidden.has(k)) visibleSet.add(k)
  }
  for (const k of manualRevealed) {
    const parsed = parseCellKey(k)
    if (parsed && isCellInBounds(parsed.col, parsed.row, grid.cols, grid.rows) && !manualHidden.has(k)) {
      visibleSet.add(k)
    }
  }

  const exploredSet = new Set<string>()
  for (const k of fog.exploredCells) {
    const parsed = parseCellKey(k)
    if (parsed && isCellInBounds(parsed.col, parsed.row, grid.cols, grid.rows) && !manualHidden.has(k)) {
      exploredSet.add(k)
    }
  }
  for (const k of visibleSet) exploredSet.add(k)

  return {
    visibleCells: Array.from(visibleSet),
    exploredCells: Array.from(exploredSet),
    visibleSet,
    exploredSet,
  }
}

function isWallVisibleToParty(
  seg: MapWallSegment,
  exploredSet: ReadonlySet<string>
): boolean {
  const len = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1)
  const samples = Math.max(2, Math.ceil(len * 2))
  for (let i = 0; i <= samples; i++) {
    const t = i / samples
    const px = seg.x1 + (seg.x2 - seg.x1) * t
    const py = seg.y1 + (seg.y2 - seg.y1) * t
    if (
      exploredSet.has(cellKey(Math.floor(px), Math.floor(py))) ||
      exploredSet.has(cellKey(Math.floor(px - 0.01), Math.floor(py))) ||
      exploredSet.has(cellKey(Math.floor(px), Math.floor(py - 0.01))) ||
      exploredSet.has(cellKey(Math.floor(px - 0.01), Math.floor(py - 0.01)))
    ) {
      return true
    }
  }
  return false
}

class MinHeap<T> {
  private items: T[] = []
  private readonly scoreFn: (item: T) => number

  constructor(scoreFn: (item: T) => number) {
    this.scoreFn = scoreFn
  }

  get size(): number {
    return this.items.length
  }

  push(item: T): void {
    this.items.push(item)
    this.bubbleUp(this.items.length - 1)
  }

  pop(): T | undefined {
    if (this.items.length === 0) return undefined
    const top = this.items[0]
    const last = this.items.pop()!
    if (this.items.length > 0) {
      this.items[0] = last
      this.sinkDown(0)
    }
    return top
  }

  private bubbleUp(idx: number): void {
    const item = this.items[idx]
    const score = this.scoreFn(item)
    let i = idx
    while (i > 0) {
      const parentIdx = (i - 1) >> 1
      const parent = this.items[parentIdx]
      if (score >= this.scoreFn(parent)) break
      this.items[i] = parent
      i = parentIdx
    }
    this.items[i] = item
  }

  private sinkDown(idx: number): void {
    const len = this.items.length
    const item = this.items[idx]
    const score = this.scoreFn(item)
    let i = idx
    while (true) {
      const leftIdx = (i << 1) + 1
      const rightIdx = leftIdx + 1
      let smallestIdx = i
      let smallestScore = score

      if (leftIdx < len) {
        const ls = this.scoreFn(this.items[leftIdx])
        if (ls < smallestScore) {
          smallestIdx = leftIdx
          smallestScore = ls
        }
      }
      if (rightIdx < len) {
        const rs = this.scoreFn(this.items[rightIdx])
        if (rs < smallestScore) {
          smallestIdx = rightIdx
        }
      }
      if (smallestIdx === i) break
      this.items[i] = this.items[smallestIdx]
      i = smallestIdx
    }
    this.items[i] = item
  }
}

function octileHeuristicCellsPF1e(c1: number, r1: number, c2: number, r2: number): number {
  const dx = Math.abs(c1 - c2)
  const dy = Math.abs(r1 - r2)
  return Math.max(dx, dy) + Math.floor(Math.min(dx, dy) / 2)
}

function canStepToken(
  fromCol: number,
  fromRow: number,
  toCol: number,
  toRow: number,
  size: TokenSizeCells,
  grid: Pick<GridConfig, 'cols' | 'rows'>,
  walls: readonly MapWallSegment[]
): boolean {
  const dCol = toCol - fromCol
  const dRow = toRow - fromRow
  if (Math.abs(dCol) > 1 || Math.abs(dRow) > 1) return false
  if (dCol === 0 && dRow === 0) return true
  if (!isTokenInBounds(fromCol, fromRow, size, grid.cols, grid.rows)) return false
  if (!isTokenInBounds(toCol, toRow, size, grid.cols, grid.rows)) return false

  const blocking = getBlockingSegments(walls)
  for (let sr = 0; sr < size; sr++) {
    for (let sc = 0; sc < size; sc++) {
      const c1 = fromCol + sc
      const r1 = fromRow + sr
      const c2 = toCol + sc
      const r2 = toRow + sr
      const x1 = c1 + 0.5
      const y1 = r1 + 0.5
      const x2 = c2 + 0.5
      const y2 = r2 + 0.5
      if (isSegmentBlocked(x1, y1, x2, y2, blocking)) return false
      if (dCol !== 0 && dRow !== 0) {
        const midAx = c2 + 0.5
        const midAy = r1 + 0.5
        const midBx = c1 + 0.5
        const midBy = r2 + 0.5
        if (
          isSegmentBlocked(x1, y1, midAx, midAy, blocking) ||
          isSegmentBlocked(midAx, midAy, x2, y2, blocking) ||
          isSegmentBlocked(x1, y1, midBx, midBy, blocking) ||
          isSegmentBlocked(midBx, midBy, x2, y2, blocking)
        ) {
          return false
        }
      }
    }
  }
  return true
}

function validatePlayerTokenMove(
  token: MapToken,
  toCol: number,
  toRow: number,
  grid: Pick<GridConfig, 'cols' | 'rows'>,
  walls: readonly MapWallSegment[],
  blockedCells?: ReadonlySet<string>,
  occupiedDestCells?: ReadonlySet<string>
): {
  ok: boolean
  reason?: 'forbidden_token_type' | 'out_of_bounds' | 'blocked_by_wall' | 'occupied_cell'
  distanceFeet?: number
} {
  if (token.type !== 'pc' && token.type !== 'companion') {
    return { ok: false, reason: 'forbidden_token_type' }
  }
  if (!isTokenInBounds(toCol, toRow, token.size, grid.cols, grid.rows)) {
    return { ok: false, reason: 'out_of_bounds' }
  }
  if (token.col === toCol && token.row === toRow) {
    return { ok: true, distanceFeet: 0 }
  }
  if (
    tokenOverlapsBlockedCells(toCol, toRow, token.size, blockedCells) ||
    tokenOverlapsBlockedCells(toCol, toRow, token.size, occupiedDestCells)
  ) {
    return { ok: false, reason: 'occupied_cell' }
  }

  const maxPossibleCost = grid.cols * grid.rows * 2
  const bestStateCost = new Map<string, number>()
  const startState = `${token.col},${token.row},0`
  bestStateCost.set(startState, 0)
  const heap = new MinHeap<{ col: number; row: number; costCells: number; priority: number; diagParity: 0 | 1 }>(
    (n) => n.priority
  )
  heap.push({
    col: token.col,
    row: token.row,
    costCells: 0,
    priority: octileHeuristicCellsPF1e(token.col, token.row, toCol, toRow),
    diagParity: 0,
  })

  while (heap.size > 0) {
    const curr = heap.pop()!
    if (curr.col === toCol && curr.row === toRow) {
      return { ok: true, distanceFeet: curr.costCells * 5 }
    }

    const currStateKey = `${curr.col},${curr.row},${curr.diagParity}`
    const known = bestStateCost.get(currStateKey)
    if (known !== undefined && curr.costCells > known) continue

    for (const [dc, dr] of STEP_DIRS) {
      const nextCol = curr.col + dc
      const nextRow = curr.row + dr
      if (tokenOverlapsBlockedCells(nextCol, nextRow, token.size, blockedCells)) continue
      if (!canStepToken(curr.col, curr.row, nextCol, nextRow, token.size, grid, walls)) continue
      const isDiag = dc !== 0 && dr !== 0
      const stepCost = isDiag ? (curr.diagParity === 1 ? 2 : 1) : 1
      const nextCost = curr.costCells + stepCost
      if (nextCost > maxPossibleCost) continue
      const nextParity: 0 | 1 = isDiag ? (curr.diagParity === 0 ? 1 : 0) : curr.diagParity
      const nextStateKey = `${nextCol},${nextRow},${nextParity}`
      const prev = bestStateCost.get(nextStateKey)
      if (prev === undefined || nextCost < prev) {
        bestStateCost.set(nextStateKey, nextCost)
        heap.push({
          col: nextCol,
          row: nextRow,
          costCells: nextCost,
          priority: nextCost + octileHeuristicCellsPF1e(nextCol, nextRow, toCol, toRow),
          diagParity: nextParity,
        })
      }
    }
  }

  return { ok: false, reason: 'blocked_by_wall' }
}

function computeEnemyHealthStatus(
  currentHp: number | undefined,
  maxHp: number | undefined
): EnemyHealthStatus {
  const max = typeof maxHp === 'number' && maxHp > 0 ? maxHp : 10
  const cur = typeof currentHp === 'number' ? currentHp : max
  if (cur <= 0) return 'defeated'
  const ratio = cur / max
  if (ratio <= 0.25) return 'critical'
  if (ratio <= 0.5) return 'wounded'
  return 'healthy'
}

function isEnemyVisibleToParty(
  enemy: MapToken,
  visibleCellSet: ReadonlySet<string>
): boolean {
  if (enemy.isHidden) return false
  const cells = getTokenOccupiedCells(enemy)
  return cells.some((c) => visibleCellSet.has(cellKey(c.col, c.row)))
}

function filterMapStateForPlayer(map: TacticalMapState): TacticalMapState {
  const visibility = computePartyVisibility(map.tokens, map.grid, map.walls, map.fog)
  const filteredTokens: MapToken[] = []
  const visibleTokenIds = new Set<string>()
  for (const tok of map.tokens) {
    if (tok.type === 'pc' || tok.type === 'companion') {
      filteredTokens.push({ ...tok })
      visibleTokenIds.add(tok.id)
      continue
    }
    if (isEnemyVisibleToParty(tok, visibility.visibleSet)) {
      filteredTokens.push({
        id: tok.id,
        type: 'enemy',
        name: tok.name,
        label: tok.label,
        color: tok.color,
        col: tok.col,
        row: tok.row,
        size: tok.size,
        facingDeg: tok.facingDeg,
        healthStatus: computeEnemyHealthStatus(tok.currentHp, tok.maxHp),
        ...(tok.conditions && tok.conditions.length > 0 ? { conditions: [...tok.conditions] } : {}),
        ...(tok.initiative !== undefined ? { initiative: tok.initiative } : {}),
      })
      visibleTokenIds.add(tok.id)
    }
  }

  const safeActiveTurnTokenId =
    map.activeTurnTokenId && visibleTokenIds.has(map.activeTurnTokenId)
      ? map.activeTurnTokenId
      : null

  return {
    ...map,
    tokens: filteredTokens,
    fog: {
      exploredCells: visibility.exploredCells,
      manualRevealedCells: [...map.fog.manualRevealedCells],
      manualHiddenCells: [...map.fog.manualHiddenCells],
    },
    templates: map.templates ? [...map.templates] : [],
    activeTurnTokenId: safeActiveTurnTokenId,
  }
}

export const MAX_MAP_IMAGE_CHARS = 4_200_000 // ~3.1 MB binary in Base64, within Vercel 4.5 MB limit
export const PING_TTL_MS = 8_000
const MAX_PINGS = 12
const MAX_TEMPLATES = 16

interface StoredMapStatePayload {
  grid: GridConfig
  walls: MapWallSegment[]
  tokens: MapToken[]
  fog: MapFogState
  pings: MapPing[]
  templates?: AoETemplate[]
  activeTurnTokenId?: string | null
}

interface StoredMapRecord {
  id: string
  name: string
  isActive: boolean
  imageHash: string
  imageData: string
  imageWidth: number
  imageHeight: number
  state: StoredMapStatePayload
  createdAt: number
  updatedAt: number
}

const memoryMaps = new Map<string, StoredMapRecord>()
const ensuredUrls = new Set<string>()

export function resetMemoryMaps(): void {
  memoryMaps.clear()
}

export function getDatabaseUrl(
  env: Record<string, string | undefined> = process.env
): string | null {
  const raw =
    env.DATABASE_URL ??
    env.POSTGRES_URL ??
    env.NEON_DATABASE_URL ??
    ''
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : null
}

function generateId(prefix = 'map'): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`
    }
  } catch {
    // fallback
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 12)}`
}

function hashImageData(data: string): string {
  if (!data) return 'blank'
  return createHash('sha256').update(data).digest('hex').slice(0, 16)
}

function isStaticMapPath(data: string): boolean {
  return /^\/maps\/[a-zA-Z0-9/_-]+\.(webp|png|jpe?g)$/i.test(data)
}

function isValidImageDataUrl(data: string): boolean {
  if (data === '') return true
  if (isStaticMapPath(data)) return true
  return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(data)
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? Math.round(val) : fallback
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : fallback
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

const ALLOWED_CONE_ANGLES = new Set([90, 120, 180, 360])

const VALID_AOE_SHAPES: ReadonlySet<string> = new Set<AoEShape>(['burst', 'cone', 'line'])

function getHeaderCaseInsensitive(
  headers: ApiRequest['headers'],
  name: string
): string {
  if (!headers) return ''
  const target = name.toLowerCase()
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      if (Array.isArray(v)) return v[0] ?? ''
      return typeof v === 'string' ? v : ''
    }
  }
  return ''
}

function isMasterAuthorized(
  req: ApiRequest,
  env: Record<string, string | undefined>
): boolean {
  const required = (env.GM_PASSCODE ?? '').trim()
  if (!required) return true
  const provided = getHeaderCaseInsensitive(req.headers, 'x-gm-passcode').trim()
  if (!provided) return false
  const a = createHash('sha256').update(provided).digest()
  const b = createHash('sha256').update(required).digest()
  return timingSafeEqual(a, b)
}

export function normalizeGridConfig(raw: unknown): GridConfig {
  const obj = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const rawAngle = Number(obj.coneAngleDeg)
  const coneAngleDeg = ALLOWED_CONE_ANGLES.has(rawAngle) ? rawAngle : 90
  return {
    cols: clampInt(obj.cols, 24, 4, 80),
    rows: clampInt(obj.rows, 16, 4, 80),
    offsetX: clampNum(obj.offsetX, 0, -2000, 2000),
    offsetY: clampNum(obj.offsetY, 0, -2000, 2000),
    cellSizePx: clampNum(obj.cellSizePx, 64, 12, 512),
    gridOpacity: clampNum(obj.gridOpacity, 0.35, 0, 1),
    visionRangeCells: clampInt(obj.visionRangeCells, 8, 1, 40),
    coneAngleDeg,
    ...(obj.allowPlayerDoors !== undefined ? { allowPlayerDoors: Boolean(obj.allowPlayerDoors) } : {}),
  }
}

const VALID_COLORS: readonly TokenAccentColor[] = [
  'cyan',
  'magenta',
  'crimson',
  'violet',
  'amber',
  'emerald',
]

function normalizeWalls(raw: unknown): MapWallSegment[] {
  if (!Array.isArray(raw)) return []
  const clean: MapWallSegment[] = []
  for (const item of raw.slice(0, 1000)) {
    if (typeof item !== 'object' || item === null) continue
    const w = item as Record<string, unknown>
    const x1 = Number(w.x1)
    const y1 = Number(w.y1)
    const x2 = Number(w.x2)
    const y2 = Number(w.y2)
    if (![x1, y1, x2, y2].every(Number.isFinite)) continue
    if (Math.hypot(x2 - x1, y2 - y1) < 1e-3) continue
    const kind = w.kind === 'door' ? 'door' : 'wall'
    clean.push({
      id: typeof w.id === 'string' && w.id.trim() ? w.id.trim().slice(0, 48) : generateId('w'),
      x1,
      y1,
      x2,
      y2,
      kind,
      ...(kind === 'door' ? { open: Boolean(w.open) } : {}),
    })
  }
  return clean
}

function normalizeTokens(raw: unknown, grid: GridConfig): MapToken[] {
  if (!Array.isArray(raw)) return []
  const clean: MapToken[] = []
  for (const item of raw.slice(0, 200)) {
    if (typeof item !== 'object' || item === null) continue
    const t = item as Record<string, unknown>
    const type = t.type === 'pc' || t.type === 'companion' || t.type === 'enemy' ? t.type : 'enemy'
    const sizeRaw = Number(t.size)
    const size: TokenSizeCells = sizeRaw === 2 || sizeRaw === 3 ? sizeRaw : 1
    const col = clampInt(t.col, 0, 0, Math.max(0, grid.cols - size))
    const row = clampInt(t.row, 0, 0, Math.max(0, grid.rows - size))
    const facingDeg: FacingDirectionDeg = isValidFacingDeg(t.facingDeg) ? t.facingDeg : 90
    const color: TokenAccentColor = VALID_COLORS.includes(t.color as TokenAccentColor)
      ? (t.color as TokenAccentColor)
      : type === 'enemy'
        ? 'crimson'
        : 'cyan'
    const name = typeof t.name === 'string' && t.name.trim() ? t.name.trim().slice(0, 64) : 'Token'
    const label =
      typeof t.label === 'string' && t.label.trim()
        ? t.label.trim().slice(0, 4)
        : name.slice(0, 2).toUpperCase()

    const tok: MapToken = {
      id: typeof t.id === 'string' && t.id.trim() ? t.id.trim().slice(0, 64) : generateId('tok'),
      type,
      name,
      label,
      color,
      col,
      row,
      size,
      facingDeg,
    }

    if (typeof t.characterId === 'string' && t.characterId.trim()) {
      tok.characterId = t.characterId.trim().slice(0, 64)
    }
    if (typeof t.companionId === 'string' && t.companionId.trim()) {
      tok.companionId = t.companionId.trim().slice(0, 64)
    }
    if (typeof t.speedFeet === 'number' && Number.isFinite(t.speedFeet)) {
      tok.speedFeet = clampInt(t.speedFeet, 30, 5, 200)
    }
    if (typeof t.visionRangeCells === 'number' && Number.isFinite(t.visionRangeCells)) {
      tok.visionRangeCells = clampInt(t.visionRangeCells, grid.visionRangeCells, 1, 40)
    }
    if (t.coneAngleDeg !== undefined && ALLOWED_CONE_ANGLES.has(Number(t.coneAngleDeg))) {
      tok.coneAngleDeg = Number(t.coneAngleDeg)
    }
    if (typeof t.initiative === 'number' && Number.isFinite(t.initiative)) {
      tok.initiative = clampInt(t.initiative, 0, -20, 99)
    }
    if (Array.isArray(t.conditions)) {
      const validConds: ConditionType[] = []
      const seenConds = new Set<string>()
      for (const c of t.conditions) {
        if (typeof c === 'string' && VALID_CONDITIONS.has(c) && !seenConds.has(c)) {
          seenConds.add(c)
          validConds.push(c as ConditionType)
        }
      }
      if (validConds.length > 0) {
        tok.conditions = validConds
      }
    }
    if (type === 'enemy') {
      const maxHp = clampInt(t.maxHp, 15, 1, 9999)
      const currentHp = clampInt(t.currentHp, maxHp, -100, 9999)
      tok.maxHp = maxHp
      tok.currentHp = currentHp
      tok.isHidden = Boolean(t.isHidden)
    } else if (type === 'companion' && typeof t.maxHp === 'number' && Number.isFinite(t.maxHp)) {
      tok.maxHp = clampInt(t.maxHp, 15, 1, 9999)
    }

    if (isTokenInBounds(tok.col, tok.row, tok.size, grid.cols, grid.rows)) {
      clean.push(tok)
    }
  }
  return clean
}

function normalizeTemplates(raw: unknown, grid: GridConfig): AoETemplate[] {
  if (!Array.isArray(raw)) return []
  const clean: AoETemplate[] = []
  for (const item of raw.slice(-MAX_TEMPLATES)) {
    if (typeof item !== 'object' || item === null) continue
    const tpl = item as Record<string, unknown>
    const shapeRaw = typeof tpl.shape === 'string' ? tpl.shape : 'burst'
    if (!VALID_AOE_SHAPES.has(shapeRaw)) continue
    const originCol = clampInt(tpl.originCol, 0, 0, Math.max(0, grid.cols - 1))
    const originRow = clampInt(tpl.originRow, 0, 0, Math.max(0, grid.rows - 1))
    const radiusFeet = clampInt(tpl.radiusFeet, 20, 5, 120)
    const color: TokenAccentColor = VALID_COLORS.includes(tpl.color as TokenAccentColor)
      ? (tpl.color as TokenAccentColor)
      : 'amber'
    const entry: AoETemplate = {
      id: typeof tpl.id === 'string' && tpl.id.trim() ? tpl.id.trim().slice(0, 48) : generateId('aoe'),
      shape: shapeRaw as AoEShape,
      originCol,
      originRow,
      radiusFeet,
      color,
      createdAt: typeof tpl.createdAt === 'number' && Number.isFinite(tpl.createdAt) ? tpl.createdAt : Date.now(),
    }
    if (typeof tpl.targetCol === 'number' && Number.isFinite(tpl.targetCol)) {
      entry.targetCol = clampInt(tpl.targetCol, originCol, 0, Math.max(0, grid.cols - 1))
    }
    if (typeof tpl.targetRow === 'number' && Number.isFinite(tpl.targetRow)) {
      entry.targetRow = clampInt(tpl.targetRow, originRow, 0, Math.max(0, grid.rows - 1))
    }
    if (typeof tpl.label === 'string' && tpl.label.trim()) {
      entry.label = tpl.label.trim().slice(0, 32)
    }
    clean.push(entry)
  }
  return clean
}

function normalizeActiveTurnTokenId(raw: unknown, tokens: readonly MapToken[]): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null
  const id = raw.trim()
  return tokens.some((t) => t.id === id) ? id : null
}

function normalizeCellKeyList(raw: unknown, grid: GridConfig): string[] {
  if (!Array.isArray(raw)) return []
  const set = new Set<string>()
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const parsed = parseCellKey(item)
    if (parsed && isCellInBounds(parsed.col, parsed.row, grid.cols, grid.rows)) {
      set.add(`${parsed.col},${parsed.row}`)
    }
  }
  return Array.from(set)
}

function normalizeFog(raw: unknown, grid: GridConfig): MapFogState {
  const obj = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  return {
    exploredCells: normalizeCellKeyList(obj.exploredCells, grid),
    manualRevealedCells: normalizeCellKeyList(obj.manualRevealedCells, grid),
    manualHiddenCells: normalizeCellKeyList(obj.manualHiddenCells, grid),
  }
}

function pruneActivePings(pings: unknown, grid: GridConfig, now = Date.now()): MapPing[] {
  if (!Array.isArray(pings)) return []
  const valid: MapPing[] = []
  for (const item of pings) {
    if (typeof item !== 'object' || item === null) continue
    const p = item as Record<string, unknown>
    const createdAt = Number(p.createdAt)
    const col = Number(p.col)
    const row = Number(p.row)
    if (!Number.isFinite(createdAt) || now - createdAt > PING_TTL_MS) continue
    if (!isCellInBounds(col, row, grid.cols, grid.rows)) continue
    const color = p.color === 'magenta' || p.color === 'amber' ? p.color : 'cyan'
    valid.push({
      id: typeof p.id === 'string' && p.id ? p.id.slice(0, 48) : generateId('ping'),
      col,
      row,
      senderName:
        typeof p.senderName === 'string' && p.senderName.trim()
          ? p.senderName.trim().slice(0, 32)
          : 'Party',
      color,
      createdAt,
    })
  }
  return valid.slice(-MAX_PINGS)
}

async function ensureMapsSchema(sql: SqlTagFn, cacheKey?: string): Promise<void> {
  if (cacheKey && ensuredUrls.has(cacheKey)) return
  await sql`
    CREATE TABLE IF NOT EXISTS tactical_maps (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT FALSE,
      image_hash TEXT NOT NULL DEFAULT 'blank',
      image_data TEXT NOT NULL DEFAULT '',
      image_width INTEGER NOT NULL DEFAULT 1600,
      image_height INTEGER NOT NULL DEFAULT 1000,
      state JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  if (cacheKey) {
    ensuredUrls.add(cacheKey)
  }
}

function parseQuery(req: ApiRequest): Record<string, string> {
  const out: Record<string, string> = {}
  const queryObj = (req as { query?: Record<string, string | string[] | undefined> }).query
  if (queryObj) {
    for (const [k, v] of Object.entries(queryObj)) {
      const val = Array.isArray(v) ? v[0] : v
      if (typeof val === 'string') out[k] = val
    }
  }
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost')
      for (const [k, v] of parsed.searchParams.entries()) {
        if (!(k in out)) out[k] = v
      }
    } catch {
      // ignore invalid URL
    }
  }
  return out
}

function parseBody(body: unknown): Record<string, unknown> | null {
  if (typeof body === 'string') {
    if (!body.trim()) return {}
    try {
      const parsed = JSON.parse(body) as unknown
      return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null
    } catch {
      return null
    }
  }
  if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
    return body as Record<string, unknown>
  }
  return {}
}

function recordToSummary(rec: StoredMapRecord): TacticalMapSummary {
  const enemyCount = rec.state.tokens.filter((t) => t.type === 'enemy').length
  return {
    id: rec.id,
    name: rec.name,
    isActive: rec.isActive,
    cols: rec.state.grid.cols,
    rows: rec.state.grid.rows,
    tokenCount: rec.state.tokens.length,
    enemyCount,
    wallCount: rec.state.walls.length,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
  }
}

function recordToMapState(rec: StoredMapRecord, includeImage: boolean): TacticalMapState {
  const now = Date.now()
  const grid = normalizeGridConfig(rec.state.grid)
  const walls = normalizeWalls(rec.state.walls)
  const tokens = normalizeTokens(rec.state.tokens, grid)
  const fog = normalizeFog(rec.state.fog, grid)
  const templates = normalizeTemplates(rec.state.templates, grid)
  const activeTurnTokenId = normalizeActiveTurnTokenId(rec.state.activeTurnTokenId, tokens)
  const visibility = computePartyVisibility(tokens, grid, walls, fog)

  const state: TacticalMapState = {
    id: rec.id,
    name: rec.name,
    isActive: rec.isActive,
    imageHash: rec.imageHash,
    imageWidth: rec.imageWidth,
    imageHeight: rec.imageHeight,
    grid,
    walls,
    tokens,
    fog: {
      exploredCells: visibility.exploredCells,
      manualRevealedCells: fog.manualRevealedCells,
      manualHiddenCells: fog.manualHiddenCells,
    },
    pings: pruneActivePings(rec.state.pings, grid, now),
    templates,
    activeTurnTokenId,
    serverNow: now,
    updatedAt: rec.updatedAt,
  }

  if (includeImage || isStaticMapPath(rec.imageData)) {
    state.imageData = rec.imageData
  }

  return state
}

function rowToRecord(row: Record<string, unknown>): StoredMapRecord {
  const rawState =
    typeof row.state === 'string'
      ? (JSON.parse(row.state) as Record<string, unknown>)
      : typeof row.state === 'object' && row.state !== null
        ? (row.state as Record<string, unknown>)
        : {}

  const grid = normalizeGridConfig(rawState.grid)
  const tokens = normalizeTokens(rawState.tokens, grid)
  return {
    id: String(row.id ?? ''),
    name: String(row.name ?? 'Mappa'),
    isActive: Boolean(row.is_active),
    imageHash: String(row.image_hash ?? 'blank'),
    imageData: typeof row.image_data === 'string' ? row.image_data : '',
    imageWidth: clampInt(Number(row.image_width), 1600, 100, 10000),
    imageHeight: clampInt(Number(row.image_height), 1000, 100, 10000),
    state: {
      grid,
      walls: normalizeWalls(rawState.walls),
      tokens,
      fog: normalizeFog(rawState.fog, grid),
      pings: pruneActivePings(rawState.pings, grid),
      templates: normalizeTemplates(rawState.templates, grid),
      activeTurnTokenId: normalizeActiveTurnTokenId(rawState.activeTurnTokenId, tokens),
    },
    createdAt: Number(row.created_at_ms ?? Date.now()),
    updatedAt: Number(row.updated_at_ms ?? Date.now()),
  }
}

async function fetchRecordById(
  sql: SqlTagFn | null,
  id: string,
  includeImage: boolean
): Promise<StoredMapRecord | null> {
  if (!sql) {
    const mem = memoryMaps.get(id)
    if (!mem) return null
    return {
      ...mem,
      imageData: includeImage || isStaticMapPath(mem.imageData) ? mem.imageData : '',
    }
  }

  const rows = includeImage
    ? await sql`
        SELECT
          id, name, is_active, image_hash, image_data, image_width, image_height, state,
          (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms,
          (EXTRACT(EPOCH FROM updated_at) * 1000)::bigint AS updated_at_ms
        FROM tactical_maps
        WHERE id = ${id}
        LIMIT 1
      `
    : await sql`
        SELECT
          id, name, is_active, image_hash,
          CASE WHEN image_data LIKE '/maps/%' THEN image_data ELSE '' END AS image_data,
          image_width, image_height, state,
          (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms,
          (EXTRACT(EPOCH FROM updated_at) * 1000)::bigint AS updated_at_ms
        FROM tactical_maps
        WHERE id = ${id}
        LIMIT 1
      `

  if (rows.length === 0) return null
  return rowToRecord(rows[0])
}

async function fetchActiveRecord(
  sql: SqlTagFn | null,
  includeImage: boolean
): Promise<StoredMapRecord | null> {
  if (!sql) {
    for (const rec of memoryMaps.values()) {
      if (rec.isActive) {
        return {
          ...rec,
          imageData: includeImage || isStaticMapPath(rec.imageData) ? rec.imageData : '',
        }
      }
    }
    return null
  }

  const rows = includeImage
    ? await sql`
        SELECT
          id, name, is_active, image_hash, image_data, image_width, image_height, state,
          (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms,
          (EXTRACT(EPOCH FROM updated_at) * 1000)::bigint AS updated_at_ms
        FROM tactical_maps
        WHERE is_active = TRUE
        ORDER BY updated_at DESC
        LIMIT 1
      `
    : await sql`
        SELECT
          id, name, is_active, image_hash,
          CASE WHEN image_data LIKE '/maps/%' THEN image_data ELSE '' END AS image_data,
          image_width, image_height, state,
          (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms,
          (EXTRACT(EPOCH FROM updated_at) * 1000)::bigint AS updated_at_ms
        FROM tactical_maps
        WHERE is_active = TRUE
        ORDER BY updated_at DESC
        LIMIT 1
      `

  if (rows.length === 0) return null
  return rowToRecord(rows[0])
}

async function saveStateOnly(
  sql: SqlTagFn | null,
  id: string,
  statePayload: StoredMapStatePayload,
  name?: string
): Promise<number> {
  const now = Date.now()
  if (!sql) {
    const existing = memoryMaps.get(id)
    if (existing) {
      existing.state = statePayload
      if (name) existing.name = name
      existing.updatedAt = now
    }
    return now
  }

  const stateJson = JSON.stringify(statePayload)
  const rows = name
    ? await sql`
        UPDATE tactical_maps
        SET state = ${stateJson}::jsonb, name = ${name}, updated_at = NOW()
        WHERE id = ${id}
        RETURNING (EXTRACT(EPOCH FROM updated_at) * 1000)::bigint AS updated_at_ms
      `
    : await sql`
        UPDATE tactical_maps
        SET state = ${stateJson}::jsonb, updated_at = NOW()
        WHERE id = ${id}
        RETURNING (EXTRACT(EPOCH FROM updated_at) * 1000)::bigint AS updated_at_ms
      `
  return Number(rows[0]?.updated_at_ms ?? now)
}

async function saveStateConditional(
  sql: SqlTagFn | null,
  id: string,
  statePayload: StoredMapStatePayload,
  expectedUpdatedAtMs: number
): Promise<number | null> {
  if (!sql) {
    return saveStateOnly(null, id, statePayload)
  }

  const stateJson = JSON.stringify(statePayload)
  const rows = await sql`
    UPDATE tactical_maps
    SET state = ${stateJson}::jsonb, updated_at = NOW()
    WHERE id = ${id}
      AND (EXTRACT(EPOCH FROM updated_at) * 1000)::bigint = ${expectedUpdatedAtMs}
    RETURNING (EXTRACT(EPOCH FROM updated_at) * 1000)::bigint AS updated_at_ms
  `
  if (rows.length === 0) return null
  return Number(rows[0]?.updated_at_ms ?? Date.now())
}

export async function handleMapsRequest(
  req: ApiRequest,
  res: ApiResponse,
  options?: {
    env?: Record<string, string | undefined>
    sql?: SqlTagFn
  }
): Promise<void> {
  res.setHeader?.('Cache-Control', 'no-store')

  if (req.method === 'OPTIONS') {
    const s = res.status(204)
    if (s.end) s.end()
    else s.json({})
    return
  }

  const env = options?.env ?? process.env
  const dbUrl = options?.sql ? 'injected' : getDatabaseUrl(env)
  const sql: SqlTagFn | null = options?.sql ?? (dbUrl ? (neon(dbUrl) as unknown as SqlTagFn) : null)

  try {
    if (sql) {
      await ensureMapsSchema(sql, options?.sql ? undefined : dbUrl ?? undefined)
    }

    const query = parseQuery(req)

    // -------------------------------------------------------------------------
    // GET: authStatus, list maps, get active map, or get map by id
    // -------------------------------------------------------------------------
    if (req.method === 'GET') {
      if (query.authStatus === '1') {
        const required = Boolean((env.GM_PASSCODE ?? '').trim())
        res.status(200).json({
          required,
          authenticated: isMasterAuthorized(req, env),
        })
        return
      }

      const role = query.role === 'master' ? 'master' : 'player'
      const includeImage = query.includeImage === '1' || query.image === '1'

      if (role === 'master' && !isMasterAuthorized(req, env)) {
        res.status(401).json({ error: 'Codice Master richiesto o non valido', authRequired: true })
        return
      }

      if (query.list === '1') {
        if (role !== 'master') {
          res.status(403).json({ error: 'Solo il Master può elencare la libreria mappe' })
          return
        }
        if (!sql) {
          const summaries = Array.from(memoryMaps.values())
            .sort((a, b) => b.updatedAt - a.updatedAt)
            .map(recordToSummary)
          res.status(200).json({ maps: summaries })
          return
        }

        const rows = await sql`
          SELECT
            id, name, is_active, image_hash, image_width, image_height, state,
            (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms,
            (EXTRACT(EPOCH FROM updated_at) * 1000)::bigint AS updated_at_ms
          FROM tactical_maps
          ORDER BY updated_at DESC
        `
        const summaries = rows.map((r) => recordToSummary(rowToRecord(r)))
        res.status(200).json({ maps: summaries })
        return
      }

      if (query.active === '1') {
        const rec = await fetchActiveRecord(sql, includeImage)
        if (!rec) {
          res.status(200).json({ map: null, serverNow: Date.now() })
          return
        }

        const since = query.since ? Number(query.since) : NaN
        const matchesMap = !query.mapId || query.mapId === rec.id
        if (matchesMap && Number.isFinite(since) && rec.updatedAt <= since && !includeImage) {
          res.status(200).json({
            unchanged: true,
            mapId: rec.id,
            updatedAt: rec.updatedAt,
            serverNow: Date.now(),
          })
          return
        }

        const fullState = recordToMapState(rec, includeImage)
        const payload = role === 'master' ? fullState : filterMapStateForPlayer(fullState)
        res.status(200).json({ map: payload, serverNow: fullState.serverNow })
        return
      }

      if (query.id) {
        const rec = await fetchRecordById(sql, query.id, includeImage)
        if (!rec) {
          res.status(404).json({ error: 'Mappa non trovata' })
          return
        }
        if (role !== 'master' && !rec.isActive) {
          res.status(403).json({ error: 'Mappa non attiva per i giocatori' })
          return
        }
        const fullState = recordToMapState(rec, includeImage)
        const payload = role === 'master' ? fullState : filterMapStateForPlayer(fullState)
        res.status(200).json({ map: payload, serverNow: fullState.serverNow })
        return
      }

      res.status(400).json({ error: 'Parametro query mancante (list, active o id)' })
      return
    }

    // -------------------------------------------------------------------------
    // POST: create a new map in the Master library
    // -------------------------------------------------------------------------
    if (req.method === 'POST') {
      const body = parseBody(req.body)
      if (!body) {
        res.status(400).json({ error: 'Payload JSON non valido' })
        return
      }
      if (body.role !== 'master') {
        res.status(403).json({ error: 'Solo il Master può creare nuove mappe' })
        return
      }
      if (!isMasterAuthorized(req, env)) {
        res.status(401).json({ error: 'Codice Master richiesto o non valido', authRequired: true })
        return
      }

      const name =
        typeof body.name === 'string' && body.name.trim()
          ? body.name.trim().slice(0, 80)
          : 'Nuova Mappa Tattica'
      const imageData = typeof body.imageData === 'string' ? body.imageData.trim() : ''
      if (imageData.length > MAX_MAP_IMAGE_CHARS) {
        res.status(413).json({ error: 'Immagine troppo pesante (max ~3 MB compressa)' })
        return
      }
      if (!isValidImageDataUrl(imageData)) {
        res.status(400).json({ error: 'Formato immagine non valido (richiesto PNG, JPEG, WebP o GIF)' })
        return
      }

      const imageWidth = clampInt(body.imageWidth, 1600, 100, 10000)
      const imageHeight = clampInt(body.imageHeight, 1000, 100, 10000)
      const grid = normalizeGridConfig(body.grid)
      const walls = normalizeWalls(body.walls)
      const tokens = normalizeTokens(body.tokens, grid)
      const fog = normalizeFog(body.fog, grid)
      const templates = normalizeTemplates(body.templates, grid)
      const activeTurnTokenId = normalizeActiveTurnTokenId(body.activeTurnTokenId, tokens)
      const visibility = computePartyVisibility(tokens, grid, walls, fog)

      const statePayload: StoredMapStatePayload = {
        grid,
        walls,
        tokens,
        fog: {
          exploredCells: visibility.exploredCells,
          manualRevealedCells: fog.manualRevealedCells,
          manualHiddenCells: fog.manualHiddenCells,
        },
        pings: [],
        templates,
        activeTurnTokenId,
      }

      const id = generateId('map')
      const imageHash = hashImageData(imageData)
      const now = Date.now()
      const setActive = body.setActive !== false

      if (!sql) {
        const shouldActivate = setActive || memoryMaps.size === 0
        if (shouldActivate) {
          for (const existing of memoryMaps.values()) {
            existing.isActive = false
          }
        }
        const rec: StoredMapRecord = {
          id,
          name,
          isActive: shouldActivate,
          imageHash,
          imageData,
          imageWidth,
          imageHeight,
          state: statePayload,
          createdAt: now,
          updatedAt: now,
        }
        memoryMaps.set(id, rec)
        res.status(201).json({
          map: recordToMapState(rec, false),
          summary: recordToSummary(rec),
        })
        return
      }

      if (setActive) {
        await sql`UPDATE tactical_maps SET is_active = FALSE WHERE is_active = TRUE`
      }

      const stateJson = JSON.stringify(statePayload)
      const inserted = await sql`
        INSERT INTO tactical_maps (
          id, name, is_active, image_hash, image_data, image_width, image_height, state, created_at, updated_at
        )
        VALUES (
          ${id}, ${name}, ${setActive}, ${imageHash}, ${imageData}, ${imageWidth}, ${imageHeight},
          ${stateJson}::jsonb, NOW(), NOW()
        )
        RETURNING
          id, name, is_active, image_hash, image_width, image_height, state,
          (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms,
          (EXTRACT(EPOCH FROM updated_at) * 1000)::bigint AS updated_at_ms
      `
      const rec = rowToRecord(inserted[0])
      res.status(201).json({
        map: recordToMapState(rec, false),
        summary: recordToSummary(rec),
      })
      return
    }

    // -------------------------------------------------------------------------
    // PATCH: Player actions (moveToken, rotateToken, sendPing) & Master actions
    // -------------------------------------------------------------------------
    if (req.method === 'PATCH') {
      const body = parseBody(req.body)
      if (!body) {
        res.status(400).json({ error: 'Payload JSON non valido' })
        return
      }

      const role = body.role === 'master' ? 'master' : 'player'
      const action = typeof body.action === 'string' ? body.action : ''
      const mapId = typeof body.mapId === 'string' ? body.mapId.trim() : ''

      if (!mapId) {
        res.status(400).json({ error: 'mapId obbligatorio' })
        return
      }

      // ---- PLAYER ACTIONS ----
      if (role === 'player') {
        if (
          action !== 'moveToken' &&
          action !== 'rotateToken' &&
          action !== 'sendPing' &&
          action !== 'toggleDoor'
        ) {
          res.status(403).json({ error: 'Azione non consentita ai giocatori' })
          return
        }

        const MAX_CONCURRENCY_RETRIES = 2

        for (let attempt = 0; attempt <= MAX_CONCURRENCY_RETRIES; attempt++) {
          const rec = await fetchRecordById(sql, mapId, false)
          if (!rec || !rec.isActive) {
            res.status(404).json({ error: 'Mappa attiva non trovata' })
            return
          }

          const { grid, walls, tokens, fog } = rec.state
          const templates = rec.state.templates ?? []
          const activeTurnTokenId = rec.state.activeTurnTokenId ?? null
          const pings = pruneActivePings(rec.state.pings, grid)

          if (action === 'moveToken') {
            const tokenId = typeof body.tokenId === 'string' ? body.tokenId : ''
            const col = Number(body.col)
            const row = Number(body.row)
            const tokenIdx = tokens.findIndex((t) => t.id === tokenId)
            if (tokenIdx === -1) {
              res.status(404).json({ error: 'Tondino non trovato' })
              return
            }

            const targetToken = tokens[tokenIdx]
            const currentVis = computePartyVisibility(tokens, grid, walls, fog)
            const visibleEnemyCells = new Set<string>()
            const otherTokenCells = new Set<string>()
            for (const other of tokens) {
              if (other.id === targetToken.id) continue
              if (other.type === 'enemy') {
                if (isEnemyVisibleToParty(other, currentVis.visibleSet)) {
                  for (const c of getTokenOccupiedCells(other)) {
                    visibleEnemyCells.add(cellKey(c.col, c.row))
                  }
                }
              } else {
                for (const c of getTokenOccupiedCells(other)) {
                  otherTokenCells.add(cellKey(c.col, c.row))
                }
              }
            }

            const validation = validatePlayerTokenMove(
              targetToken,
              col,
              row,
              grid,
              walls,
              visibleEnemyCells,
              otherTokenCells
            )
            if (!validation.ok) {
              if (validation.reason === 'forbidden_token_type') {
                res.status(403).json({ error: 'I giocatori possono muovere solo i tondini alleati' })
                return
              }
              if (validation.reason === 'occupied_cell') {
                res.status(400).json({
                  error: 'Casella occupata da un altro tondino',
                  reason: 'occupied_cell',
                })
                return
              }
              res.status(400).json({
                error: 'Movimento bloccato da muro, porta chiusa o fuori griglia',
                reason: validation.reason,
              })
              return
            }

            const nextFacing =
              body.facingDeg !== undefined
                ? isValidFacingDeg(body.facingDeg)
                  ? body.facingDeg
                  : null
                : targetToken.facingDeg

            if (nextFacing === null) {
              res.status(400).json({ error: 'Direzione cono visivo non valida' })
              return
            }

            const updatedTokens = tokens.map((t, i) =>
              i === tokenIdx ? { ...t, col, row, facingDeg: nextFacing } : t
            )
            const visibility = computePartyVisibility(updatedTokens, grid, walls, fog)
            const nextState: StoredMapStatePayload = {
              grid,
              walls,
              tokens: updatedTokens,
              fog: {
                exploredCells: visibility.exploredCells,
                manualRevealedCells: fog.manualRevealedCells,
                manualHiddenCells: fog.manualHiddenCells,
              },
              pings,
              templates,
              activeTurnTokenId,
            }
            const savedAt = await saveStateConditional(sql, rec.id, nextState, rec.updatedAt)
            if (savedAt === null) {
              if (attempt < MAX_CONCURRENCY_RETRIES) continue
              res.status(409).json({ error: 'Conflitto aggiornamento mappa, riprova' })
              return
            }
            rec.updatedAt = savedAt
            rec.state = nextState

            const full = recordToMapState(rec, false)
            res.status(200).json({
              map: filterMapStateForPlayer(full),
              distanceFeet: validation.distanceFeet ?? 0,
            })
            return
          }

          if (action === 'rotateToken') {
            const tokenId = typeof body.tokenId === 'string' ? body.tokenId : ''
            const facingDeg = body.facingDeg
            if (!isValidFacingDeg(facingDeg)) {
              res.status(400).json({ error: 'Direzione cono visivo non valida (richiesto multiplo di 45°)' })
              return
            }
            const tokenIdx = tokens.findIndex((t) => t.id === tokenId)
            if (tokenIdx === -1) {
              res.status(404).json({ error: 'Tondino non trovato' })
              return
            }
            const targetToken = tokens[tokenIdx]
            if (targetToken.type !== 'pc' && targetToken.type !== 'companion') {
              res.status(403).json({ error: 'I giocatori possono ruotare solo i tondini alleati' })
              return
            }

            const updatedTokens = tokens.map((t, i) =>
              i === tokenIdx ? { ...t, facingDeg } : t
            )
            const visibility = computePartyVisibility(updatedTokens, grid, walls, fog)
            const nextState: StoredMapStatePayload = {
              grid,
              walls,
              tokens: updatedTokens,
              fog: {
                exploredCells: visibility.exploredCells,
                manualRevealedCells: fog.manualRevealedCells,
                manualHiddenCells: fog.manualHiddenCells,
              },
              pings,
              templates,
              activeTurnTokenId,
            }
            const savedAt = await saveStateConditional(sql, rec.id, nextState, rec.updatedAt)
            if (savedAt === null) {
              if (attempt < MAX_CONCURRENCY_RETRIES) continue
              res.status(409).json({ error: 'Conflitto aggiornamento mappa, riprova' })
              return
            }
            rec.updatedAt = savedAt
            rec.state = nextState

            const full = recordToMapState(rec, false)
            res.status(200).json({ map: filterMapStateForPlayer(full) })
            return
          }

          if (action === 'toggleDoor') {
            if (!grid.allowPlayerDoors) {
              res.status(403).json({ error: 'Il Master non ha abilitato le porte ai giocatori' })
              return
            }
            const wallId = typeof body.wallId === 'string' ? body.wallId : ''
            const doorIdx = walls.findIndex((w) => w.id === wallId && w.kind === 'door')
            if (doorIdx === -1) {
              res.status(404).json({ error: 'Porta non trovata' })
              return
            }
            const currentVis = computePartyVisibility(tokens, grid, walls, fog)
            if (!isWallVisibleToParty(walls[doorIdx], currentVis.exploredSet)) {
              res.status(403).json({ error: 'Porta non ancora scoperta dal gruppo' })
              return
            }

            const updatedWalls = walls.map((w, i) =>
              i === doorIdx ? { ...w, open: !w.open } : w
            )
            const visibility = computePartyVisibility(tokens, grid, updatedWalls, fog)
            const nextState: StoredMapStatePayload = {
              grid,
              walls: updatedWalls,
              tokens,
              fog: {
                exploredCells: visibility.exploredCells,
                manualRevealedCells: fog.manualRevealedCells,
                manualHiddenCells: fog.manualHiddenCells,
              },
              pings,
              templates,
              activeTurnTokenId,
            }
            const savedAt = await saveStateConditional(sql, rec.id, nextState, rec.updatedAt)
            if (savedAt === null) {
              if (attempt < MAX_CONCURRENCY_RETRIES) continue
              res.status(409).json({ error: 'Conflitto aggiornamento mappa, riprova' })
              return
            }
            rec.updatedAt = savedAt
            rec.state = nextState

            const full = recordToMapState(rec, false)
            res.status(200).json({ map: filterMapStateForPlayer(full) })
            return
          }

          if (action === 'sendPing') {
            const col = Number(body.col)
            const row = Number(body.row)
            if (!isCellInBounds(col, row, grid.cols, grid.rows)) {
              res.status(400).json({ error: 'Coordinate ping fuori dalla griglia' })
              return
            }
            const senderName =
              typeof body.senderName === 'string' && body.senderName.trim()
                ? body.senderName.trim().slice(0, 32)
                : 'Giocatore'
            const color: MapPing['color'] =
              body.color === 'magenta' || body.color === 'amber' ? body.color : 'cyan'
            const nextPings: MapPing[] = [
              ...pings,
              { id: generateId('ping'), col, row, senderName, color, createdAt: Date.now() },
            ].slice(-MAX_PINGS)

            const nextState: StoredMapStatePayload = {
              grid,
              walls,
              tokens,
              fog,
              pings: nextPings,
              templates,
              activeTurnTokenId,
            }
            const savedAt = await saveStateConditional(sql, rec.id, nextState, rec.updatedAt)
            if (savedAt === null) {
              if (attempt < MAX_CONCURRENCY_RETRIES) continue
              res.status(409).json({ error: 'Conflitto aggiornamento mappa, riprova' })
              return
            }
            rec.updatedAt = savedAt
            rec.state = nextState

            const full = recordToMapState(rec, false)
            res.status(200).json({ map: filterMapStateForPlayer(full) })
            return
          }
        }
      }

      // ---- MASTER ACTIONS ----
      if (!isMasterAuthorized(req, env)) {
        res.status(401).json({ error: 'Codice Master richiesto o non valido', authRequired: true })
        return
      }

      if (action === 'setActive') {
        const rec = await fetchRecordById(sql, mapId, false)
        if (!rec) {
          res.status(404).json({ error: 'Mappa non trovata' })
          return
        }

        if (!sql) {
          for (const item of memoryMaps.values()) {
            item.isActive = item.id === mapId
            if (item.id === mapId) item.updatedAt = Date.now()
          }
          const updated = memoryMaps.get(mapId)!
          res.status(200).json({ map: recordToMapState(updated, false) })
          return
        }

        await sql`UPDATE tactical_maps SET is_active = FALSE WHERE is_active = TRUE`
        const rows = await sql`
          UPDATE tactical_maps
          SET is_active = TRUE, updated_at = NOW()
          WHERE id = ${mapId}
          RETURNING
            id, name, is_active, image_hash, image_width, image_height, state,
            (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS created_at_ms,
            (EXTRACT(EPOCH FROM updated_at) * 1000)::bigint AS updated_at_ms
        `
        const updatedRec = rowToRecord(rows[0])
        res.status(200).json({ map: recordToMapState(updatedRec, false) })
        return
      }

      if (action === 'fogOverride') {
        const rec = await fetchRecordById(sql, mapId, false)
        if (!rec) {
          res.status(404).json({ error: 'Mappa non trovata' })
          return
        }
        const mode = body.mode
        const { grid, walls, tokens } = rec.state
        let nextFog: MapFogState = { ...rec.state.fog }

        if (mode === 'reset') {
          const vis = computePartyVisibility(tokens, grid, walls, {
            exploredCells: [],
            manualRevealedCells: [],
            manualHiddenCells: [],
          })
          nextFog = {
            exploredCells: vis.exploredCells,
            manualRevealedCells: [],
            manualHiddenCells: [],
          }
        } else if (mode === 'reveal') {
          const targetCells = normalizeCellKeyList(body.cells, grid)
          const targetSet = new Set(targetCells)
          const revealed = new Set([...nextFog.manualRevealedCells, ...targetCells])
          const hidden = nextFog.manualHiddenCells.filter((k) => !targetSet.has(k))
          const explored = new Set([...nextFog.exploredCells, ...targetCells])
          nextFog = {
            exploredCells: Array.from(explored),
            manualRevealedCells: Array.from(revealed),
            manualHiddenCells: hidden,
          }
        } else if (mode === 'hide') {
          const targetCells = normalizeCellKeyList(body.cells, grid)
          const targetSet = new Set(targetCells)
          const hidden = new Set([...nextFog.manualHiddenCells, ...targetCells])
          const revealed = nextFog.manualRevealedCells.filter((k) => !targetSet.has(k))
          const explored = nextFog.exploredCells.filter((k) => !targetSet.has(k))
          nextFog = {
            exploredCells: explored,
            manualRevealedCells: revealed,
            manualHiddenCells: Array.from(hidden),
          }
        } else if (mode === 'revealAll') {
          const allCells: string[] = []
          for (let r = 0; r < grid.rows; r++) {
            for (let c = 0; c < grid.cols; c++) {
              allCells.push(`${c},${r}`)
            }
          }
          nextFog = {
            exploredCells: allCells,
            manualRevealedCells: allCells,
            manualHiddenCells: [],
          }
        } else if (mode === 'hideAll') {
          const allCells: string[] = []
          for (let r = 0; r < grid.rows; r++) {
            for (let c = 0; c < grid.cols; c++) {
              allCells.push(`${c},${r}`)
            }
          }
          nextFog = {
            exploredCells: [],
            manualRevealedCells: [],
            manualHiddenCells: allCells,
          }
        } else {
          res.status(400).json({
            error: 'Modalità fogOverride non valida (reset, reveal, hide, revealAll o hideAll)',
          })
          return
        }

        const vis = computePartyVisibility(tokens, grid, walls, nextFog)
        nextFog.exploredCells = vis.exploredCells

        const nextState: StoredMapStatePayload = {
          grid,
          walls,
          tokens,
          fog: nextFog,
          pings: pruneActivePings(rec.state.pings, grid),
          templates: rec.state.templates ?? [],
          activeTurnTokenId: rec.state.activeTurnTokenId ?? null,
        }
        rec.updatedAt = await saveStateOnly(sql, rec.id, nextState)
        rec.state = nextState
        res.status(200).json({ map: recordToMapState(rec, false) })
        return
      }

      if (action === 'sendPing') {
        const rec = await fetchRecordById(sql, mapId, false)
        if (!rec) {
          res.status(404).json({ error: 'Mappa non trovata' })
          return
        }
        const { grid, walls, tokens, fog } = rec.state
        const col = Number(body.col)
        const row = Number(body.row)
        if (!isCellInBounds(col, row, grid.cols, grid.rows)) {
          res.status(400).json({ error: 'Coordinate ping fuori dalla griglia' })
          return
        }
        const nextPings = [
          ...pruneActivePings(rec.state.pings, grid),
          {
            id: generateId('ping'),
            col,
            row,
            senderName: 'Master',
            color: 'magenta' as const,
            createdAt: Date.now(),
          },
        ].slice(-MAX_PINGS)

        const nextState: StoredMapStatePayload = {
          grid,
          walls,
          tokens,
          fog,
          pings: nextPings,
          templates: rec.state.templates ?? [],
          activeTurnTokenId: rec.state.activeTurnTokenId ?? null,
        }
        rec.updatedAt = await saveStateOnly(sql, rec.id, nextState)
        rec.state = nextState
        res.status(200).json({ map: recordToMapState(rec, false) })
        return
      }

      if (action === 'updateMap') {
        const hasNewImage = typeof body.imageData === 'string'
        const hasImageDims = body.imageWidth !== undefined || body.imageHeight !== undefined
        // Never fetch multi-MB image_data out of Postgres on routine Master edits
        const rec = await fetchRecordById(sql, mapId, false)
        if (!rec) {
          res.status(404).json({ error: 'Mappa non trovata' })
          return
        }

        const nextName =
          typeof body.name === 'string' && body.name.trim()
            ? body.name.trim().slice(0, 80)
            : rec.name

        if (hasNewImage) {
          const img = (body.imageData as string).trim()
          if (img.length > MAX_MAP_IMAGE_CHARS) {
            res.status(413).json({ error: 'Immagine troppo pesante (max ~3 MB compressa)' })
            return
          }
          if (!isValidImageDataUrl(img)) {
            res.status(400).json({ error: 'Formato immagine non valido' })
            return
          }
          rec.imageData = img
          rec.imageHash = hashImageData(img)
        }

        if (body.imageWidth !== undefined) {
          rec.imageWidth = clampInt(body.imageWidth, rec.imageWidth, 100, 10000)
        }
        if (body.imageHeight !== undefined) {
          rec.imageHeight = clampInt(body.imageHeight, rec.imageHeight, 100, 10000)
        }

        const nextGrid = body.grid !== undefined ? normalizeGridConfig(body.grid) : rec.state.grid
        const nextWalls = body.walls !== undefined ? normalizeWalls(body.walls) : rec.state.walls
        const nextTokens =
          body.tokens !== undefined
            ? normalizeTokens(body.tokens, nextGrid)
            : normalizeTokens(rec.state.tokens, nextGrid)
        const baseFog =
          body.fog !== undefined
            ? normalizeFog(body.fog, nextGrid)
            : normalizeFog(rec.state.fog, nextGrid)
        const nextTemplates =
          body.templates !== undefined
            ? normalizeTemplates(body.templates, nextGrid)
            : normalizeTemplates(rec.state.templates, nextGrid)
        const nextActiveTurnTokenId =
          body.activeTurnTokenId !== undefined
            ? normalizeActiveTurnTokenId(body.activeTurnTokenId, nextTokens)
            : normalizeActiveTurnTokenId(rec.state.activeTurnTokenId, nextTokens)
        const visibility = computePartyVisibility(nextTokens, nextGrid, nextWalls, baseFog)

        const nextState: StoredMapStatePayload = {
          grid: nextGrid,
          walls: nextWalls,
          tokens: nextTokens,
          fog: {
            exploredCells: visibility.exploredCells,
            manualRevealedCells: baseFog.manualRevealedCells,
            manualHiddenCells: baseFog.manualHiddenCells,
          },
          pings: pruneActivePings(rec.state.pings, nextGrid),
          templates: nextTemplates,
          activeTurnTokenId: nextActiveTurnTokenId,
        }

        if (hasNewImage) {
          const now = Date.now()
          if (!sql) {
            const mem = memoryMaps.get(mapId)
            if (mem) {
              mem.name = nextName
              mem.imageData = rec.imageData
              mem.imageHash = rec.imageHash
              mem.imageWidth = rec.imageWidth
              mem.imageHeight = rec.imageHeight
              mem.state = nextState
              mem.updatedAt = now
            }
            rec.updatedAt = now
          } else {
            const stateJson = JSON.stringify(nextState)
            const rows = await sql`
              UPDATE tactical_maps
              SET
                name = ${nextName},
                image_hash = ${rec.imageHash},
                image_data = ${rec.imageData},
                image_width = ${rec.imageWidth},
                image_height = ${rec.imageHeight},
                state = ${stateJson}::jsonb,
                updated_at = NOW()
              WHERE id = ${mapId}
              RETURNING (EXTRACT(EPOCH FROM updated_at) * 1000)::bigint AS updated_at_ms
            `
            rec.updatedAt = Number(rows[0]?.updated_at_ms ?? now)
          }
        } else if (hasImageDims) {
          const now = Date.now()
          if (!sql) {
            const mem = memoryMaps.get(mapId)
            if (mem) {
              mem.name = nextName
              mem.imageWidth = rec.imageWidth
              mem.imageHeight = rec.imageHeight
              mem.state = nextState
              mem.updatedAt = now
            }
            rec.updatedAt = now
          } else {
            const stateJson = JSON.stringify(nextState)
            const rows = await sql`
              UPDATE tactical_maps
              SET
                name = ${nextName},
                image_width = ${rec.imageWidth},
                image_height = ${rec.imageHeight},
                state = ${stateJson}::jsonb,
                updated_at = NOW()
              WHERE id = ${mapId}
              RETURNING (EXTRACT(EPOCH FROM updated_at) * 1000)::bigint AS updated_at_ms
            `
            rec.updatedAt = Number(rows[0]?.updated_at_ms ?? now)
          }
        } else {
          rec.updatedAt = await saveStateOnly(sql, mapId, nextState, nextName)
        }

        rec.name = nextName
        rec.state = nextState
        res.status(200).json({
          map: recordToMapState(rec, false),
          summary: recordToSummary(rec),
        })
        return
      }

      res.status(400).json({ error: `Azione Master sconosciuta: ${action}` })
      return
    }

    // -------------------------------------------------------------------------
    // DELETE: remove map from library (Master only)
    // -------------------------------------------------------------------------
    if (req.method === 'DELETE') {
      const body = parseBody(req.body)
      const role = query.role === 'master' || body?.role === 'master' ? 'master' : 'player'
      if (role !== 'master') {
        res.status(403).json({ error: 'Solo il Master può eliminare mappe' })
        return
      }
      if (!isMasterAuthorized(req, env)) {
        res.status(401).json({ error: 'Codice Master richiesto o non valido', authRequired: true })
        return
      }
      const targetId = query.id || (typeof body?.mapId === 'string' ? body.mapId : '')
      if (!targetId) {
        res.status(400).json({ error: 'ID mappa mancante' })
        return
      }

      if (!sql) {
        memoryMaps.delete(targetId)
      } else {
        await sql`DELETE FROM tactical_maps WHERE id = ${targetId}`
      }
      res.status(200).json({ ok: true, id: targetId })
      return
    }

    res.status(405).json({ error: 'Method not allowed' })
  } catch (err) {
    console.error('Maps API error:', err)
    const isProd = env.NODE_ENV === 'production'
    res.status(500).json({
      error: 'Errore server mappe',
      ...(isProd ? {} : { detail: err instanceof Error ? err.message : String(err) }),
    })
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  return handleMapsRequest(req, res)
}
