import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { nanoid } from 'nanoid'
import { useCharacterStore } from '../store/useCharacterStore'
import { useBattlemapStore, getCachedMapImage } from '../store/useBattlemapStore'
import { useSyncRoster } from '../lib/useSyncRoster'
import { getCharacterLore } from '../lib/character-lore'
import { prepareMapImageFile } from '../lib/map-image-utils'
import {
  BattlemapViewport,
  type FogBrushSize,
  type MasterMapTool,
} from '../components/map/BattlemapViewport'
import { MasterPasscodeGate } from '../components/map/master/MasterPasscodeGate'
import { MasterMapLibrarySidebar } from '../components/map/master/MasterMapLibrarySidebar'
import { MasterTacticalToolbar } from '../components/map/master/MasterTacticalToolbar'
import { MasterEnemySpawnerPanel } from '../components/map/master/MasterEnemySpawnerPanel'
import {
  MasterTokenInspectorPanel,
  type MasterGridDraft,
} from '../components/map/master/MasterTokenInspectorPanel'
import { LanguageFlagSwitcher } from '../components/layout/LanguageFlagButton'
import { useTranslation } from '../i18n'
import {
  buildCreateMapInputFromPreset,
  findPresetByMapName,
  getMapsByBook,
  type HellsVengeanceBookId,
  type HellsVengeanceMapPreset,
} from '../data/hells-vengeance-maps'
import type { ConditionType } from '../types/combat'
import type {
  AoEShape,
  AoETemplate,
  FacingDirectionDeg,
  GridConfig,
  MapToken,
  MapWallSegment,
  TokenAccentColor,
  TokenSizeCells,
} from '../types/map'

const MASTER_POLL_MS = 2200

function nextAvailableDuplicateName(baseName: string, existingNames: ReadonlySet<string>): string {
  const match = baseName.trim().match(/^(.*?)(?:\s+(\d+))?$/)
  const prefix = (match?.[1] || baseName).trim()
  let num = match?.[2] ? Number(match[2]) + 1 : 2
  while (existingNames.has(`${prefix} ${num}`)) {
    num++
  }
  return `${prefix} ${num}`
}

export function MasterMapPage() {
  useSyncRoster()
  const { t } = useTranslation()
  const characters = useCharacterStore((s) => s.characters)

  const {
    masterMap,
    library,
    imageCache,
    serverClockOffsetMs,
    gmAuthRequired,
    gmAuthError,
    undoStack,
    error,
    checkGmAuth,
    setGmPasscode,
    pushUndoSnapshot,
    undoLastMasterAction,
    fetchLibrary,
    loadMasterMap,
    pollActiveMap,
    createMap,
    setActiveMap,
    updateMasterMap,
    fogOverride,
    deleteMap,
    sendPing,
  } = useBattlemapStore()

  const [passcodeInput, setPasscodeInput] = useState('')
  const [highlightedWallId, setHighlightedWallId] = useState<string | null>(null)
  const [aoeShape, setAoeShape] = useState<AoEShape>('burst')
  const [aoeRadiusFeet, setAoeRadiusFeet] = useState<number>(20)
  const [aoeColor, setAoeColor] = useState<TokenAccentColor>('amber')
  const viewportCenterRef = useRef<{ col: number; row: number } | null>(null)

  const [newMapName, setNewMapName] = useState('')
  const [renamingMap, setRenamingMap] = useState(false)
  const [renameDraft, setRenameDraft] = useState('')
  const [masterTool, setMasterTool] = useState<MasterMapTool>('select')
  const [snapWallsToGrid, setSnapWallsToGrid] = useState(true)
  const [fogBrushSize, setFogBrushSize] = useState<FogBrushSize>(1)
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null)
  const [selectedHvBook, setSelectedHvBook] = useState<HellsVengeanceBookId>(1)
  const [includeHvEnemies, setIncludeHvEnemies] = useState(true)
  const [importingHvBook, setImportingHvBook] = useState(false)

  // Buffered grid inputs so partial typing (e.g. clearing "24" to type "26") never destroys tokens/fog
  const [gridDraft, setGridDraft] = useState<MasterGridDraft | null>(null)
  const gridDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingGridMapIdRef = useRef<string | null>(null)

  // Enemy spawner form
  const [enemyName, setEnemyName] = useState('')
  const [enemySize, setEnemySize] = useState<TokenSizeCells>(1)
  const [enemyHp, setEnemyHp] = useState<number>(20)
  const [enemyColor, setEnemyColor] = useState<TokenAccentColor>('crimson')
  const [enemyHidden, setEnemyHidden] = useState(false)

  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    void (async () => {
      const ok = await checkGmAuth()
      if (ok) {
        await fetchLibrary()
      }
    })()
  }, [checkGmAuth, fetchLibrary])

  useEffect(() => {
    if (gmAuthRequired || masterMap || library.length === 0) return
    const target = library.find((m) => m.isActive) ?? library[0]
    if (target) {
      void loadMasterMap(target.id)
    }
  }, [gmAuthRequired, masterMap, library, loadMasterMap])

  useEffect(() => {
    if (!masterMap?.isActive || gmAuthRequired) return
    const timer = setInterval(() => {
      if (!document.hidden) {
        void pollActiveMap('master', false)
      }
    }, MASTER_POLL_MS)
    const onVisibilityChange = () => {
      if (!document.hidden) {
        void pollActiveMap('master', false)
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [masterMap?.isActive, gmAuthRequired, pollActiveMap])

  const masterMapId = masterMap?.id
  const masterMapGrid = masterMap?.grid

  // Sync gridDraft when switching maps or when external grid updates arrive without pending local edits
  useEffect(() => {
    if (!masterMapId || !masterMapGrid) {
      setGridDraft(null)
      setRenamingMap(false)
      return
    }
    if (gridDebounceRef.current && pendingGridMapIdRef.current === masterMapId) {
      return
    }
    if (gridDebounceRef.current) {
      clearTimeout(gridDebounceRef.current)
      gridDebounceRef.current = null
    }
    pendingGridMapIdRef.current = null
    setGridDraft({
      cols: String(masterMapGrid.cols),
      rows: String(masterMapGrid.rows),
      cellSizePx: String(masterMapGrid.cellSizePx),
      offsetX: String(masterMapGrid.offsetX),
      offsetY: String(masterMapGrid.offsetY),
      visionRangeCells: String(masterMapGrid.visionRangeCells),
      gridOpacity: masterMapGrid.gridOpacity,
      coneAngleDeg: masterMapGrid.coneAngleDeg || 90,
      allowPlayerDoors: Boolean(masterMapGrid.allowPlayerDoors),
    })
    setRenamingMap(false)
  }, [masterMapId, masterMapGrid])

  useEffect(() => {
    return () => {
      if (gridDebounceRef.current) clearTimeout(gridDebounceRef.current)
    }
  }, [])

  const selectedToken = useMemo(
    () => masterMap?.tokens.find((tok) => tok.id === selectedTokenId) ?? null,
    [masterMap?.tokens, selectedTokenId]
  )

  const canUndoCurrentMap = useMemo(
    () => Boolean(masterMap && undoStack.some((item) => item.mapId === masterMap.id)),
    [masterMap, undoStack]
  )

  const imageUrl = getCachedMapImage(imageCache, masterMap)

  const handleCreateMap = async (e: React.FormEvent) => {
    e.preventDefault()
    const title = newMapName.trim() || t('battlemap.defaultMapName')
    const created = await createMap({
      name: title,
      setActive: library.length === 0,
    })
    if (created) {
      setNewMapName('')
      setSelectedTokenId(null)
    }
  }

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''

    const prepared = await prepareMapImageFile(file)
    if (!masterMap) {
      const baseName = file.name.replace(/\.[^.]+$/, '') || t('battlemap.uploadedMapName')
      await createMap({
        name: baseName,
        imageData: prepared.dataUrl,
        imageWidth: prepared.width,
        imageHeight: prepared.height,
        setActive: true,
      })
      return
    }

    await updateMasterMap(masterMap.id, {
      imageData: prepared.dataUrl,
      imageWidth: prepared.width,
      imageHeight: prepared.height,
    })
  }

  const findFreeSpawnCell = (
    preferredCol: number,
    preferredRow: number,
    occupied: ReadonlySet<string>
  ): { col: number; row: number } => {
    const cols = masterMap?.grid.cols ?? 10
    const rows = masterMap?.grid.rows ?? 10
    const startCol = Math.max(0, Math.min(cols - 1, preferredCol))
    const startRow = Math.max(0, Math.min(rows - 1, preferredRow))
    if (!occupied.has(`${startCol},${startRow}`)) {
      return { col: startCol, row: startRow }
    }
    const maxRadius = Math.max(cols, rows)
    for (let r = 1; r <= maxRadius; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue
          const c = startCol + dx
          const row = startRow + dy
          if (c < 0 || row < 0 || c >= cols || row >= rows) continue
          if (!occupied.has(`${c},${row}`)) return { col: c, row }
        }
      }
    }
    return { col: startCol, row: startRow }
  }

  const handleDeployCharacter = async (charId: string) => {
    if (!masterMap) return
    const char = characters.find((c) => c.id === charId)
    if (!char) return
    if (masterMap.tokens.some((tok) => tok.type === 'pc' && tok.characterId === charId)) return

    const occupied = new Set(masterMap.tokens.map((tok) => `${tok.col},${tok.row}`))
    const preset = findPresetByMapName(masterMap.name)
    const center = viewportCenterRef.current
    const preferredCol = center ? center.col : preset ? Math.max(0, preset.partySpawn.col - 1) : 1
    const preferredRow = center ? center.row : preset ? Math.max(0, preset.partySpawn.row - 1) : 1
    const { col, row } = findFreeSpawnCell(preferredCol, preferredRow, occupied)
    const lore = getCharacterLore(char.id)

    const pcToken: MapToken = {
      id: `pc_${char.id}`,
      type: 'pc',
      characterId: char.id,
      name: char.name,
      label: char.name.slice(0, 2).toUpperCase(),
      color: lore.accentColor,
      col,
      row,
      size: 1,
      facingDeg: 270,
      speedFeet: char.speed,
    }

    await updateMasterMap(masterMap.id, {
      tokens: [...masterMap.tokens, pcToken],
    })
    setSelectedTokenId(pcToken.id)
  }

  const handleDeployParty = async () => {
    if (!masterMap) return
    const existingPcIds = new Set(
      masterMap.tokens
        .filter((tok) => tok.type === 'pc' && tok.characterId)
        .map((tok) => tok.characterId!)
    )

    const preset = findPresetByMapName(masterMap.name)
    const baseCol = preset ? Math.max(0, preset.partySpawn.col - 1) : 1
    const baseRow = preset ? Math.max(0, preset.partySpawn.row - 1) : 1

    const additions: MapToken[] = []
    characters.forEach((char, idx) => {
      if (existingPcIds.has(char.id)) return
      const lore = getCharacterLore(char.id)
      const col = Math.min(masterMap.grid.cols - 1, baseCol + (idx % 3))
      const row = Math.min(masterMap.grid.rows - 1, baseRow + Math.floor(idx / 3))
      additions.push({
        id: `pc_${char.id}`,
        type: 'pc',
        characterId: char.id,
        name: char.name,
        label: char.name.slice(0, 2).toUpperCase(),
        color: lore.accentColor,
        col,
        row,
        size: 1,
        facingDeg: 270,
        speedFeet: char.speed,
      })
    })

    if (additions.length === 0) return
    await updateMasterMap(masterMap.id, {
      tokens: [...masterMap.tokens, ...additions],
    })
  }

  const handleLoadHvPreset = async (preset: HellsVengeanceMapPreset) => {
    const existing = library.find((m) => m.name === preset.name)
    if (existing) {
      await loadMasterMap(existing.id)
      setSelectedTokenId(null)
      return
    }
    const created = await createMap(
      buildCreateMapInputFromPreset(preset, {
        includeEnemies: includeHvEnemies,
        setActive: library.length === 0,
      })
    )
    if (created) {
      setSelectedTokenId(null)
    }
  }

  const handleImportHvBook = async (bookId: HellsVengeanceBookId) => {
    if (importingHvBook) return
    setImportingHvBook(true)
    try {
      const presets = getMapsByBook(bookId)
      const existingNames = new Set(library.map((m) => m.name))
      let firstCreated = library.length === 0
      for (const preset of presets) {
        if (existingNames.has(preset.name)) continue
        await createMap(
          buildCreateMapInputFromPreset(preset, {
            includeEnemies: includeHvEnemies,
            setActive: firstCreated,
          })
        )
        firstCreated = false
      }
    } finally {
      setImportingHvBook(false)
    }
  }

  const handleDeployCompanion = async (charId: string, compId: string, compName: string, maxHp: number) => {
    if (!masterMap) return
    const tokenId = `comp_${charId}_${compId}`
    if (masterMap.tokens.some((tok) => tok.id === tokenId)) return
    const lore = getCharacterLore(charId)
    const ownerTok = masterMap.tokens.find((tok) => tok.characterId === charId)
    const col = Math.min(masterMap.grid.cols - 1, (ownerTok?.col ?? 1) + 1)
    const row = Math.min(masterMap.grid.rows - 1, ownerTok?.row ?? 1)

    const compToken: MapToken = {
      id: tokenId,
      type: 'companion',
      characterId: charId,
      companionId: compId,
      name: compName,
      label: compName.slice(0, 2).toUpperCase(),
      color: lore.accentColor,
      col,
      row,
      size: 1,
      facingDeg: ownerTok?.facingDeg ?? 0,
      speedFeet: 40,
      maxHp,
    }
    await updateMasterMap(masterMap.id, {
      tokens: [...masterMap.tokens, compToken],
    })
  }

  const handleAddEnemy = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!masterMap) return
    const count = masterMap.tokens.filter((tok) => tok.type === 'enemy').length + 1
    const cleanName = enemyName.trim() || t('battlemap.defaultEnemyName', { count })
    const maxCol = Math.max(0, masterMap.grid.cols - enemySize)
    const maxRow = Math.max(0, masterMap.grid.rows - enemySize)
    const center = viewportCenterRef.current
    const spawnCol = Math.max(0, Math.min(maxCol, center ? center.col : Math.floor(masterMap.grid.cols / 2)))
    const spawnRow = Math.max(0, Math.min(maxRow, center ? center.row : Math.floor(masterMap.grid.rows / 2)))

    const nextEnemy: MapToken = {
      id: `enemy_${nanoid(8)}`,
      type: 'enemy',
      name: cleanName,
      label: cleanName.slice(0, 3).toUpperCase(),
      color: enemyColor,
      col: spawnCol,
      row: spawnRow,
      size: enemySize,
      facingDeg: 180,
      maxHp: Math.max(1, enemyHp),
      currentHp: Math.max(1, enemyHp),
      isHidden: enemyHidden,
    }

    await updateMasterMap(masterMap.id, {
      tokens: [...masterMap.tokens, nextEnemy],
    })
    setEnemyName('')
    setSelectedTokenId(nextEnemy.id)
  }

  const handleMasterMoveToken = (tokenId: string, col: number, row: number) => {
    if (!masterMap) return
    const target = masterMap.tokens.find((tok) => tok.id === tokenId)
    if (!target) return
    const clampedCol = Math.max(0, Math.min(masterMap.grid.cols - target.size, col))
    const clampedRow = Math.max(0, Math.min(masterMap.grid.rows - target.size, row))
    const nextTokens = masterMap.tokens.map((tok) =>
      tok.id === tokenId ? { ...tok, col: clampedCol, row: clampedRow } : tok
    )
    void updateMasterMap(masterMap.id, { tokens: nextTokens })
  }

  const handleMasterRotateToken = (tokenId: string, facingDeg: FacingDirectionDeg) => {
    if (!masterMap) return
    const nextTokens = masterMap.tokens.map((tok) =>
      tok.id === tokenId ? { ...tok, facingDeg } : tok
    )
    void updateMasterMap(masterMap.id, { tokens: nextTokens })
  }

  const handleUpdateToken = (tokenId: string, patch: Partial<MapToken>) => {
    if (!masterMap) return
    const nextTokens = masterMap.tokens.map((tok) => {
      if (tok.id !== tokenId) return tok
      const updated: MapToken = { ...tok, ...patch }
      if (patch.name !== undefined) {
        updated.label = patch.name.trim().slice(0, 3).toUpperCase() || tok.label
      }
      if (patch.maxHp !== undefined && tok.type === 'enemy') {
        const nextMax = Math.max(1, patch.maxHp)
        updated.maxHp = nextMax
        updated.currentHp = Math.min(nextMax, updated.currentHp ?? nextMax)
      }
      return updated
    })
    void updateMasterMap(masterMap.id, { tokens: nextTokens })
  }

  const handleToggleEnemyCondition = (tokenId: string, cond: ConditionType) => {
    if (!masterMap) return
    const nextTokens = masterMap.tokens.map((tok) => {
      if (tok.id !== tokenId || tok.type !== 'enemy') return tok
      const current = tok.conditions ?? []
      const exists = current.includes(cond)
      const next = exists ? current.filter((c) => c !== cond) : [...current, cond]
      return { ...tok, conditions: next }
    })
    void updateMasterMap(masterMap.id, { tokens: nextTokens })
  }

  const handleRemoveToken = (tokenId: string) => {
    if (!masterMap) return
    if (selectedTokenId === tokenId) setSelectedTokenId(null)
    void updateMasterMap(masterMap.id, {
      tokens: masterMap.tokens.filter((tok) => tok.id !== tokenId),
      ...(masterMap.activeTurnTokenId === tokenId ? { activeTurnTokenId: null } : {}),
    })
  }

  const handleDuplicateEnemy = (tok: MapToken) => {
    if (!masterMap || tok.type !== 'enemy') return
    const maxCol = Math.max(0, masterMap.grid.cols - tok.size)
    const nextCol = Math.min(maxCol, tok.col + 1)
    const maxHp = tok.maxHp ?? 15
    const existingNames = new Set(masterMap.tokens.map((t) => t.name))
    const nextName = nextAvailableDuplicateName(tok.name, existingNames)
    const clone: MapToken = {
      ...tok,
      id: `enemy_${nanoid(8)}`,
      name: nextName,
      label: nextName.slice(0, 3).toUpperCase(),
      col: nextCol,
      currentHp: maxHp,
      maxHp,
    }
    void updateMasterMap(masterMap.id, {
      tokens: [...masterMap.tokens, clone],
    })
    setSelectedTokenId(clone.id)
  }

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!masterMap) return
    const trimmed = renameDraft.trim()
    setRenamingMap(false)
    if (!trimmed || trimmed === masterMap.name) return
    await updateMasterMap(masterMap.id, { name: trimmed })
  }

  const handleAdjustEnemyHp = (tokenId: string, delta: number) => {
    if (!masterMap) return
    const nextTokens = masterMap.tokens.map((tok) => {
      if (tok.id !== tokenId || tok.type !== 'enemy') return tok
      const maxHp = tok.maxHp ?? 15
      const curHp = tok.currentHp ?? maxHp
      return {
        ...tok,
        currentHp: Math.max(0, Math.min(maxHp, curHp + delta)),
      }
    })
    void updateMasterMap(masterMap.id, { tokens: nextTokens })
  }

  const handleSetEnemyHp = (tokenId: string, hp: number) => {
    if (!masterMap) return
    const nextTokens = masterMap.tokens.map((tok) => {
      if (tok.id !== tokenId || tok.type !== 'enemy') return tok
      const maxHp = tok.maxHp ?? 15
      return {
        ...tok,
        currentHp: Math.max(0, Math.min(maxHp, hp)),
      }
    })
    void updateMasterMap(masterMap.id, { tokens: nextTokens })
  }

  const handleToggleEnemyHidden = (tokenId: string) => {
    if (!masterMap) return
    const nextTokens = masterMap.tokens.map((tok) =>
      tok.id === tokenId && tok.type === 'enemy'
        ? { ...tok, isHidden: !tok.isHidden }
        : tok
    )
    void updateMasterMap(masterMap.id, { tokens: nextTokens })
  }

  const handleAddWall = (segment: Omit<MapWallSegment, 'id'>) => {
    if (!masterMap) return
    pushUndoSnapshot(masterMap.id, 'wall', { walls: masterMap.walls })
    const created: MapWallSegment = {
      id: `w_${nanoid(8)}`,
      ...segment,
    }
    void updateMasterMap(masterMap.id, {
      walls: [...masterMap.walls, created],
    })
  }

  const handleDeleteWall = (wallId: string) => {
    if (!masterMap) return
    pushUndoSnapshot(masterMap.id, 'deleteWall', { walls: masterMap.walls })
    void updateMasterMap(masterMap.id, {
      walls: masterMap.walls.filter((w) => w.id !== wallId),
    })
  }

  const handleToggleDoor = (wallId: string) => {
    if (!masterMap) return
    pushUndoSnapshot(masterMap.id, 'toggleDoor', { walls: masterMap.walls })
    void updateMasterMap(masterMap.id, {
      walls: masterMap.walls.map((w) =>
        w.id === wallId && w.kind === 'door' ? { ...w, open: !w.open } : w
      ),
    })
  }

  const handleFogOverrideWithUndo = (
    mode: 'reset' | 'reveal' | 'hide' | 'revealAll' | 'hideAll',
    cells?: string[]
  ) => {
    if (!masterMap) return
    pushUndoSnapshot(masterMap.id, `fog:${mode}`, { fog: masterMap.fog })
    void fogOverride(masterMap.id, mode, cells)
  }

  const handlePlaceAoE = (tplInput: Omit<AoETemplate, 'id' | 'createdAt'>) => {
    if (!masterMap) return
    const nextTpl: AoETemplate = {
      id: `aoe_${nanoid(6)}`,
      createdAt: Date.now(),
      ...tplInput,
      label: `${tplInput.radiusFeet}ft`,
    }
    void updateMasterMap(masterMap.id, {
      templates: [...(masterMap.templates ?? []), nextTpl],
    })
  }

  const handleClearAoE = () => {
    if (!masterMap) return
    void updateMasterMap(masterMap.id, { templates: [] })
  }

  const handleCalibrateGrid = (patch: {
    cellSizePx: number
    offsetX: number
    offsetY: number
    cols: number
    rows: number
  }) => {
    if (!masterMap || !gridDraft) return
    const nextDraft = {
      ...gridDraft,
      cellSizePx: String(patch.cellSizePx),
      offsetX: String(patch.offsetX),
      offsetY: String(patch.offsetY),
      cols: String(patch.cols),
      rows: String(patch.rows),
    }
    setGridDraft(nextDraft)
    commitGridDraft(nextDraft, true)
    setMasterTool('select')
  }

  const initiativeTokens = useMemo(() => {
    if (!masterMap) return []
    return [...masterMap.tokens].sort((a, b) => (b.initiative ?? -999) - (a.initiative ?? -999))
  }, [masterMap])

  const handleNextTurn = () => {
    if (!masterMap || initiativeTokens.length === 0) return
    const currentIdx = initiativeTokens.findIndex((t) => t.id === masterMap.activeTurnTokenId)
    const nextIdx = (currentIdx + 1) % initiativeTokens.length
    const nextToken = initiativeTokens[nextIdx]
    void updateMasterMap(masterMap.id, { activeTurnTokenId: nextToken.id })
    setSelectedTokenId(nextToken.id)
  }

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const ok = await setGmPasscode(passcodeInput)
    if (ok) {
      setPasscodeInput('')
      await fetchLibrary()
    }
  }

  const buildValidatedGrid = (draft: NonNullable<typeof gridDraft>): GridConfig | null => {
    const cols = Number(draft.cols)
    const rows = Number(draft.rows)
    const cellSizePx = Number(draft.cellSizePx)
    const offsetX = Number(draft.offsetX)
    const offsetY = Number(draft.offsetY)
    const visionRangeCells = Number(draft.visionRangeCells)
    if (
      !Number.isFinite(cols) ||
      cols < 4 ||
      cols > 80 ||
      !Number.isFinite(rows) ||
      rows < 4 ||
      rows > 80 ||
      !Number.isFinite(cellSizePx) ||
      cellSizePx < 12 ||
      cellSizePx > 512 ||
      !Number.isFinite(offsetX) ||
      !Number.isFinite(offsetY) ||
      !Number.isFinite(visionRangeCells) ||
      visionRangeCells < 1 ||
      visionRangeCells > 40
    ) {
      return null
    }
    return {
      cols: Math.round(cols),
      rows: Math.round(rows),
      cellSizePx: Math.round(cellSizePx),
      offsetX,
      offsetY,
      gridOpacity: draft.gridOpacity,
      visionRangeCells: Math.round(visionRangeCells),
      coneAngleDeg: draft.coneAngleDeg,
      allowPlayerDoors: draft.allowPlayerDoors,
    }
  }

  const commitGridDraft = (draft: NonNullable<typeof gridDraft>, immediate = false) => {
    if (!masterMap) return
    if (gridDebounceRef.current) {
      clearTimeout(gridDebounceRef.current)
      gridDebounceRef.current = null
    }
    const valid = buildValidatedGrid(draft)
    if (!valid) {
      pendingGridMapIdRef.current = masterMap.id
      return
    }
    const targetMapId = masterMap.id
    if (immediate) {
      pendingGridMapIdRef.current = null
      void updateMasterMap(targetMapId, { grid: valid })
      return
    }
    pendingGridMapIdRef.current = targetMapId
    gridDebounceRef.current = setTimeout(() => {
      gridDebounceRef.current = null
      pendingGridMapIdRef.current = null
      void updateMasterMap(targetMapId, { grid: valid })
    }, 300)
  }

  const handleGridDraftChange = (
    patch: Partial<NonNullable<typeof gridDraft>>,
    immediate = false
  ) => {
    if (!gridDraft) return
    const next = { ...gridDraft, ...patch }
    setGridDraft(next)
    commitGridDraft(next, immediate)
  }

  const handleGridBlur = () => {
    if (!masterMap || !gridDraft) return
    const valid = buildValidatedGrid(gridDraft)
    if (valid) {
      commitGridDraft(gridDraft, true)
    } else {
      // Revert invalid partial draft back to persisted map grid
      if (gridDebounceRef.current) {
        clearTimeout(gridDebounceRef.current)
        gridDebounceRef.current = null
      }
      pendingGridMapIdRef.current = null
      setGridDraft({
        cols: String(masterMap.grid.cols),
        rows: String(masterMap.grid.rows),
        cellSizePx: String(masterMap.grid.cellSizePx),
        offsetX: String(masterMap.grid.offsetX),
        offsetY: String(masterMap.grid.offsetY),
        visionRangeCells: String(masterMap.grid.visionRangeCells),
        gridOpacity: masterMap.grid.gridOpacity,
        coneAngleDeg: masterMap.grid.coneAngleDeg || 90,
        allowPlayerDoors: Boolean(masterMap.grid.allowPlayerDoors),
      })
    }
  }

  const doorsList = useMemo(
    () => (masterMap?.walls ?? []).filter((w) => w.kind === 'door'),
    [masterMap?.walls]
  )

  const hvBookMaps = useMemo(() => getMapsByBook(selectedHvBook), [selectedHvBook])
  const libraryNameSet = useMemo(() => new Set(library.map((m) => m.name)), [library])

  if (gmAuthRequired) {
    return (
      <MasterPasscodeGate
        passcodeInput={passcodeInput}
        gmAuthError={gmAuthError}
        onPasscodeChange={setPasscodeInput}
        onSubmit={handleUnlockSubmit}
      />
    )
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface dark flex flex-col">
      {/* Top Master Console Header */}
      <header className="sticky top-0 z-40 px-4 md:px-6 py-3 bg-surface-container/90 backdrop-blur-xl border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/characters"
            className="px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/10 hover:border-primary/40 text-tertiary hover:text-primary font-label text-xs uppercase tracking-wider transition-colors flex items-center gap-1"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-sm">arrow_back</span>
            <span className="hidden sm:inline">{t('nav.status')}</span>
          </Link>
          <span className="px-2.5 py-1 rounded-lg bg-secondary/15 border border-secondary/40 font-mono text-xs text-secondary font-bold uppercase">
            {t('battlemap.masterConsoleBadge')}
          </span>
          <h1 className="font-headline text-sm md:text-lg font-black uppercase tracking-wider text-primary">
            {t('battlemap.masterTitle')}
          </h1>
          {masterMap &&
            (renamingMap ? (
              <form onSubmit={handleRenameSubmit} className="flex items-center gap-1.5">
                <input
                  type="text"
                  aria-label={t('battlemap.renameMap')}
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  data-testid="rename-map-input"
                  autoFocus
                  className="rounded-lg bg-black/50 border border-primary/50 px-2.5 py-1 text-xs text-on-surface focus:outline-none"
                />
                <button
                  type="submit"
                  data-testid="rename-map-save"
                  className="px-2 py-1 rounded-lg bg-primary/20 border border-primary/40 text-primary text-[10px] font-bold uppercase cursor-pointer"
                >
                  OK
                </button>
              </form>
            ) : (
              <button
                type="button"
                data-testid="rename-map-btn"
                title={t('battlemap.renameMap')}
                onClick={() => {
                  setRenameDraft(masterMap.name)
                  setRenamingMap(true)
                }}
                className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container-high/60 border border-white/10 hover:border-primary/40 text-xs text-tertiary hover:text-on-surface transition-colors cursor-pointer"
              >
                <span className="truncate max-w-[200px]">{masterMap.name}</span>
                <span aria-hidden="true" className="material-symbols-outlined text-xs">edit</span>
              </button>
            ))}
        </div>

        <div className="flex items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            data-testid="master-image-input"
            onChange={handleImageUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 rounded-xl bg-surface-container-high border border-white/15 hover:border-primary/50 text-xs font-label uppercase tracking-wider text-on-surface transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-sm text-primary">upload_file</span>
            <span>
              {masterMap && masterMap.imageHash !== 'blank'
                ? t('battlemap.replaceImage')
                : t('battlemap.uploadImage')}
            </span>
          </button>

          {masterMap && (
            <button
              type="button"
              data-testid="master-broadcast-btn"
              disabled={masterMap.isActive}
              onClick={() => void setActiveMap(masterMap.id)}
              className={`px-3.5 py-1.5 rounded-xl font-label text-xs uppercase tracking-wider font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                masterMap.isActive
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 cursor-default'
                  : 'bg-primary/20 text-primary border-primary/50 hover:bg-primary/30 shadow-[0_0_15px_rgba(0,240,255,0.25)]'
              }`}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-sm">
                {masterMap.isActive ? 'sensors' : 'cast'}
              </span>
              <span>
                {masterMap.isActive
                  ? t('battlemap.broadcastingNow')
                  : t('battlemap.broadcastActive')}
              </span>
            </button>
          )}

          <LanguageFlagSwitcher />
        </div>
      </header>

      {error && (
        <div className="mx-6 mt-3 rounded-xl bg-error/15 border border-error/40 px-4 py-2 text-xs text-error">
          {error}
        </div>
      )}

      {/* 3-Column Master Workspace */}
      <div className="flex-1 p-4 md:p-6 grid grid-cols-1 xl:grid-cols-[270px_1fr_310px] gap-4 items-start">
        {/* LEFT COLUMN: Map Library, Hell's Vengeance Catalog & Party Roster */}
        <MasterMapLibrarySidebar
          library={library}
          masterMap={masterMap}
          characters={characters}
          doorsList={doorsList}
          newMapName={newMapName}
          selectedHvBook={selectedHvBook}
          includeHvEnemies={includeHvEnemies}
          importingHvBook={importingHvBook}
          hvBookMaps={hvBookMaps}
          libraryNameSet={libraryNameSet}
          onNewMapNameChange={setNewMapName}
          onCreateMap={handleCreateMap}
          onLoadMasterMap={(id) => void loadMasterMap(id)}
          onSetActiveMap={(id) => void setActiveMap(id)}
          onDeleteMap={(id) => void deleteMap(id)}
          onSelectHvBook={setSelectedHvBook}
          onIncludeHvEnemiesChange={setIncludeHvEnemies}
          onImportHvBook={(bookId) => void handleImportHvBook(bookId)}
          onLoadHvPreset={(preset) => void handleLoadHvPreset(preset)}
          onDeployParty={() => void handleDeployParty()}
          onDeployCharacter={(charId) => void handleDeployCharacter(charId)}
          onRemoveToken={handleRemoveToken}
          onDeployCompanion={(ownerCharId, compId, name, maxHp) =>
            void handleDeployCompanion(ownerCharId, compId, name, maxHp)
          }
          onHighlightWall={setHighlightedWallId}
          onToggleDoor={handleToggleDoor}
        />

        {/* CENTER COLUMN: Toolbar + Viewport */}
        <main className="space-y-3 min-w-0">
          {masterMap ? (
            <>
              <MasterTacticalToolbar
                masterTool={masterTool}
                snapWallsToGrid={snapWallsToGrid}
                fogBrushSize={fogBrushSize}
                aoeShape={aoeShape}
                aoeRadiusFeet={aoeRadiusFeet}
                aoeColor={aoeColor}
                canUndoCurrentMap={canUndoCurrentMap}
                onSelectTool={setMasterTool}
                onToggleWallSnap={() => setSnapWallsToGrid((s) => !s)}
                onSelectFogBrushSize={setFogBrushSize}
                onSelectAoeShape={setAoeShape}
                onSelectAoeRadius={setAoeRadiusFeet}
                onSelectAoeColor={setAoeColor}
                onClearAoE={handleClearAoE}
                onUndo={() => void undoLastMasterAction()}
                onFogOverride={(mode) => handleFogOverrideWithUndo(mode)}
              />

              <BattlemapViewport
                map={masterMap}
                imageUrl={imageUrl}
                role="master"
                selectedTokenId={selectedTokenId}
                onSelectToken={setSelectedTokenId}
                onMoveToken={handleMasterMoveToken}
                onRotateSelectedToken={
                  selectedToken && (selectedToken.type === 'pc' || selectedToken.type === 'companion')
                    ? (deg) => handleMasterRotateToken(selectedToken.id, deg)
                    : undefined
                }
                onUndo={() => void undoLastMasterAction()}
                onCellPing={(col, row) => void sendPing(masterMap.id, col, row, 'Master', 'master', 'magenta')}
                masterTool={masterTool}
                snapWallsToGrid={snapWallsToGrid}
                fogBrushSize={fogBrushSize}
                serverClockOffsetMs={serverClockOffsetMs}
                highlightedWallId={highlightedWallId}
                aoeConfig={{ shape: aoeShape, radiusFeet: aoeRadiusFeet, color: aoeColor }}
                onPlaceAoE={handlePlaceAoE}
                onCalibrateGrid={handleCalibrateGrid}
                onViewportCenterChange={(cell) => {
                  viewportCenterRef.current = cell
                }}
                onAddWall={handleAddWall}
                onDeleteWall={handleDeleteWall}
                onToggleDoor={handleToggleDoor}
                onFogPaintCells={(cells, mode) => handleFogOverrideWithUndo(mode, cells)}
              />
            </>
          ) : (
            <div className="rounded-2xl bg-surface-container/80 border border-white/10 p-12 text-center space-y-3">
              <span aria-hidden="true" className="material-symbols-outlined text-4xl text-secondary">
                add_photo_alternate
              </span>
              <p className="text-sm text-tertiary">
                {t('battlemap.emptyMasterHint')}
              </p>
            </div>
          )}
        </main>

        {/* RIGHT COLUMN: Enemy Spawner, Token Inspector & Grid Calibration */}
        <aside className="space-y-4">
          {masterMap && (
            <>
              <MasterEnemySpawnerPanel
                tokens={masterMap.tokens}
                selectedTokenId={selectedTokenId}
                enemyName={enemyName}
                enemySize={enemySize}
                enemyHp={enemyHp}
                enemyColor={enemyColor}
                enemyHidden={enemyHidden}
                onEnemyNameChange={setEnemyName}
                onEnemySizeChange={setEnemySize}
                onEnemyHpChange={setEnemyHp}
                onEnemyColorChange={setEnemyColor}
                onEnemyHiddenChange={setEnemyHidden}
                onAddEnemy={handleAddEnemy}
                onSelectToken={setSelectedTokenId}
                onDuplicateEnemy={handleDuplicateEnemy}
                onRemoveToken={handleRemoveToken}
                onAdjustEnemyHp={handleAdjustEnemyHp}
                onSetEnemyHp={handleSetEnemyHp}
                onToggleEnemyHidden={handleToggleEnemyHidden}
              />

              <MasterTokenInspectorPanel
                masterMap={masterMap}
                selectedToken={selectedToken}
                initiativeTokens={initiativeTokens}
                gridDraft={gridDraft}
                onSelectToken={setSelectedTokenId}
                onUpdateToken={handleUpdateToken}
                onToggleEnemyCondition={handleToggleEnemyCondition}
                onRotateToken={handleMasterRotateToken}
                onSetActiveTurnToken={(tokenId) =>
                  void updateMasterMap(masterMap.id, { activeTurnTokenId: tokenId })
                }
                onNextTurn={handleNextTurn}
                onGridDraftChange={handleGridDraftChange}
                onGridBlur={handleGridBlur}
              />
            </>
          )}
        </aside>
      </div>
    </div>
  )
}
