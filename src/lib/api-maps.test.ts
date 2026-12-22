import { describe, it, expect, beforeEach } from 'vitest'
import { handleMapsRequest, resetMemoryMaps } from '../../api/maps'
import type { ApiRequest, ApiResponse, SqlTagFn } from '../../api/sessions'
import type { TacticalMapState } from '../types/map'

interface CapturedResponse {
  status: number
  body: Record<string, unknown>
}

async function callMapsApi(
  req: ApiRequest,
  options?: { env?: Record<string, string | undefined>; sql?: SqlTagFn }
): Promise<CapturedResponse> {
  let status = 200
  let body: Record<string, unknown> = {}
  const res: ApiResponse = {
    setHeader: () => {},
    status: (code) => {
      status = code
      return {
        json: (payload) => {
          body = payload as Record<string, unknown>
        },
        end: () => {},
      }
    },
  }
  await handleMapsRequest(req, res, options ?? { env: {} })
  return { status, body }
}

describe('api/maps — DB efficiency, sync safety, GM auth, redaction & doors', () => {
  beforeEach(() => {
    resetMemoryMaps()
  })

  it('does not SELECT or overwrite image_data during routine updateMap calls', async () => {
    const queries: string[] = []
    const nowMs = Date.now()
    const fakeRow = {
      id: 'map_sql_1',
      name: 'Cripta SQL',
      is_active: true,
      image_hash: 'abc123',
      image_data: '',
      image_width: 1200,
      image_height: 800,
      state: {
        grid: { cols: 10, rows: 8, offsetX: 0, offsetY: 0, cellSizePx: 64, gridOpacity: 0.3, visionRangeCells: 8, coneAngleDeg: 90 },
        walls: [],
        tokens: [],
        fog: { exploredCells: [], manualRevealedCells: [], manualHiddenCells: [] },
        pings: [],
        templates: [],
        activeTurnTokenId: null,
      },
      created_at_ms: nowMs,
      updated_at_ms: nowMs,
    }

    const mockSql: SqlTagFn = async (strings) => {
      const sqlText = strings.join('?')
      queries.push(sqlText)
      if (sqlText.includes('CREATE TABLE')) return []
      if (sqlText.includes('SELECT')) return [fakeRow]
      if (sqlText.includes('UPDATE')) return [{ updated_at_ms: nowMs + 100 }]
      return []
    }

    const res = await callMapsApi(
      {
        method: 'PATCH',
        url: '/api/maps',
        body: JSON.stringify({
          role: 'master',
          action: 'updateMap',
          mapId: 'map_sql_1',
          name: 'Cripta Rinominata',
        }),
      },
      { env: {}, sql: mockSql }
    )

    expect(res.status).toBe(200)
    const selectQuery = queries.find((q) => q.includes('SELECT')) ?? ''
    expect(selectQuery).toContain("CASE WHEN image_data LIKE '/maps/%' THEN image_data ELSE '' END")
    const updateQuery = queries.find((q) => q.includes('UPDATE tactical_maps')) ?? ''
    expect(updateQuery).not.toContain('image_data =')
  })

  it('includes serverNow and invalidates since cache when active mapId changes', async () => {
    const m1 = await callMapsApi({
      method: 'POST',
      url: '/api/maps',
      body: JSON.stringify({ role: 'master', name: 'Mappa 1', setActive: true }),
    })
    const map1 = m1.body.map as TacticalMapState
    expect(typeof map1.serverNow).toBe('number')

    // Same map & same timestamp -> unchanged: true with serverNow
    const same = await callMapsApi({
      method: 'GET',
      url: `/api/maps?active=1&role=player&since=${map1.updatedAt + 5000}&mapId=${map1.id}`,
    })
    expect(same.body.unchanged).toBe(true)
    expect(typeof same.body.serverNow).toBe('number')

    // Different mapId with future since -> must NOT return unchanged!
    const different = await callMapsApi({
      method: 'GET',
      url: `/api/maps?active=1&role=player&since=${map1.updatedAt + 5000}&mapId=map_other`,
    })
    expect(different.body.unchanged).toBeUndefined()
    expect((different.body.map as TacticalMapState).id).toBe(map1.id)
  })

  it('enforces optional GM_PASSCODE on Master operations while leaving open when unset', async () => {
    const env = { GM_PASSCODE: 'secret-gm-42' }

    const statusNoAuth = await callMapsApi({ method: 'GET', url: '/api/maps?authStatus=1' }, { env })
    expect(statusNoAuth.body).toEqual({ required: true, authenticated: false })

    const deniedList = await callMapsApi({ method: 'GET', url: '/api/maps?list=1&role=master' }, { env })
    expect(deniedList.status).toBe(401)
    expect(deniedList.body.authRequired).toBe(true)

    const deniedCreate = await callMapsApi(
      {
        method: 'POST',
        url: '/api/maps',
        headers: { 'x-gm-passcode': 'wrong' },
        body: JSON.stringify({ role: 'master', name: 'Blocked' }),
      },
      { env }
    )
    expect(deniedCreate.status).toBe(401)

    const okStatus = await callMapsApi(
      { method: 'GET', url: '/api/maps?authStatus=1', headers: { 'x-gm-passcode': 'secret-gm-42' } },
      { env }
    )
    expect(okStatus.body).toEqual({ required: true, authenticated: true })

    const okCreate = await callMapsApi(
      {
        method: 'POST',
        url: '/api/maps',
        headers: { 'X-GM-Passcode': 'secret-gm-42' },
        body: JSON.stringify({ role: 'master', name: 'Protected Map', setActive: true }),
      },
      { env }
    )
    expect(okCreate.status).toBe(201)
  })

  it('redacts hidden activeTurnTokenId, preserves visible enemy conditions, and gates player toggleDoor by allowPlayerDoors', async () => {
    const created = await callMapsApi({
      method: 'POST',
      url: '/api/maps',
      body: JSON.stringify({
        role: 'master',
        name: 'Sala Porte',
        setActive: true,
        grid: { cols: 10, rows: 8, visionRangeCells: 6, coneAngleDeg: 90, allowPlayerDoors: false },
        walls: [{ id: 'd1', x1: 3, y1: 2, x2: 3, y2: 3, kind: 'door', open: false }],
        tokens: [
          { id: 'pc1', type: 'pc', name: 'Knam', label: 'KN', color: 'cyan', col: 1, row: 2, size: 1, facingDeg: 0, speedFeet: 30 },
          { id: 'en_vis', type: 'enemy', name: 'Orco', label: 'OR', color: 'crimson', col: 2, row: 2, size: 1, facingDeg: 180, currentHp: 8, maxHp: 20, conditions: ['prone', 'shaken'], initiative: 12 },
          { id: 'en_hid', type: 'enemy', name: 'Ladro', label: 'LA', color: 'violet', col: 8, row: 6, size: 1, facingDeg: 180, currentHp: 20, maxHp: 20, isHidden: true },
        ],
        activeTurnTokenId: 'en_hid',
      }),
    })
    const map = created.body.map as TacticalMapState

    // Player view redacts hidden enemy & activeTurnTokenId, keeps visible enemy conditions
    const playerGet = await callMapsApi({ method: 'GET', url: '/api/maps?active=1&role=player' })
    const pMap = playerGet.body.map as TacticalMapState
    expect(pMap.activeTurnTokenId).toBeNull()
    const visibleOrc = pMap.tokens.find((t) => t.id === 'en_vis')
    expect(visibleOrc?.conditions).toEqual(['prone', 'shaken'])
    expect(visibleOrc?.currentHp).toBeUndefined()
    expect(visibleOrc?.healthStatus).toBe('wounded')

    // Player cannot toggle door while allowPlayerDoors is false
    const deniedDoor = await callMapsApi({
      method: 'PATCH',
      url: '/api/maps',
      body: JSON.stringify({ role: 'player', action: 'toggleDoor', mapId: map.id, wallId: 'd1' }),
    })
    expect(deniedDoor.status).toBe(403)

    // Enable allowPlayerDoors -> player can toggle explored door d1!
    await callMapsApi({
      method: 'PATCH',
      url: '/api/maps',
      body: JSON.stringify({
        role: 'master',
        action: 'updateMap',
        mapId: map.id,
        grid: { ...map.grid, allowPlayerDoors: true },
      }),
    })
    const toggledDoor = await callMapsApi({
      method: 'PATCH',
      url: '/api/maps',
      body: JSON.stringify({ role: 'player', action: 'toggleDoor', mapId: map.id, wallId: 'd1' }),
    })
    expect(toggledDoor.status).toBe(200)
    const afterMap = toggledDoor.body.map as TacticalMapState
    expect(afterMap.walls.find((w) => w.id === 'd1')?.open).toBe(true)

    // Player cannot end move on occupied enemy cell
    const occupiedMove = await callMapsApi({
      method: 'PATCH',
      url: '/api/maps',
      body: JSON.stringify({ role: 'player', action: 'moveToken', mapId: map.id, tokenId: 'pc1', col: 2, row: 2 }),
    })
    expect(occupiedMove.status).toBe(400)
    expect(occupiedMove.body.reason).toBe('occupied_cell')
  })
})
