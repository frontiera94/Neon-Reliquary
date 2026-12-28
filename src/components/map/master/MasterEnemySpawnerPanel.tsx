import type React from 'react'
import { useState } from 'react'
import type { MapToken, TokenAccentColor, TokenSizeCells } from '../../../types/map'
import { useTranslation } from '../../../i18n'

const ENEMY_COLORS: readonly TokenAccentColor[] = [
  'crimson',
  'violet',
  'amber',
  'magenta',
  'emerald',
  'cyan',
]

interface MasterEnemySpawnerPanelProps {
  tokens: MapToken[]
  selectedTokenId: string | null
  enemyName: string
  enemySize: TokenSizeCells
  enemyHp: number
  enemyColor: TokenAccentColor
  enemyHidden: boolean
  onEnemyNameChange: (value: string) => void
  onEnemySizeChange: (size: TokenSizeCells) => void
  onEnemyHpChange: (hp: number) => void
  onEnemyColorChange: (color: TokenAccentColor) => void
  onEnemyHiddenChange: (hidden: boolean) => void
  onAddEnemy: (e: React.FormEvent) => void
  onSelectToken: (tokenId: string) => void
  onDuplicateEnemy: (tok: MapToken) => void
  onRemoveToken: (tokenId: string) => void
  onAdjustEnemyHp: (tokenId: string, delta: number) => void
  onSetEnemyHp: (tokenId: string, hp: number) => void
  onToggleEnemyHidden: (tokenId: string) => void
}

export function MasterEnemySpawnerPanel({
  tokens,
  selectedTokenId,
  enemyName,
  enemySize,
  enemyHp,
  enemyColor,
  enemyHidden,
  onEnemyNameChange,
  onEnemySizeChange,
  onEnemyHpChange,
  onEnemyColorChange,
  onEnemyHiddenChange,
  onAddEnemy,
  onSelectToken,
  onDuplicateEnemy,
  onRemoveToken,
  onAdjustEnemyHp,
  onSetEnemyHp,
  onToggleEnemyHidden,
}: MasterEnemySpawnerPanelProps) {
  const { t } = useTranslation()
  const [customHpInputs, setCustomHpInputs] = useState<Record<string, string>>({})

  return (
    <section className="rounded-2xl bg-surface-container/85 backdrop-blur-md border border-white/10 p-4 space-y-3">
      <h2 className="font-headline text-xs font-bold uppercase tracking-widest text-error">
        {t('battlemap.enemiesSection')}
      </h2>

      <form onSubmit={onAddEnemy} className="space-y-2">
        <input
          type="text"
          aria-label={t('battlemap.enemyNamePlaceholder')}
          value={enemyName}
          onChange={(e) => onEnemyNameChange(e.target.value)}
          placeholder={t('battlemap.enemyNamePlaceholder')}
          data-testid="enemy-name-input"
          className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-1.5 text-xs text-on-surface placeholder:text-tertiary/50"
        />

        <div className="grid grid-cols-2 gap-2">
          <select
            value={enemySize}
            onChange={(e) => onEnemySizeChange(Number(e.target.value) as TokenSizeCells)}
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
            onChange={(e) => onEnemyHpChange(Math.max(1, Number(e.target.value) || 1))}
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
                onClick={() => onEnemyColorChange(col)}
                aria-label={`Color ${col}`}
                aria-pressed={enemyColor === col}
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
              onChange={(e) => onEnemyHiddenChange(e.target.checked)}
              data-testid="enemy-hidden-checkbox"
            />
            <span>{t('battlemap.stealthHidden')}</span>
          </label>
        </div>

        <button
          type="submit"
          data-testid="add-enemy-btn"
          className="w-full py-1.5 px-3 rounded-xl bg-error/20 border border-error/45 text-error font-label text-xs font-bold uppercase tracking-wider hover:bg-error/30 transition-colors cursor-pointer"
        >
          + {t('battlemap.addEnemy')}
        </button>
      </form>

      {/* Token Roster Management */}
      <div className="pt-2 border-t border-white/10 space-y-2 max-h-64 overflow-y-auto">
        {tokens.map((tok) => {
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
                  onClick={() => onSelectToken(tok.id)}
                  className="font-bold text-left truncate text-on-surface hover:text-primary transition-colors cursor-pointer"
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
                      onClick={() => onDuplicateEnemy(tok)}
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
                    onClick={() => onRemoveToken(tok.id)}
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
                        onClick={() => onAdjustEnemyHp(tok.id, -5)}
                        className="px-1.5 py-0.5 rounded bg-error/20 text-error hover:bg-error/30 transition-colors cursor-pointer"
                      >
                        -5
                      </button>
                      <button
                        type="button"
                        data-testid={`enemy-hp-minus1-${tok.id}`}
                        onClick={() => onAdjustEnemyHp(tok.id, -1)}
                        className="px-1.5 py-0.5 rounded bg-error/15 text-error hover:bg-error/25 transition-colors cursor-pointer"
                      >
                        -1
                      </button>
                      <span className="px-1 text-on-surface">
                        {tok.currentHp ?? 0}/{tok.maxHp ?? 0}
                      </span>
                      <button
                        type="button"
                        data-testid={`enemy-hp-plus1-${tok.id}`}
                        onClick={() => onAdjustEnemyHp(tok.id, 1)}
                        className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 cursor-pointer"
                      >
                        +1
                      </button>
                      <button
                        type="button"
                        data-testid={`enemy-hp-plus5-${tok.id}`}
                        onClick={() => onAdjustEnemyHp(tok.id, 5)}
                        className="px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-200 cursor-pointer"
                      >
                        +5
                      </button>
                    </div>

                    <button
                      type="button"
                      data-testid={`toggle-stealth-${tok.id}`}
                      onClick={() => onToggleEnemyHidden(tok.id)}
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
                      aria-label={t('battlemap.enemyDamagePlaceholder')}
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
                          onAdjustEnemyHp(tok.id, -amt)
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
                          onAdjustEnemyHp(tok.id, amt)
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
                      onClick={() => onSetEnemyHp(tok.id, 0)}
                      className="ml-auto px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-tertiary hover:text-error text-[10px] font-bold uppercase transition-colors cursor-pointer"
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
  )
}
