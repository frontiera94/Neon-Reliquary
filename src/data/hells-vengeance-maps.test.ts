import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  HELLS_VENGEANCE_BOOKS,
  HELLS_VENGEANCE_MAPS,
  buildCreateMapInputFromPreset,
  getMapsByBook,
} from './hells-vengeance-maps'

describe("Hell's Vengeance Books 1-3 Map Catalog", () => {
  it('contains complete maps across Books 1, 2, and 3 with valid WebP assets', () => {
    expect(HELLS_VENGEANCE_BOOKS).toHaveLength(3)
    expect(getMapsByBook(1).length).toBeGreaterThanOrEqual(14)
    expect(getMapsByBook(2).length).toBeGreaterThanOrEqual(12)
    expect(getMapsByBook(3).length).toBeGreaterThanOrEqual(17)
    expect(HELLS_VENGEANCE_MAPS).toHaveLength(43)

    const seenIds = new Set<string>()
    for (const preset of HELLS_VENGEANCE_MAPS) {
      expect(seenIds.has(preset.id)).toBe(false)
      seenIds.add(preset.id)

      expect(preset.grid.cols).toBeGreaterThanOrEqual(4)
      expect(preset.grid.cols).toBeLessThanOrEqual(80)
      expect(preset.grid.rows).toBeGreaterThanOrEqual(4)
      expect(preset.grid.rows).toBeLessThanOrEqual(80)

      expect(preset.partySpawn.col).toBeGreaterThanOrEqual(0)
      expect(preset.partySpawn.col).toBeLessThan(preset.grid.cols)
      expect(preset.partySpawn.row).toBeGreaterThanOrEqual(0)
      expect(preset.partySpawn.row).toBeLessThan(preset.grid.rows)

      const diskPath = path.join(process.cwd(), 'public', preset.imagePath.replace(/^\//, ''))
      expect(fs.existsSync(diskPath), `Missing WebP file: ${diskPath}`).toBe(true)

      for (const e of preset.enemies) {
        expect(e.maxHp).toBeGreaterThanOrEqual(1)
        expect(e.col).toBeGreaterThanOrEqual(0)
        expect(e.col + e.size).toBeLessThanOrEqual(preset.grid.cols)
        expect(e.row).toBeGreaterThanOrEqual(0)
        expect(e.row + e.size).toBeLessThanOrEqual(preset.grid.rows)
      }
    }
  })

  it('builds CreateMapInput with or without PF1e enemy tokens', () => {
    const tannery = HELLS_VENGEANCE_MAPS.find((m) => m.id === 'hv-b1-tannery')!
    expect(tannery).toBeDefined()

    const withEnemies = buildCreateMapInputFromPreset(tannery, {
      includeEnemies: true,
      setActive: true,
    })
    expect(withEnemies.imageData).toBe('/maps/hells-vengeance/b1-tannery.webp')
    expect(withEnemies.tokens?.length).toBe(tannery.enemies.length)
    expect(withEnemies.walls?.length).toBeGreaterThan(0)
    expect(withEnemies.setActive).toBe(true)

    const empty = buildCreateMapInputFromPreset(tannery, {
      includeEnemies: false,
      setActive: false,
    })
    expect(empty.tokens).toHaveLength(0)
    expect(empty.setActive).toBe(false)
  })
})
