import type React from 'react'
import { useState } from 'react'
import type { FullCharacter } from '../../../store/useCharacterStore'
import type { MapWallSegment, TacticalMapState, TacticalMapSummary } from '../../../types/map'
import {
  HELLS_VENGEANCE_BOOKS,
  type HellsVengeanceBookId,
  type HellsVengeanceMapPreset,
} from '../../../data/hells-vengeance-maps'
import { useTranslation } from '../../../i18n'

interface MasterMapLibrarySidebarProps {
  library: TacticalMapSummary[]
  masterMap: TacticalMapState | null
  characters: FullCharacter[]
  doorsList: MapWallSegment[]
  newMapName: string
  selectedHvBook: HellsVengeanceBookId
  includeHvEnemies: boolean
  importingHvBook: boolean
  hvBookMaps: HellsVengeanceMapPreset[]
  libraryNameSet: Set<string>
  onNewMapNameChange: (value: string) => void
  onCreateMap: (e: React.FormEvent) => void
  onLoadMasterMap: (mapId: string) => void
  onSetActiveMap: (mapId: string) => void
  onDeleteMap: (mapId: string) => void
  onSelectHvBook: (bookId: HellsVengeanceBookId) => void
  onIncludeHvEnemiesChange: (value: boolean) => void
  onImportHvBook: (bookId: HellsVengeanceBookId) => void
  onLoadHvPreset: (preset: HellsVengeanceMapPreset) => void
  onDeployParty: () => void
  onDeployCharacter: (charId: string) => void
  onRemoveToken: (tokenId: string) => void
  onDeployCompanion: (ownerCharId: string, compId: string, name: string, maxHp: number) => void
  onHighlightWall: (wallId: string | null) => void
  onToggleDoor: (wallId: string) => void
}

export function MasterMapLibrarySidebar({
  library,
  masterMap,
  characters,
  doorsList,
  newMapName,
  selectedHvBook,
  includeHvEnemies,
  importingHvBook,
  hvBookMaps,
  libraryNameSet,
  onNewMapNameChange,
  onCreateMap,
  onLoadMasterMap,
  onSetActiveMap,
  onDeleteMap,
  onSelectHvBook,
  onIncludeHvEnemiesChange,
  onImportHvBook,
  onLoadHvPreset,
  onDeployParty,
  onDeployCharacter,
  onRemoveToken,
  onDeployCompanion,
  onHighlightWall,
  onToggleDoor,
}: MasterMapLibrarySidebarProps) {
  const { t } = useTranslation()
  const [confirmDeleteMapId, setConfirmDeleteMapId] = useState<string | null>(null)

  return (
    <aside className="space-y-4">
      {/* Map Library Card */}
      <section className="rounded-2xl bg-surface-container/85 backdrop-blur-md border border-white/10 p-4 space-y-3">
        <h2 className="font-headline text-xs font-bold uppercase tracking-widest text-secondary">
          {t('battlemap.libraryTitle')}
        </h2>

        <form onSubmit={onCreateMap} className="flex gap-1.5">
          <input
            type="text"
            aria-label={t('battlemap.mapNamePlaceholder')}
            value={newMapName}
            onChange={(e) => onNewMapNameChange(e.target.value)}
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
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs transition-colors ${
                  isEditing
                    ? 'bg-primary/15 border-primary/40 text-on-surface'
                    : 'bg-surface-container-high/40 border-white/5 text-tertiary hover:text-on-surface'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onLoadMasterMap(item.id)}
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
                      onClick={() => onSetActiveMap(item.id)}
                      title={t('battlemap.broadcastActive')}
                      className="px-1.5 py-0.5 rounded bg-primary/15 text-primary text-[10px] font-bold hover:bg-primary/25 transition-colors cursor-pointer"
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
                          onDeleteMap(item.id)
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
            onClick={() => onImportHvBook(selectedHvBook)}
            className="px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold uppercase tracking-wider hover:bg-amber-500/25 transition-colors disabled:opacity-50 cursor-pointer"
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
                onClick={() => onSelectHvBook(book.id)}
                title={`${book.title} (${book.levelRange})`}
                className={`py-1.5 px-1.5 rounded-lg text-[11px] font-bold uppercase border transition-colors cursor-pointer ${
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
            onChange={(e) => onIncludeHvEnemiesChange(e.target.checked)}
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
                    {preset.grid.cols}×{preset.grid.rows} ·{' '}
                    {t('battlemap.wallsCount', { count: preset.walls.length })} ·{' '}
                    {t('battlemap.enemiesCount', { count: preset.enemies.length })}
                  </div>
                </div>
                <button
                  type="button"
                  data-testid={`hv-load-${preset.id}`}
                  onClick={() => onLoadHvPreset(preset)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold uppercase flex-shrink-0 border transition-colors cursor-pointer ${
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
            onClick={onDeployParty}
            className="w-full py-2 px-3 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-xs font-bold uppercase tracking-wider hover:bg-primary/25 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-sm">groups</span>
            <span>{t('battlemap.deployParty')}</span>
          </button>

          {/* Individual PC deploy / remove toggles */}
          <div className="space-y-1">
            {characters.map((c) => {
              const existingTok = masterMap.tokens.find(
                (tok) => tok.type === 'pc' && tok.characterId === c.id
              )
              const isDeployed = Boolean(existingTok)
              return (
                <button
                  key={c.id}
                  type="button"
                  data-testid={isDeployed ? `remove-pc-${c.id}` : `deploy-pc-${c.id}`}
                  onClick={() => {
                    if (existingTok) {
                      onRemoveToken(existingTok.id)
                    } else {
                      onDeployCharacter(c.id)
                    }
                  }}
                  aria-pressed={isDeployed}
                  className={`w-full py-1.5 px-2.5 rounded-lg border text-[11px] transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                    isDeployed
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:bg-error/15 hover:border-error/40 hover:text-error'
                      : 'bg-surface-container-high/50 border-white/10 text-tertiary hover:text-white hover:border-primary/40'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                        isDeployed ? 'bg-emerald-400' : 'bg-white/20'
                      }`}
                    />
                    <span className="truncate font-medium">{c.name}</span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="material-symbols-outlined text-sm flex-shrink-0"
                  >
                    {isDeployed ? 'close' : 'add'}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Companion deploy / remove toggles */}
          <div className="space-y-1 pt-2 border-t border-white/10">
            {characters.flatMap((c) =>
              (c.companions ?? []).map((comp) => {
                const existingCompTok = masterMap.tokens.find(
                  (tok) =>
                    tok.type === 'companion' &&
                    tok.characterId === c.id &&
                    tok.companionId === comp.id
                )
                const isDeployed = Boolean(existingCompTok)
                return (
                  <button
                    key={`${c.id}-${comp.id}`}
                    type="button"
                    data-testid={
                      isDeployed
                        ? `remove-comp-${c.id}-${comp.id}`
                        : `deploy-comp-${c.id}-${comp.id}`
                    }
                    onClick={() => {
                      if (existingCompTok) {
                        onRemoveToken(existingCompTok.id)
                      } else {
                        onDeployCompanion(c.id, comp.id, comp.name, comp.maxHp)
                      }
                    }}
                    aria-pressed={isDeployed}
                    className={`w-full py-1.5 px-2.5 rounded-lg border text-[11px] transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      isDeployed
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:bg-error/15 hover:border-error/40 hover:text-error'
                        : 'bg-surface-container-high/50 border-white/10 text-tertiary hover:text-white hover:border-primary/40'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                          isDeployed ? 'bg-emerald-400' : 'bg-white/20'
                        }`}
                      />
                      <span className="truncate">{comp.name}</span>
                    </span>
                    <span className="flex items-center gap-1 flex-shrink-0">
                      <span className="text-[10px] opacity-70">{c.name}</span>
                      <span
                        aria-hidden="true"
                        className="material-symbols-outlined text-sm"
                      >
                        {isDeployed ? 'close' : 'add'}
                      </span>
                    </span>
                  </button>
                )
              })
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
                  onMouseEnter={() => onHighlightWall(d.id)}
                  onMouseLeave={() => onHighlightWall(null)}
                  onClick={() => onToggleDoor(d.id)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer ${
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
  )
}
