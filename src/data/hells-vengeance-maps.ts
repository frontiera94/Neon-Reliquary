import { nanoid } from 'nanoid'
import type { GridConfig, MapToken, MapWallSegment } from '../types/map'
import type { CreateMapInput } from '../store/useBattlemapStore'
import rawCatalog from './maps/hells-vengeance-catalog.json'

export type HellsVengeanceBookId = 1 | 2 | 3

export interface HellsVengeanceEnemyPreset {
  type: 'enemy'
  name: string
  label: string
  color: MapToken['color']
  col: number
  row: number
  size: MapToken['size']
  facingDeg: MapToken['facingDeg']
  maxHp: number
  currentHp: number
  isHidden: boolean
}

export interface HellsVengeanceMapPreset {
  id: string
  book: HellsVengeanceBookId
  code: string
  name: string
  subtitle: string
  imagePath: string
  imageWidth: number
  imageHeight: number
  grid: GridConfig
  partySpawn: { col: number; row: number }
  walls: MapWallSegment[]
  enemies: HellsVengeanceEnemyPreset[]
}

export interface HellsVengeanceBookMeta {
  id: HellsVengeanceBookId
  shortLabel: string
  title: string
  levelRange: string
}

export const HELLS_VENGEANCE_BOOKS: readonly HellsVengeanceBookMeta[] = [
  {
    id: 1,
    shortLabel: 'Libro 1',
    title: 'The Hellfire Compact (#103)',
    levelRange: 'Liv. 1–3',
  },
  {
    id: 2,
    shortLabel: 'Libro 2',
    title: 'Wrath of Thrune (#104)',
    levelRange: 'Liv. 4–6',
  },
  {
    id: 3,
    shortLabel: 'Libro 3',
    title: 'The Inferno Gate (#105)',
    levelRange: 'Liv. 7–9',
  },
] as const

export const HELLS_VENGEANCE_MAPS: readonly HellsVengeanceMapPreset[] =
  rawCatalog as HellsVengeanceMapPreset[]

export function getMapsByBook(book: HellsVengeanceBookId): HellsVengeanceMapPreset[] {
  return HELLS_VENGEANCE_MAPS.filter((m) => m.book === book)
}

export function findPresetByMapName(name: string): HellsVengeanceMapPreset | undefined {
  return HELLS_VENGEANCE_MAPS.find((m) => m.name === name)
}

export function buildCreateMapInputFromPreset(
  preset: HellsVengeanceMapPreset,
  options: { includeEnemies?: boolean; setActive?: boolean } = {}
): CreateMapInput {
  const { includeEnemies = true, setActive = false } = options
  const tokens: MapToken[] = includeEnemies
    ? preset.enemies.map((e, idx) => ({
        id: `enemy_${preset.id}_${idx + 1}_${nanoid(4)}`,
        type: 'enemy',
        name: e.name,
        label: e.label,
        color: e.color,
        col: e.col,
        row: e.row,
        size: e.size,
        facingDeg: e.facingDeg,
        maxHp: e.maxHp,
        currentHp: e.currentHp,
        isHidden: e.isHidden,
      }))
    : []

  return {
    name: preset.name,
    imageData: preset.imagePath,
    imageWidth: preset.imageWidth,
    imageHeight: preset.imageHeight,
    grid: { ...preset.grid },
    walls: preset.walls.map((w) => ({ ...w })),
    tokens,
    setActive,
  }
}
