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
import { FacingCompassDial } from '../components/map/FacingCompassDial'
import { LanguageFlagSwitcher } from '../components/layout/LanguageFlagButton'
import { useTranslation, getConditionInfo } from '../i18n'
import {
  HELLS_VENGEANCE_BOOKS,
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

const AOE_RADIUS_OPTIONS = [10, 15, 20, 30, 60] as const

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
  const { t, locale } = useTranslation()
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
  const [confirmDeleteMapId, setConfirmDeleteMapId] = useState<string | null>(null)
  const [highlightedWallId, setHighlightedWallId] = useState<string | null>(null)
  const [aoeShape, setAoeShape] = useState<AoEShape>('burst')
  const [aoeRadiusFeet, setAoeRadiusFeet] = useState<number>(20)
  const [aoeColor, setAoeColor] = useState<TokenAccentColor>('amber')
  const [customHpInputs, setCustomHpInputs] = useState<Record<string, string>>({})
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
  const [gridDraft, setGridDraft] = useState<{
    cols: string
    rows: string
    cellSizePx: string
    offsetX: string
    offsetY: string
    visionRangeCells: string
    gridOpacity: number
    coneAngleDeg: number
    allowPlayerDoors: boolean
  } | null>(null)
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

  const doorsList = useMemo(
    () => (masterMap?.walls ?? []).filter((w) => w.kind === 'door'),
    [masterMap?.walls]
  )

  const hvBookMaps = useMemo(() => getMapsByBook(selectedHvBook), [selectedHvBook])
  const libraryNameSet = useMemo(() => new Set(library.map((m) => m.name)), [library])

  if (gmAuthRequired) {
    return (
      <div className="min-h-screen bg-surface text-on-surface dark flex items-center justify-center p-6">
        <form
          onSubmit={handleUnlockSubmit}
          data-testid="gm-passcode-form"
          className="w-full max-w-sm rounded-2xl bg-surface-container/90 backdrop-blur-xl border border-white/10 p-6 space-y-4 shadow-2xl"
        >
          <div className="flex items-center gap-2 text-secondary">
            <span aria-hidden="true" className="material-symbols-outlined text-2xl">lock</span>
            <h1 className="font-headline text-base font-bold uppercase tracking-wider">
              {t('battlemap.gmPasscodeTitle')}
            </h1>
          </div>
          <p className="text-xs text-tertiary">{t('battlemap.gmPasscodeHint')}</p>
          <input
            type="password"
            value={passcodeInput}
            onChange={(e) => setPasscodeInput(e.target.value)}
            placeholder={t('battlemap.gmPasscodePlaceholder')}
            data-testid="gm-passcode-input"
            autoFocus
            className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-sm text-on-surface focus:outline-none focus:border-primary/60"
          />
          {gmAuthError && (
            <p className="text-xs text-error font-medium">{t('battlemap.gmPasscodeInvalid')}</p>
          )}
          <button
            type="submit"
            data-testid="gm-passcode-submit"
            className="w-full py-2 rounded-xl bg-primary/20 border border-primary/50 text-primary font-label text-xs font-bold uppercase tracking-wider hover:bg-primary/30 cursor-pointer"
          >
            {t('battlemap.gmPasscodeSubmit')}
          </button>
        </form>
      </div>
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
                className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container-high/60 border border-white/10 hover:border-primary/40 text-xs text-tertiary hover:text-on-surface cursor-pointer"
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
            className="px-3 py-1.5 rounded-xl bg-surface-container-high border border-white/15 hover:border-primary/50 text-xs font-label uppercase tracking-wider text-on-surface flex items-center gap-1.5 cursor-pointer"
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
              className={`px-3.5 py-1.5 rounded-xl font-label text-xs uppercase tracking-wider font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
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
        {/* LEFT COLUMN: Map Library & Party Roster Spawner */}
        <aside className="space-y-4">
          {/* Map Library Card */}
          <section className="rounded-2xl bg-surface-container/85 backdrop-blur-md border border-white/10 p-4 space-y-3">
            <h2 className="font-headline text-xs font-bold uppercase tracking-widest text-secondary">
              {t('battlemap.libraryTitle')}
            </h2>

            <form onSubmit={handleCreateMap} className="flex gap-1.5">
              <input
                type="text"
                value={newMapName}
                onChange={(e) => setNewMapName(e.target.value)}
                placeholder={t('battlemap.mapNamePlaceholder')}
                data-testid="new-map-name-input"
                className="flex-1 min-w-0 rounded-xl bg-black/40 border border-white/10 px-2.5 py-1.5 text-xs text-on-surface placeholder:text-tertiary/50 focus:outline-none focus:border-primary/50"
              />
              <button
                type="submit"
                data-testid="create-map-btn"
                aria-label={t('battlemap.newMap')}
                title={t('battlemap.newMap')}
                className="px-2.5 py-1.5 rounded-xl bg-primary/20 border border-primary/40 text-primary font-label text-xs font-bold uppercase cursor-pointer hover:bg-primary/30 transition-colors flex items-center justify-center"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-base">add</span>
              </button>
            </form>

            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {library.map((item) => {
                const isEditing = masterMap?.id === item.id
                return (
                  <div
                    key={item.id}
                    data-testid={`library-map-${item.id}`}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs transition-all ${
                      isEditing
                        ? 'bg-primary/15 border-primary/40 text-on-surface'
                        : 'bg-surface-container-high/40 border-white/5 text-tertiary hover:text-on-surface'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void loadMasterMap(item.id)}
                      className="flex-1 text-left truncate font-medium cursor-pointer flex items-center gap-1.5"
                    >
                      {item.isActive && (
                        <span
                          title={t('battlemap.broadcastingNow')}
                          className="w-2 h-2 rounded-full bg-emerald-400 flex-shrink-0 shadow-[0_0_8px_#34d399]"
                        />
                      )}
                      <span className="truncate">{item.name}</span>
                    </button>

                    <div className="flex items-center gap-1">
                      {!item.isActive && (
                        <button
                          type="button"
                          data-testid={`activate-map-${item.id}`}
                          onClick={() => void setActiveMap(item.id)}
                          title={t('battlemap.broadcastActive')}
                          className="px-1.5 py-0.5 rounded bg-primary/15 text-primary text-[10px] font-bold hover:bg-primary/25 cursor-pointer"
                        >
                          LIVE
                        </button>
                      )}
                      {confirmDeleteMapId === item.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            data-testid={`confirm-delete-map-${item.id}`}
                            title={t('battlemap.confirmDeleteMap')}
                            onClick={() => {
                              setConfirmDeleteMapId(null)
                              void deleteMap(item.id)
                            }}
                            className="px-1.5 py-0.5 rounded bg-error/25 border border-error/50 text-error text-[10px] font-bold uppercase cursor-pointer"
                          >
                            {t('battlemap.confirm')}
                          </button>
                          <button
                            type="button"
                            data-testid={`cancel-delete-map-${item.id}`}
                            onClick={() => setConfirmDeleteMapId(null)}
                            className="px-1 py-0.5 rounded bg-white/5 text-tertiary hover:text-white text-[10px] cursor-pointer"
                          >
                            {t('battlemap.cancel')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          data-testid={`delete-map-${item.id}`}
                          onClick={() => setConfirmDeleteMapId(item.id)}
                          aria-label={`${t('battlemap.deleteMap')}: ${item.name}`}
                          title={t('battlemap.deleteMap')}
                          className="text-tertiary hover:text-error p-0.5 rounded transition-colors cursor-pointer flex items-center justify-center"
                        >
                          <span aria-hidden="true" className="material-symbols-outlined text-sm">close</span>
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>

          {/* Hell's Vengeance Books 1-3 Quick Catalog */}
          <section
            data-testid="hv-catalog-panel"
            className="rounded-2xl bg-surface-container/85 backdrop-blur-md border border-white/10 p-4 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline text-xs font-bold uppercase tracking-widest text-amber-300">
                {t('battlemap.hvCatalogTitle')}
              </h2>
              <button
                type="button"
                data-testid="hv-import-book-btn"
                disabled={importingHvBook}
                onClick={() => void handleImportHvBook(selectedHvBook)}
                className="px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold uppercase tracking-wider hover:bg-amber-500/25 disabled:opacity-50 cursor-pointer"
              >
                {importingHvBook ? t('battlemap.hvImporting') : t('battlemap.hvImportBook')}
              </button>
            </div>
            <p className="text-[11px] text-tertiary leading-snug">
              {t('battlemap.hvCatalogHint')}
            </p>

            {/* Book Tabs */}
            <div className="grid grid-cols-3 gap-1">
              {HELLS_VENGEANCE_BOOKS.map((book) => {
                const active = selectedHvBook === book.id
                return (
                  <button
                    key={book.id}
                    type="button"
                    data-testid={`hv-book-tab-${book.id}`}
                    onClick={() => setSelectedHvBook(book.id)}
                    title={`${book.title} (${book.levelRange})`}
                    className={`py-1.5 px-1.5 rounded-lg text-[11px] font-bold uppercase border transition-all cursor-pointer ${
                      active
                        ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                        : 'bg-surface-container-high/50 text-tertiary border-white/5 hover:text-on-surface'
                    }`}
                  >
                    {t('battlemap.hvBookLabel', { id: book.id })}
                  </button>
                )
              })}
            </div>

            <label className="flex items-center gap-2 text-[11px] text-tertiary cursor-pointer">
              <input
                type="checkbox"
                data-testid="hv-include-enemies"
                checked={includeHvEnemies}
                onChange={(e) => setIncludeHvEnemies(e.target.checked)}
              />
              <span>{t('battlemap.hvIncludeEnemies')}</span>
            </label>

            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
              {hvBookMaps.map((preset) => {
                const alreadyLoaded = libraryNameSet.has(preset.name)
                return (
                  <div
                    key={preset.id}
                    data-testid={`hv-preset-${preset.id}`}
                    className="rounded-xl bg-surface-container-high/45 border border-white/5 px-2.5 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-on-surface truncate">
                        <span className="font-mono text-amber-300/90 mr-1">{preset.code}</span>
                        {preset.name}
                      </div>
                      <div className="text-[10px] text-tertiary truncate">
                        {preset.grid.cols}×{preset.grid.rows} · {t('battlemap.wallsCount', { count: preset.walls.length })} ·{' '}
                        {t('battlemap.enemiesCount', { count: preset.enemies.length })}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`hv-load-${preset.id}`}
                      onClick={() => void handleLoadHvPreset(preset)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold uppercase flex-shrink-0 border cursor-pointer ${
                        alreadyLoaded
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25'
                          : 'bg-primary/15 text-primary border-primary/40 hover:bg-primary/25'
                      }`}
                    >
                      {alreadyLoaded ? t('battlemap.hvOpenMap') : t('battlemap.hvLoadMap')}
                    </button>
                  </div>
                )
              })}
            </div>
          </section>

          {/* Party & Companions Deployer */}
          {masterMap && (
            <section className="rounded-2xl bg-surface-container/85 backdrop-blur-md border border-white/10 p-4 space-y-3">
              <button
                type="button"
                data-testid="deploy-party-btn"
                onClick={() => void handleDeployParty()}
                className="w-full py-2 px-3 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-xs font-bold uppercase tracking-wider hover:bg-primary/25 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-sm">groups</span>
                <span>{t('battlemap.deployParty')}</span>
              </button>

              {/* Companion deploy buttons */}
              <div className="space-y-1">
                {characters.flatMap((c) =>
                  (c.companions ?? []).map((comp) => (
                    <button
                      key={`${c.id}-${comp.id}`}
                      type="button"
                      onClick={() =>
                        void handleDeployCompanion(c.id, comp.id, comp.name, comp.maxHp)
                      }
                      className="w-full py-1.5 px-2.5 rounded-lg bg-surface-container-high/50 border border-white/10 text-[11px] text-tertiary hover:text-white cursor-pointer flex items-center justify-between"
                    >
                      <span>+ {comp.name}</span>
                      <span className="text-[10px] opacity-70">{c.name}</span>
                    </button>
                  ))
                )}
              </div>

              {/* Doors quick toggle list */}
              {doorsList.length > 0 && (
                <div className="pt-2 border-t border-white/10 space-y-1.5">
                  <span className="font-label text-[10px] uppercase tracking-widest text-tertiary">
                    {t('battlemap.toggleDoor')} ({doorsList.length})
                  </span>
                  {doorsList.map((d, idx) => (
                    <button
                      key={d.id}
                      type="button"
                      data-testid={`door-list-toggle-${d.id}`}
                      onMouseEnter={() => setHighlightedWallId(d.id)}
                      onMouseLeave={() => setHighlightedWallId((prev) => (prev === d.id ? null : prev))}
                      onClick={() => handleToggleDoor(d.id)}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs border cursor-pointer ${
                        d.open
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                      }`}
                    >
                      <span>{t('battlemap.doorNumber', { num: idx + 1 })}</span>
                      <span className="font-bold uppercase text-[10px]">
                        {d.open ? t('battlemap.doorOpen') : t('battlemap.doorClosed')}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
        </aside>

        {/* CENTER COLUMN: Toolbar + Viewport */}
        <main className="space-y-3 min-w-0">
          {masterMap ? (
            <>
              {/* Master Tactical Toolbar */}
              <div className="rounded-2xl bg-surface-container/85 backdrop-blur-md border border-white/10 p-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {toolButtons.map((btn) => {
                    const active = masterTool === btn.key
                    return (
                      <button
                        key={btn.key}
                        type="button"
                        data-testid={`master-tool-${btn.key}`}
                        onClick={() => setMasterTool(btn.key)}
                        className={`px-2.5 py-1.5 rounded-xl font-label text-[11px] uppercase tracking-wider flex items-center gap-1 border transition-all cursor-pointer ${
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
                      onClick={() => setSnapWallsToGrid((s) => !s)}
                      className={`px-2.5 py-1.5 rounded-xl font-label text-[10px] uppercase tracking-wider border cursor-pointer ${
                        snapWallsToGrid
                          ? 'bg-secondary/20 text-secondary border-secondary/45 font-bold'
                          : 'bg-surface-container-high/60 text-tertiary border-white/10'
                      }`}
                    >
                      {snapWallsToGrid
                        ? t('battlemap.snapToGrid')
                        : t('battlemap.freeAngleWalls')}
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
                          onClick={() => setFogBrushSize(sz)}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold cursor-pointer ${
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
                          onClick={() => setAoeShape(shape)}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase cursor-pointer ${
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
                        onChange={(e) => setAoeRadiusFeet(Number(e.target.value))}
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
                            onClick={() => setAoeColor(col)}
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
                        onClick={handleClearAoE}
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
                    onClick={() => void undoLastMasterAction()}
                    className="px-2.5 py-1.5 rounded-xl bg-surface-container-high/60 border border-white/10 hover:border-primary/50 text-on-surface font-label text-[10px] uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-xs">undo</span>
                    <span>{t('battlemap.undoAction')}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="reveal-all-fog-btn"
                    onClick={() => handleFogOverrideWithUndo('revealAll')}
                    className="px-2.5 py-1.5 rounded-xl bg-surface-container-high/60 border border-white/10 hover:border-emerald-400/50 text-emerald-300 font-label text-[10px] uppercase tracking-wider cursor-pointer"
                  >
                    {t('battlemap.revealAllFog')}
                  </button>

                  <button
                    type="button"
                    data-testid="hide-all-fog-btn"
                    onClick={() => handleFogOverrideWithUndo('hideAll')}
                    className="px-2.5 py-1.5 rounded-xl bg-surface-container-high/60 border border-white/10 hover:border-error/50 text-error font-label text-[10px] uppercase tracking-wider cursor-pointer"
                  >
                    {t('battlemap.hideAllFog')}
                  </button>

                  <button
                    type="button"
                    data-testid="reset-fog-btn"
                    onClick={() => handleFogOverrideWithUndo('reset')}
                    className="px-2.5 py-1.5 rounded-xl bg-surface-container-high/60 border border-white/10 hover:border-amber-400/50 text-amber-300 font-label text-[10px] uppercase tracking-wider cursor-pointer"
                  >
                    {t('battlemap.resetFog')}
                  </button>
                </div>
              </div>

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
              {/* Enemy Spawner & Active Enemies */}
              <section className="rounded-2xl bg-surface-container/85 backdrop-blur-md border border-white/10 p-4 space-y-3">
                <h2 className="font-headline text-xs font-bold uppercase tracking-widest text-error">
                  {t('battlemap.enemiesSection')}
                </h2>

                <form onSubmit={handleAddEnemy} className="space-y-2">
                  <input
                    type="text"
                    value={enemyName}
                    onChange={(e) => setEnemyName(e.target.value)}
                    placeholder={t('battlemap.enemyNamePlaceholder')}
                    data-testid="enemy-name-input"
                    className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-1.5 text-xs text-on-surface placeholder:text-tertiary/50"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={enemySize}
                      onChange={(e) => setEnemySize(Number(e.target.value) as TokenSizeCells)}
                      data-testid="enemy-size-select"
                      aria-label={t('battlemap.enemySizeAria')}
                      className="rounded-xl bg-black/40 border border-white/10 px-2 py-1.5 text-xs text-on-surface"
                    >
                      <option value={1}>{t('battlemap.sizeMedium')}</option>
                      <option value={2}>{t('battlemap.sizeLarge')}</option>
                      <option value={3}>{t('battlemap.sizeHuge')}</option>
                    </select>

                    <input
                      type="number"
                      min={1}
                      max={9999}
                      value={enemyHp}
                      onChange={(e) => setEnemyHp(Math.max(1, Number(e.target.value) || 1))}
                      data-testid="enemy-hp-input"
                      aria-label={t('battlemap.enemyHpAria')}
                      className="rounded-xl bg-black/40 border border-white/10 px-2.5 py-1.5 text-xs font-mono text-on-surface"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {ENEMY_COLORS.map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setEnemyColor(col)}
                          aria-label={`Color ${col}`}
                          className={`w-5 h-5 rounded-full border cursor-pointer ${
                            enemyColor === col ? 'border-white scale-110' : 'border-white/20 opacity-65'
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

                    <label className="flex items-center gap-1.5 text-[11px] text-tertiary cursor-pointer">
                      <input
                        type="checkbox"
                        checked={enemyHidden}
                        onChange={(e) => setEnemyHidden(e.target.checked)}
                        data-testid="enemy-hidden-checkbox"
                      />
                      <span>{t('battlemap.stealthHidden')}</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    data-testid="add-enemy-btn"
                    className="w-full py-1.5 px-3 rounded-xl bg-error/20 border border-error/45 text-error font-label text-xs font-bold uppercase tracking-wider hover:bg-error/30 cursor-pointer"
                  >
                    + {t('battlemap.addEnemy')}
                  </button>
                </form>

                {/* Token Roster Management */}
                <div className="pt-2 border-t border-white/10 space-y-2 max-h-64 overflow-y-auto">
                  {masterMap.tokens.map((tok) => {
                    const isSel = tok.id === selectedTokenId
                    return (
                      <div
                        key={tok.id}
                        data-testid={`roster-token-${tok.id}`}
                        className={`rounded-xl border p-2.5 space-y-1.5 text-xs ${
                          isSel
                            ? 'bg-primary/10 border-primary/40'
                            : 'bg-surface-container-high/40 border-white/5'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedTokenId(tok.id)}
                            className="font-bold text-left truncate text-on-surface hover:text-primary cursor-pointer"
                          >
                            {tok.name}{' '}
                            <span className="font-mono text-[10px] text-tertiary">
                              ({tok.col},{tok.row})
                            </span>
                          </button>
                          <div className="flex items-center gap-1">
                            {tok.type === 'enemy' && (
                              <button
                                type="button"
                                data-testid={`duplicate-token-${tok.id}`}
                                onClick={() => handleDuplicateEnemy(tok)}
                                aria-label={`${t('battlemap.duplicateEnemy')}: ${tok.name}`}
                                title={t('battlemap.duplicateEnemy')}
                                className="text-tertiary hover:text-primary p-0.5 rounded transition-colors cursor-pointer flex items-center justify-center"
                              >
                                <span aria-hidden="true" className="material-symbols-outlined text-sm">content_copy</span>
                              </button>
                            )}
                            <button
                              type="button"
                              data-testid={`remove-token-${tok.id}`}
                              onClick={() => handleRemoveToken(tok.id)}
                              aria-label={`${t('battlemap.removeToken')}: ${tok.name}`}
                              title={t('battlemap.removeToken')}
                              className="text-tertiary hover:text-error p-0.5 rounded transition-colors cursor-pointer flex items-center justify-center"
                            >
                              <span aria-hidden="true" className="material-symbols-outlined text-sm">close</span>
                            </button>
                          </div>
                        </div>

                        {tok.type === 'enemy' && (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1 font-mono text-[11px]">
                                <button
                                  type="button"
                                  data-testid={`enemy-hp-minus5-${tok.id}`}
                                  onClick={() => handleAdjustEnemyHp(tok.id, -5)}
                                  className="px-1.5 py-0.5 rounded bg-error/20 text-error hover:bg-error/30 cursor-pointer"
                                >
                                  -5
                                </button>
                                <button
                                  type="button"
                                  data-testid={`enemy-hp-minus1-${tok.id}`}
                                  onClick={() => handleAdjustEnemyHp(tok.id, -1)}
                                  className="px-1.5 py-0.5 rounded bg-error/15 text-error hover:bg-error/25 cursor-pointer"
                                >
                                  -1
                                </button>
                                <span className="px-1 text-on-surface">
                                  {tok.currentHp ?? 0}/{tok.maxHp ?? 0}
                                </span>
                                <button
                                  type="button"
                                  data-testid={`enemy-hp-plus1-${tok.id}`}
                                  onClick={() => handleAdjustEnemyHp(tok.id, 1)}
                                  className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 cursor-pointer"
                                >
                                  +1
                                </button>
                                <button
                                  type="button"
                                  data-testid={`enemy-hp-plus5-${tok.id}`}
                                  onClick={() => handleAdjustEnemyHp(tok.id, 5)}
                                  className="px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-200 cursor-pointer"
                                >
                                  +5
                                </button>
                              </div>

                              <button
                                type="button"
                                data-testid={`toggle-stealth-${tok.id}`}
                                onClick={() => handleToggleEnemyHidden(tok.id)}
                                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border cursor-pointer ${
                                  tok.isHidden
                                    ? 'bg-purple-500/25 border-purple-400/50 text-purple-200'
                                    : 'bg-black/30 border-white/10 text-tertiary'
                                }`}
                              >
                                {tok.isHidden ? t('battlemap.stealthOn') : t('battlemap.stealthOff')}
                              </button>
                            </div>

                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={1}
                                max={999}
                                value={customHpInputs[tok.id] ?? ''}
                                onChange={(e) =>
                                  setCustomHpInputs((prev) => ({
                                    ...prev,
                                    [tok.id]: e.target.value,
                                  }))
                                }
                                placeholder={t('battlemap.enemyDamagePlaceholder')}
                                data-testid={`enemy-custom-hp-${tok.id}`}
                                className="w-16 rounded bg-black/40 border border-white/10 px-1.5 py-0.5 font-mono text-[10px] text-on-surface"
                              />
                              <button
                                type="button"
                                data-testid={`enemy-apply-dmg-${tok.id}`}
                                onClick={() => {
                                  const amt = Math.abs(Number(customHpInputs[tok.id] ?? 0))
                                  if (amt > 0) {
                                    handleAdjustEnemyHp(tok.id, -amt)
                                    setCustomHpInputs((prev) => ({ ...prev, [tok.id]: '' }))
                                  }
                                }}
                                className="px-1.5 py-0.5 rounded bg-error/20 border border-error/30 text-error text-[10px] font-bold uppercase cursor-pointer"
                              >
                                −{t('battlemap.applyDamage')}
                              </button>
                              <button
                                type="button"
                                data-testid={`enemy-apply-heal-${tok.id}`}
                                onClick={() => {
                                  const amt = Math.abs(Number(customHpInputs[tok.id] ?? 0))
                                  if (amt > 0) {
                                    handleAdjustEnemyHp(tok.id, amt)
                                    setCustomHpInputs((prev) => ({ ...prev, [tok.id]: '' }))
                                  }
                                }}
                                className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold uppercase cursor-pointer"
                              >
                                +{t('battlemap.applyHeal')}
                              </button>
                              <button
                                type="button"
                                data-testid={`enemy-defeat-${tok.id}`}
                                title={t('battlemap.defeatEnemy')}
                                onClick={() => handleSetEnemyHp(tok.id, 0)}
                                className="ml-auto px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-tertiary hover:text-error text-[10px] font-bold uppercase cursor-pointer"
                              >
                                0 HP
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </section>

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
                      onClick={() =>
                        void updateMasterMap(masterMap.id, {
                          activeTurnTokenId: selectedToken.id,
                        })
                      }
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
                        onChange={(e) =>
                          handleUpdateToken(selectedToken.id, { name: e.target.value })
                        }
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
                          handleUpdateToken(selectedToken.id, {
                            initiative:
                              e.target.value === '' ? undefined : Number(e.target.value),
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
                          handleUpdateToken(selectedToken.id, {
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
                            handleUpdateToken(selectedToken.id, {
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
                              handleUpdateToken(selectedToken.id, {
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
                              handleUpdateToken(selectedToken.id, {
                                coneAngleDeg:
                                  e.target.value === '' ? undefined : Number(e.target.value),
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
                        onClick={() => handleUpdateToken(selectedToken.id, { color: col })}
                        aria-label={`Token color ${col}`}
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
                              onClick={() => handleToggleEnemyCondition(selectedToken.id, cond)}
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
                        onChangeFacing={(deg) => handleMasterRotateToken(selectedToken.id, deg)}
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
                        onClick={handleNextTurn}
                        className="px-2 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-bold uppercase cursor-pointer"
                      >
                        {t('battlemap.nextTurn')}
                      </button>
                      {masterMap.activeTurnTokenId && (
                        <button
                          type="button"
                          onClick={() =>
                            void updateMasterMap(masterMap.id, { activeTurnTokenId: null })
                          }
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
                            void updateMasterMap(masterMap.id, { activeTurnTokenId: tok.id })
                            setSelectedTokenId(tok.id)
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-1 rounded-lg text-[11px] border cursor-pointer ${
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
                        onChange={(e) => handleGridDraftChange({ cols: e.target.value })}
                        onBlur={handleGridBlur}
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
                        onChange={(e) => handleGridDraftChange({ rows: e.target.value })}
                        onBlur={handleGridBlur}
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
                        onChange={(e) => handleGridDraftChange({ cellSizePx: e.target.value })}
                        onBlur={handleGridBlur}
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
                        onChange={(e) =>
                          handleGridDraftChange({ visionRangeCells: e.target.value })
                        }
                        onBlur={handleGridBlur}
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
                        onChange={(e) => handleGridDraftChange({ offsetX: e.target.value })}
                        onBlur={handleGridBlur}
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
                        onChange={(e) => handleGridDraftChange({ offsetY: e.target.value })}
                        onBlur={handleGridBlur}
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
                          handleGridDraftChange({ coneAngleDeg: Number(e.target.value) }, true)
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
                          handleGridDraftChange({ gridOpacity: Number(e.target.value) })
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
                          handleGridDraftChange({ allowPlayerDoors: e.target.checked }, true)
                        }
                      />
                      <span>{t('battlemap.allowPlayerDoors')}</span>
                    </label>
                  </div>
                </section>
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  )
}
