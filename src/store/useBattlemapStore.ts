import { create } from 'zustand'
import type {
  AoETemplate,
  FacingDirectionDeg,
  GridConfig,
  MapFogState,
  MapToken,
  MapWallSegment,
  TacticalMapState,
  TacticalMapSummary,
} from '../types/map'
import {
  cellKey,
  computePartyVisibility,
  getTokenOccupiedCells,
  isEnemyVisibleToParty,
  validatePlayerTokenMove,
  type MoveValidationResult,
} from '../lib/battlemap-engine'

export interface CreateMapInput {
  name: string
  imageData?: string
  imageWidth?: number
  imageHeight?: number
  grid?: Partial<GridConfig>
  walls?: MapWallSegment[]
  tokens?: MapToken[]
  templates?: AoETemplate[]
  activeTurnTokenId?: string | null
  setActive?: boolean
}

export interface UpdateMasterMapPatch {
  name?: string
  imageData?: string
  imageWidth?: number
  imageHeight?: number
  grid?: GridConfig
  walls?: MapWallSegment[]
  tokens?: MapToken[]
  fog?: MapFogState
  templates?: AoETemplate[]
  activeTurnTokenId?: string | null
}

export interface UndoSnapshotEntry {
  mapId: string
  label: string
  walls?: MapWallSegment[]
  fog?: MapFogState
}

export interface BattlemapStoreState {
  /** Player-visible active map (`/map`). */
  activeMap: TacticalMapState | null
  /** Currently edited Master map (`/master-map`). */
  masterMap: TacticalMapState | null
  /** Master map library summaries. */
  library: TacticalMapSummary[]
  /** Cached base64 map images keyed by `${mapId}:${imageHash}`. */
  imageCache: Record<string, string>
  /** Estimated `serverNow - localNow` offset in ms to prevent ping clock-skew drops. */
  serverClockOffsetMs: number
  /** Optional GM passcode persisted in sessionStorage for this tab. */
  gmPasscode: string
  /** True when the server requires a GM passcode and the current one is missing/invalid. */
  gmAuthRequired: boolean
  /** Error message for GM passcode authentication. */
  gmAuthError: string | null
  /** Local Master undo stack for walls/doors and fog edits. */
  undoStack: UndoSnapshotEntry[]
  loading: boolean
  error: string | null
  lastFeedback: string | null

  clearFeedback: () => void
  checkGmAuth: () => Promise<boolean>
  setGmPasscode: (passcode: string) => Promise<boolean>
  pushUndoSnapshot: (
    mapId: string,
    label: string,
    snapshot: { walls?: MapWallSegment[]; fog?: MapFogState }
  ) => void
  undoLastMasterAction: () => Promise<boolean>
  ensureMapImage: (mapId: string, imageHash: string, role: 'player' | 'master') => Promise<void>
  pollActiveMap: (role?: 'player' | 'master', force?: boolean) => Promise<void>

  // Player actions (any allied token, blocked by walls/closed doors/occupied cells)
  playerMoveToken: (
    tokenId: string,
    col: number,
    row: number,
    facingDeg?: FacingDirectionDeg
  ) => Promise<MoveValidationResult>
  playerRotateToken: (tokenId: string, facingDeg: FacingDirectionDeg) => Promise<boolean>
  playerToggleDoor: (wallId: string) => Promise<boolean>
  sendPing: (
    mapId: string,
    col: number,
    row: number,
    senderName: string,
    role?: 'player' | 'master',
    color?: 'cyan' | 'magenta' | 'amber'
  ) => Promise<boolean>

  // Master actions
  fetchLibrary: () => Promise<void>
  loadMasterMap: (mapId: string) => Promise<void>
  createMap: (input: CreateMapInput) => Promise<TacticalMapState | null>
  setActiveMap: (mapId: string) => Promise<boolean>
  updateMasterMap: (mapId: string, patch: UpdateMasterMapPatch) => Promise<boolean>
  fogOverride: (
    mapId: string,
    mode: 'reset' | 'reveal' | 'hide' | 'revealAll' | 'hideAll',
    cells?: string[]
  ) => Promise<boolean>
  deleteMap: (mapId: string) => Promise<boolean>
}

const GM_PASSCODE_STORAGE_KEY = 'neon_gm_passcode'
const MAX_UNDO_STACK = 25

const inFlightImages = new Set<string>()
const inFlightPolls = new Set<'player' | 'master'>()
let masterMutationSeq = 0
let playerMutationSeq = 0
let masterPatchChain: Promise<void> = Promise.resolve()

function getEndpoint(): string {
  return '/api/maps'
}

function readStoredGmPasscode(): string {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage.getItem(GM_PASSCODE_STORAGE_KEY) ?? ''
    }
  } catch {
    // ignore storage errors
  }
  return ''
}

function writeStoredGmPasscode(passcode: string): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (passcode) window.sessionStorage.setItem(GM_PASSCODE_STORAGE_KEY, passcode)
      else window.sessionStorage.removeItem(GM_PASSCODE_STORAGE_KEY)
    }
  } catch {
    // ignore storage errors
  }
}

function computeClockOffset(serverNow: number | undefined, fallback: number): number {
  if (typeof serverNow === 'number' && Number.isFinite(serverNow)) {
    return serverNow - Date.now()
  }
  return fallback
}

function cloneWalls(walls: readonly MapWallSegment[]): MapWallSegment[] {
  return walls.map((w) => ({ ...w }))
}

function cloneFog(fog: MapFogState): MapFogState {
  return {
    exploredCells: [...fog.exploredCells],
    manualRevealedCells: [...fog.manualRevealedCells],
    manualHiddenCells: [...fog.manualHiddenCells],
  }
}

export function getCachedMapImage(
  imageCache: Record<string, string>,
  map: Pick<TacticalMapState, 'id' | 'imageHash' | 'imageData'> | null
): string {
  if (!map) return ''
  if (map.imageData) return map.imageData
  if (!map.imageHash || map.imageHash === 'blank') return ''
  return imageCache[`${map.id}:${map.imageHash}`] ?? ''
}

function computePlayerMoveOccupancy(map: TacticalMapState, movingTokenId: string) {
  const vis = computePartyVisibility(map.tokens, map.grid, map.walls, map.fog)
  const blockedCells = new Set<string>()
  const occupiedDestCells = new Set<string>()
  for (const other of map.tokens) {
    if (other.id === movingTokenId) continue
    if (other.type === 'enemy') {
      if (isEnemyVisibleToParty(other, vis.visibleSet)) {
        for (const c of getTokenOccupiedCells(other)) {
          blockedCells.add(cellKey(c.col, c.row))
        }
      }
    } else {
      for (const c of getTokenOccupiedCells(other)) {
        occupiedDestCells.add(cellKey(c.col, c.row))
      }
    }
  }
  return { blockedCells, occupiedDestCells }
}

export const useBattlemapStore = create<BattlemapStoreState>((set, get) => {
  const masterHeaders = (extra: Record<string, string> = {}): Record<string, string> => {
    const passcode = get().gmPasscode
    return passcode ? { ...extra, 'X-GM-Passcode': passcode } : { ...extra }
  }

  return {
    activeMap: null,
    masterMap: null,
    library: [],
    imageCache: {},
    serverClockOffsetMs: 0,
    gmPasscode: readStoredGmPasscode(),
    gmAuthRequired: false,
    gmAuthError: null,
    undoStack: [],
    loading: false,
    error: null,
    lastFeedback: null,

    clearFeedback: () => set({ lastFeedback: null, error: null }),

    checkGmAuth: async () => {
      try {
        const res = await fetch(`${getEndpoint()}?authStatus=1`, {
          headers: masterHeaders({ Accept: 'application/json' }),
        })
        if (!res.ok) {
          set({ error: `HTTP ${res.status}` })
          return
        } true
        const data = (await res.json()) as { required?: boolean; authenticated?: boolean }
        const needsAuth = Boolean(data.required && !data.authenticated)
        set({
          gmAuthRequired: needsAuth,
          gmAuthError: needsAuth && get().gmPasscode ? 'invalid' : null,
        })
        return !needsAuth
      } catch {
        return true
      }
    },

    setGmPasscode: async (passcode) => {
      const clean = passcode.trim()
      writeStoredGmPasscode(clean)
      set({ gmPasscode: clean, gmAuthError: null })
      const ok = await get().checkGmAuth()
      if (!ok) {
        set({ gmAuthError: 'invalid' })
      }
      return ok
    },

    pushUndoSnapshot: (mapId, label, snapshot) => {
      set((s) => {
        const entry: UndoSnapshotEntry = {
          mapId,
          label,
          ...(snapshot.walls ? { walls: cloneWalls(snapshot.walls) } : {}),
          ...(snapshot.fog ? { fog: cloneFog(snapshot.fog) } : {}),
        }
        const sameMapStack = s.undoStack.filter((item) => item.mapId === mapId)
        return {
          undoStack: [...sameMapStack, entry].slice(-MAX_UNDO_STACK),
        }
      })
    },

    undoLastMasterAction: async () => {
      const map = get().masterMap
      if (!map) return false
      const stack = get().undoStack
      const idx = stack.length - 1
      if (idx < 0) return false
      const entry = stack[idx]
      if (entry.mapId !== map.id) {
        set({ undoStack: stack.filter((item) => item.mapId === map.id) })
        return false
      }
      set({ undoStack: stack.slice(0, idx) })
      const patch: UpdateMasterMapPatch = {}
      if (entry.walls) patch.walls = entry.walls
      if (entry.fog) patch.fog = entry.fog
      if (!patch.walls && !patch.fog) return false
      return get().updateMasterMap(map.id, patch)
    },

    ensureMapImage: async (mapId, imageHash, role) => {
      if (!mapId || !imageHash || imageHash === 'blank') return
      const cacheKey = `${mapId}:${imageHash}`
      if (get().imageCache[cacheKey] || inFlightImages.has(cacheKey)) return

      inFlightImages.add(cacheKey)
      try {
        const res = await fetch(
          `${getEndpoint()}?id=${encodeURIComponent(mapId)}&role=${role}&includeImage=1`,
          {
            headers:
              role === 'master'
                ? masterHeaders({ Accept: 'application/json' })
                : { Accept: 'application/json' },
          }
        )
        if (role === 'master' && res.status === 401) {
          set({ gmAuthRequired: true })
          return
        }
        if (!res.ok) {
          set({ error: `HTTP ${res.status}` })
          return
        }
        const data = (await res.json()) as { map?: TacticalMapState }
        const img = data.map?.imageData
        if (typeof img === 'string' && img.length > 0) {
          set((s) => ({
            imageCache: { ...s.imageCache, [cacheKey]: img },
          }))
        }
      } catch {
        // Ignore transient image fetch error; next poll will retry
      } finally {
        inFlightImages.delete(cacheKey)
      }
    },

    pollActiveMap: async (role = 'player', force = false) => {
      if (!force && inFlightPolls.has(role)) return
      inFlightPolls.add(role)
      const startSeq = role === 'master' ? masterMutationSeq : playerMutationSeq
      const current = role === 'master' ? get().masterMap : get().activeMap
      const sinceParam =
        !force && current && current.isActive
          ? `&since=${current.updatedAt}&mapId=${encodeURIComponent(current.id)}`
          : ''

      try {
        const res = await fetch(`${getEndpoint()}?active=1&role=${role}${sinceParam}`, {
          headers:
            role === 'master'
              ? masterHeaders({ Accept: 'application/json' })
              : { Accept: 'application/json' },
        })
        if (role === 'master' && res.status === 401) {
          set({ gmAuthRequired: true })
          return
        }
        if (!res.ok) {
          set({ error: `HTTP ${res.status}` })
          return
        }
        const data = (await res.json()) as {
          unchanged?: boolean
          serverNow?: number
          map?: TacticalMapState | null
        }

        const currentSeq = role === 'master' ? masterMutationSeq : playerMutationSeq
        if (currentSeq !== startSeq) return

        const nextOffset = computeClockOffset(
          data.map?.serverNow ?? data.serverNow,
          get().serverClockOffsetMs
        )

        if (data.unchanged) {
          set((s) => ({
            serverClockOffsetMs: data.serverNow !== undefined ? nextOffset : s.serverClockOffsetMs,
            error: null,
          }))
          return
        }

        if (!data.map) {
          if (role === 'player') {
            set({ activeMap: null, serverClockOffsetMs: nextOffset, error: null })
          }
          return
        }

        const incoming = data.map
        if (role === 'player') {
          set({ activeMap: incoming, serverClockOffsetMs: nextOffset, error: null })
        } else {
          set((s) => ({
            masterMap: !s.masterMap || s.masterMap.id === incoming.id ? incoming : s.masterMap,
            activeMap: incoming,
            serverClockOffsetMs: nextOffset,
            error: null,
          }))
        }

        if (incoming.imageHash && incoming.imageHash !== 'blank') {
          void get().ensureMapImage(incoming.id, incoming.imageHash, role)
        }
      } catch (err) {
        set({ error: err instanceof Error ? err.message : String(err) })
      } finally {
        inFlightPolls.delete(role)
      }
    },

    playerMoveToken: async (tokenId, col, row, facingDeg) => {
      const prevMap = get().activeMap
      if (!prevMap) {
        return { ok: false, reason: 'out_of_bounds' }
      }

      const tok = prevMap.tokens.find((t) => t.id === tokenId)
      if (!tok) {
        return { ok: false, reason: 'out_of_bounds' }
      }

      const { blockedCells, occupiedDestCells } = computePlayerMoveOccupancy(prevMap, tokenId)
      const validation = validatePlayerTokenMove(
        tok,
        col,
        row,
        prevMap.grid,
        prevMap.walls,
        blockedCells,
        occupiedDestCells
      )
      if (!validation.ok) {
        set({
          lastFeedback:
            validation.reason === 'forbidden_token_type'
              ? 'forbidden_token_type'
              : validation.reason === 'occupied_cell'
                ? 'occupied_cell'
                : 'blocked_by_wall',
        })
        return validation
      }

      const seq = ++playerMutationSeq
      const nextFacing = facingDeg ?? tok.facingDeg
      const nextTokens = prevMap.tokens.map((t) =>
        t.id === tokenId ? { ...t, col, row, facingDeg: nextFacing } : t
      )
      const vis = computePartyVisibility(nextTokens, prevMap.grid, prevMap.walls, prevMap.fog)

      // Optimistic update (preserve server updatedAt so polling `since` stays synchronized)
      set({
        lastFeedback: null,
        activeMap: {
          ...prevMap,
          tokens: nextTokens,
          fog: {
            ...prevMap.fog,
            exploredCells: vis.exploredCells,
          },
        },
      })

      try {
        const res = await fetch(getEndpoint(), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            role: 'player',
            action: 'moveToken',
            mapId: prevMap.id,
            tokenId,
            col,
            row,
            ...(facingDeg !== undefined ? { facingDeg } : {}),
          }),
        })
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { reason?: string }
          if (seq === playerMutationSeq) {
            set({
              activeMap: prevMap,
              lastFeedback:
                errBody.reason === 'occupied_cell'
                  ? 'occupied_cell'
                  : errBody.reason === 'forbidden_token_type'
                    ? 'forbidden_token_type'
                    : 'blocked_by_wall',
            })
          }
          return {
            ok: false,
            reason:
              errBody.reason === 'occupied_cell'
                ? 'occupied_cell'
                : errBody.reason === 'forbidden_token_type'
                  ? 'forbidden_token_type'
                  : 'blocked_by_wall',
          }
        }
        const data = (await res.json()) as { map?: TacticalMapState }
        if (data.map && seq === playerMutationSeq) {
          set((s) => ({
            activeMap: data.map!,
            serverClockOffsetMs: computeClockOffset(data.map!.serverNow, s.serverClockOffsetMs),
            error: null,
          }))
        }
        return validation
      } catch {
        if (seq === playerMutationSeq) {
          set({ activeMap: prevMap })
        }
        return { ok: false, reason: 'blocked_by_wall' }
      }
    },

    playerRotateToken: async (tokenId, facingDeg) => {
      const prevMap = get().activeMap
      if (!prevMap) return false

      const tok = prevMap.tokens.find((t) => t.id === tokenId)
      if (!tok || (tok.type !== 'pc' && tok.type !== 'companion')) {
        set({ lastFeedback: 'forbidden_token_type' })
        return false
      }

      const seq = ++playerMutationSeq
      const nextTokens = prevMap.tokens.map((t) =>
        t.id === tokenId ? { ...t, facingDeg } : t
      )
      const vis = computePartyVisibility(nextTokens, prevMap.grid, prevMap.walls, prevMap.fog)

      set({
        lastFeedback: null,
        activeMap: {
          ...prevMap,
          tokens: nextTokens,
          fog: { ...prevMap.fog, exploredCells: vis.exploredCells },
        },
      })

      try {
        const res = await fetch(getEndpoint(), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            role: 'player',
            action: 'rotateToken',
            mapId: prevMap.id,
            tokenId,
            facingDeg,
          }),
        })
        if (!res.ok) {
          if (seq === playerMutationSeq) set({ activeMap: prevMap })
          return false
        }
        const data = (await res.json()) as { map?: TacticalMapState }
        if (data.map && seq === playerMutationSeq) {
          set((s) => ({
            activeMap: data.map!,
            serverClockOffsetMs: computeClockOffset(data.map!.serverNow, s.serverClockOffsetMs),
          }))
        }
        return true
      } catch {
        if (seq === playerMutationSeq) set({ activeMap: prevMap })
        return false
      }
    },

    playerToggleDoor: async (wallId) => {
      const prevMap = get().activeMap
      if (!prevMap || !prevMap.grid.allowPlayerDoors) return false
      const target = prevMap.walls.find((w) => w.id === wallId && w.kind === 'door')
      if (!target) return false

      const seq = ++playerMutationSeq
      const nextWalls = prevMap.walls.map((w) =>
        w.id === wallId ? { ...w, open: !w.open } : w
      )
      const vis = computePartyVisibility(prevMap.tokens, prevMap.grid, nextWalls, prevMap.fog)

      set({
        lastFeedback: null,
        activeMap: {
          ...prevMap,
          walls: nextWalls,
          fog: { ...prevMap.fog, exploredCells: vis.exploredCells },
        },
      })

      try {
        const res = await fetch(getEndpoint(), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            role: 'player',
            action: 'toggleDoor',
            mapId: prevMap.id,
            wallId,
          }),
        })
        if (!res.ok) {
          if (seq === playerMutationSeq) set({ activeMap: prevMap })
          return false
        }
        const data = (await res.json()) as { map?: TacticalMapState }
        if (data.map && seq === playerMutationSeq) {
          set((s) => ({
            activeMap: data.map!,
            serverClockOffsetMs: computeClockOffset(data.map!.serverNow, s.serverClockOffsetMs),
          }))
        }
        return true
      } catch {
        if (seq === playerMutationSeq) set({ activeMap: prevMap })
        return false
      }
    },

    sendPing: async (mapId, col, row, senderName, role = 'player', color = 'cyan') => {
      const seq = role === 'master' ? ++masterMutationSeq : ++playerMutationSeq
      const target = role === 'master' ? get().masterMap : get().activeMap
      if (target && target.id === mapId) {
        const optimisticPing = {
          id: `local_${Date.now()}`,
          col,
          row,
          senderName,
          color,
          createdAt: Date.now() + get().serverClockOffsetMs,
        }
        if (role === 'master') {
          set({ masterMap: { ...target, pings: [...target.pings, optimisticPing] } })
        } else {
          set({ activeMap: { ...target, pings: [...target.pings, optimisticPing] } })
        }
      }

      try {
        const res = await fetch(getEndpoint(), {
          method: 'PATCH',
          headers:
            role === 'master'
              ? masterHeaders({ 'Content-Type': 'application/json' })
              : { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            role,
            action: 'sendPing',
            mapId,
            col,
            row,
            senderName,
            color,
          }),
        })
        if (role === 'master' && res.status === 401) {
          set({ gmAuthRequired: true })
          return false
        }
        if (!res.ok) {
          set({ error: `HTTP ${res.status}` })
          return
        } false
        const data = (await res.json()) as { map?: TacticalMapState }
        const currentSeq = role === 'master' ? masterMutationSeq : playerMutationSeq
        if (data.map && currentSeq === seq) {
          if (role === 'master') {
            set((s) => ({
              masterMap: data.map!,
              serverClockOffsetMs: computeClockOffset(data.map!.serverNow, s.serverClockOffsetMs),
            }))
          } else {
            set((s) => ({
              activeMap: data.map!,
              serverClockOffsetMs: computeClockOffset(data.map!.serverNow, s.serverClockOffsetMs),
            }))
          }
        }
        return true
      } catch {
        return false
      }
    },

    fetchLibrary: async () => {
      set({ loading: true })
      try {
        const res = await fetch(`${getEndpoint()}?list=1&role=master`, {
          headers: masterHeaders({ Accept: 'application/json' }),
        })
        if (res.status === 401) {
          set({ loading: false, gmAuthRequired: true })
          return
        }
        if (!res.ok) {
          set({ loading: false })
          return
        }
        const data = (await res.json()) as { maps?: TacticalMapSummary[] }
        const maps = data.maps ?? []
        set({ library: maps, loading: false, gmAuthRequired: false, error: null })

        if (!get().masterMap && maps.length > 0) {
          const preferred = maps.find((m) => m.isActive) ?? maps[0]
          await get().loadMasterMap(preferred.id)
        }
      } catch (err) {
        set({ loading: false, error: err instanceof Error ? err.message : String(err) })
      }
    },

    loadMasterMap: async (mapId) => {
      set({ loading: true })
      try {
        const res = await fetch(
          `${getEndpoint()}?id=${encodeURIComponent(mapId)}&role=master`,
          { headers: masterHeaders({ Accept: 'application/json' }) }
        )
        if (res.status === 401) {
          set({ loading: false, gmAuthRequired: true })
          return
        }
        if (!res.ok) {
          set({ loading: false })
          return
        }
        const data = (await res.json()) as { map?: TacticalMapState }
        if (data.map) {
          set((s) => ({
            masterMap: data.map!,
            serverClockOffsetMs: computeClockOffset(data.map!.serverNow, s.serverClockOffsetMs),
            undoStack: s.undoStack.filter((item) => item.mapId === data.map!.id),
            loading: false,
            error: null,
          }))
          if (data.map.imageHash && data.map.imageHash !== 'blank') {
            void get().ensureMapImage(data.map.id, data.map.imageHash, 'master')
          }
        } else {
          set({ loading: false })
        }
      } catch (err) {
        set({ loading: false, error: err instanceof Error ? err.message : String(err) })
      }
    },

    createMap: async (input) => {
      set({ loading: true })
      try {
        const res = await fetch(getEndpoint(), {
          method: 'POST',
          headers: masterHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            role: 'master',
            ...input,
          }),
        })
        if (res.status === 401) {
          set({ loading: false, gmAuthRequired: true })
          return null
        }
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string }
          set({ loading: false, error: errBody.error ?? `HTTP ${res.status}: Errore creazione mappa` })
          return null
        }
        const data = (await res.json()) as {
          map: TacticalMapState
          summary: TacticalMapSummary
        }
        const created = data.map
        set((s) => {
          const nextCache =
            input.imageData && created.imageHash && created.imageHash !== 'blank'
              ? { ...s.imageCache, [`${created.id}:${created.imageHash}`]: input.imageData }
              : s.imageCache
          const prevLib = created.isActive
            ? s.library.map((m) => ({ ...m, isActive: false }))
            : s.library
          return {
            masterMap: created,
            library: [data.summary, ...prevLib],
            imageCache: nextCache,
            undoStack: [],
            serverClockOffsetMs: computeClockOffset(created.serverNow, s.serverClockOffsetMs),
            loading: false,
            error: null,
          }
        })
        return created
      } catch (err) {
        set({ loading: false, error: err instanceof Error ? err.message : String(err) })
        return null
      }
    },

    setActiveMap: async (mapId) => {
      try {
        const res = await fetch(getEndpoint(), {
          method: 'PATCH',
          headers: masterHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            role: 'master',
            action: 'setActive',
            mapId,
          }),
        })
        if (res.status === 401) {
          set({ gmAuthRequired: true })
          return false
        }
        if (!res.ok) {
          set({ error: `HTTP ${res.status}` })
          return
        } false
        const data = (await res.json()) as { map?: TacticalMapState }
        set((s) => ({
          library: s.library.map((m) => ({ ...m, isActive: m.id === mapId })),
          masterMap:
            data.map && (!s.masterMap || s.masterMap.id === mapId)
              ? data.map
              : s.masterMap
                ? { ...s.masterMap, isActive: s.masterMap.id === mapId }
                : null,
          serverClockOffsetMs: computeClockOffset(data.map?.serverNow, s.serverClockOffsetMs),
        }))
        if (data.map && data.map.imageHash !== 'blank') {
          void get().ensureMapImage(data.map.id, data.map.imageHash, 'master')
        }
        return true
      } catch {
        return false
      }
    },

    updateMasterMap: async (mapId, patch) => {
      const seq = ++masterMutationSeq
      const prev = get().masterMap
      if (prev && prev.id === mapId) {
        const nextGrid = patch.grid ?? prev.grid
        const nextWalls = patch.walls ?? prev.walls
        const nextTokens = patch.tokens ?? prev.tokens
        const nextFogBase = patch.fog ?? prev.fog
        const nextTemplates = patch.templates ?? prev.templates ?? []
        const nextActiveTurnTokenId =
          patch.activeTurnTokenId !== undefined
            ? patch.activeTurnTokenId
            : (prev.activeTurnTokenId ?? null)
        const vis = computePartyVisibility(nextTokens, nextGrid, nextWalls, nextFogBase)
        set({
          masterMap: {
            ...prev,
            name: patch.name ?? prev.name,
            imageWidth: patch.imageWidth ?? prev.imageWidth,
            imageHeight: patch.imageHeight ?? prev.imageHeight,
            grid: nextGrid,
            walls: nextWalls,
            tokens: nextTokens,
            templates: nextTemplates,
            activeTurnTokenId: nextActiveTurnTokenId,
            fog: {
              exploredCells: vis.exploredCells,
              manualRevealedCells: nextFogBase.manualRevealedCells,
              manualHiddenCells: nextFogBase.manualHiddenCells,
            },
          },
        })
      }

      const runPatch = async (): Promise<boolean> => {
        try {
          const res = await fetch(getEndpoint(), {
            method: 'PATCH',
            headers: masterHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              role: 'master',
              action: 'updateMap',
              mapId,
              ...patch,
            }),
          })
          if (res.status === 401) {
            if (prev && seq === masterMutationSeq) set({ masterMap: prev })
            set({ gmAuthRequired: true })
            return false
          }
          if (!res.ok) {
            if (prev && seq === masterMutationSeq) set({ masterMap: prev })
            return false
          }
          const data = (await res.json()) as {
            map?: TacticalMapState
            summary?: TacticalMapSummary
          }
          if (data.map) {
            const saved = data.map
            set((s) => {
              const nextCache =
                patch.imageData && saved.imageHash && saved.imageHash !== 'blank'
                  ? { ...s.imageCache, [`${saved.id}:${saved.imageHash}`]: patch.imageData }
                  : s.imageCache
              const nextLib = data.summary
                ? s.library.map((m) => (m.id === saved.id ? data.summary! : m))
                : s.library
              return {
                masterMap:
                  seq === masterMutationSeq && s.masterMap?.id === saved.id
                    ? saved
                    : s.masterMap,
                library: nextLib,
                imageCache: nextCache,
                serverClockOffsetMs: computeClockOffset(saved.serverNow, s.serverClockOffsetMs),
                error: null,
              }
            })
          }
          return true
        } catch {
          if (prev && seq === masterMutationSeq) set({ masterMap: prev })
          return false
        }
      }

      const chained = masterPatchChain.then(runPatch, runPatch)
      masterPatchChain = chained.then(
        () => undefined,
        () => undefined
      )
      return chained
    },

    fogOverride: async (mapId, mode, cells) => {
      const seq = ++masterMutationSeq
      const prev = get().masterMap
      if (prev && prev.id === mapId) {
        const { grid, walls, tokens } = prev
        let nextFog: MapFogState = { ...prev.fog }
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
          const targetCells = cells ?? []
          const targetSet = new Set(targetCells)
          nextFog = {
            exploredCells: Array.from(new Set([...prev.fog.exploredCells, ...targetCells])),
            manualRevealedCells: Array.from(
              new Set([...prev.fog.manualRevealedCells, ...targetCells])
            ),
            manualHiddenCells: prev.fog.manualHiddenCells.filter((k) => !targetSet.has(k)),
          }
        } else if (mode === 'hide') {
          const targetCells = cells ?? []
          const targetSet = new Set(targetCells)
          nextFog = {
            exploredCells: prev.fog.exploredCells.filter((k) => !targetSet.has(k)),
            manualRevealedCells: prev.fog.manualRevealedCells.filter((k) => !targetSet.has(k)),
            manualHiddenCells: Array.from(new Set([...prev.fog.manualHiddenCells, ...targetCells])),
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
        }

        const vis = computePartyVisibility(tokens, grid, walls, nextFog)
        set({
          masterMap: {
            ...prev,
            fog: {
              ...nextFog,
              exploredCells: vis.exploredCells,
            },
          },
        })
      }

      const runFog = async (): Promise<boolean> => {
        try {
          const res = await fetch(getEndpoint(), {
            method: 'PATCH',
            headers: masterHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              role: 'master',
              action: 'fogOverride',
              mapId,
              mode,
              ...(cells ? { cells } : {}),
            }),
          })
          if (res.status === 401) {
            if (prev && seq === masterMutationSeq) set({ masterMap: prev })
            set({ gmAuthRequired: true })
            return false
          }
          if (!res.ok) {
            if (prev && seq === masterMutationSeq) set({ masterMap: prev })
            return false
          }
          const data = (await res.json()) as { map?: TacticalMapState }
          if (data.map) {
            set((s) => ({
              masterMap:
                seq === masterMutationSeq && s.masterMap?.id === mapId ? data.map! : s.masterMap,
              serverClockOffsetMs: computeClockOffset(data.map!.serverNow, s.serverClockOffsetMs),
            }))
          }
          return true
        } catch {
          if (prev && seq === masterMutationSeq) set({ masterMap: prev })
          return false
        }
      }

      const chained = masterPatchChain.then(runFog, runFog)
      masterPatchChain = chained.then(
        () => undefined,
        () => undefined
      )
      return chained
    },

    deleteMap: async (mapId) => {
      try {
        const res = await fetch(`${getEndpoint()}?id=${encodeURIComponent(mapId)}&role=master`, {
          method: 'DELETE',
          headers: masterHeaders(),
        })
        if (res.status === 401) {
          set({ gmAuthRequired: true })
          return false
        }
        if (!res.ok) {
          set({ error: `HTTP ${res.status}` })
          return
        } false
        set((s) => {
          const remaining = s.library.filter((m) => m.id !== mapId)
          const nextMaster = s.masterMap?.id === mapId ? null : s.masterMap
          return {
            library: remaining,
            masterMap: nextMaster,
            undoStack: s.undoStack.filter((item) => item.mapId !== mapId),
          }
        })
        const nextFirst = get().library[0]
        if (!get().masterMap && nextFirst) {
          await get().loadMasterMap(nextFirst.id)
        }
        return true
      } catch {
        return false
      }
    },
  }
})
