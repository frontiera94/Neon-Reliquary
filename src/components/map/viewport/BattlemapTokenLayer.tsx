import type React from 'react'
import type { EnemyHealthStatus, GridConfig, MapToken } from '../../../types/map'
import type { FullCharacter } from '../../../store/useCharacterStore'
import type { SessionState } from '../../../types/session'
import { computeEnemyHealthStatus } from '../../../lib/battlemap-engine'
import { getCharacterLore } from '../../../lib/character-lore'
import { CharacterEmblem } from '../../character/CharacterEmblem'
import { getConditionInfo, useTranslation } from '../../../i18n'
import {
  ACCENT_HEX,
  ENEMY_STATUS_STYLE,
  tryCapturePointer,
  type MasterMapTool,
  type TokenDragState,
} from './types'

interface BattlemapTokenLayerProps {
  renderedTokens: MapToken[]
  selectedTokenId: string | null
  activeTurnTokenId?: string | null
  dragState: TokenDragState | null
  cellPx: number
  grid: GridConfig
  characters: FullCharacter[]
  sessions: Record<string, SessionState>
  role: 'player' | 'master'
  masterTool: MasterMapTool
  effectivePingMode: boolean
  isWallDrawingMode: boolean
  isFogPaintingMode: boolean
  isRulerMode: boolean
  isAoEMode: boolean
  isCalibrateMode: boolean
  containerRef: React.RefObject<HTMLDivElement | null>
  onSelectToken: (tokenId: string | null) => void
  onStartTokenDrag: (drag: TokenDragState) => void
}

export function BattlemapTokenLayer({
  renderedTokens,
  selectedTokenId,
  activeTurnTokenId,
  dragState,
  cellPx,
  grid,
  characters,
  sessions,
  role,
  masterTool,
  effectivePingMode,
  isWallDrawingMode,
  isFogPaintingMode,
  isRulerMode,
  isAoEMode,
  isCalibrateMode,
  containerRef,
  onSelectToken,
  onStartTokenDrag,
}: BattlemapTokenLayerProps) {
  const { locale, t } = useTranslation()

  const canInteract =
    !isWallDrawingMode &&
    !isFogPaintingMode &&
    !isRulerMode &&
    !isAoEMode &&
    !isCalibrateMode &&
    (role === 'master' ? masterTool === 'select' : !effectivePingMode)

  return (
    <>
      {renderedTokens.map((tok) => {
        const isSelected = tok.id === selectedTokenId
        const isActiveTurn = activeTurnTokenId === tok.id
        const isDraggingThis = dragState?.active && dragState.tokenId === tok.id
        const sizePx = tok.size * cellPx
        const leftPx = grid.offsetX + tok.col * cellPx
        const topPx = grid.offsetY + tok.row * cellPx
        const accentHex = ACCENT_HEX[tok.color] ?? '#00f0ff'

        const linkedChar = tok.characterId
          ? characters.find((c) => c.id === tok.characterId)
          : undefined
        const linkedSession = tok.characterId ? sessions[tok.characterId] : undefined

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
        } else if (tok.type === 'companion' && tok.companionId) {
          const comp = linkedChar?.companions?.find((c) => c.id === tok.companionId)
          const compMax = comp?.maxHp ?? tok.maxHp ?? 15
          const compCur = linkedSession?.companionHp?.[tok.companionId] ?? compMax
          hpRatio = Math.max(0, Math.min(1, compCur / Math.max(1, compMax)))
          hpTitle = `${compCur}/${compMax} HP`
          conditionLabels = (linkedSession?.companionConditions?.[tok.companionId] ?? []).map(
            (c) => getConditionInfo(c, locale).name
          )
        } else if (tok.type === 'enemy') {
          conditionLabels = (tok.conditions ?? []).map((c) => getConditionInfo(c, locale).name)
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
              onStartTokenDrag({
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
              isActiveTurn
                ? 'ring-2 ring-amber-400 animate-pulse shadow-[0_0_22px_rgba(251,191,36,0.75)]'
                : isSelected
                  ? 'ring-2 ring-primary shadow-[0_0_20px_rgba(0,240,255,0.65)]'
                  : 'hover:brightness-110'
            }`}
          >
            {/* Token Circular Pog + HP Ring + Facing Indicator */}
            <div className="relative w-full h-full rounded-full bg-surface-container-low/95 border border-white/15 flex items-center justify-center overflow-visible">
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
                  className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full bg-error text-[10px] font-bold text-white leading-none shadow"
                >
                  !{conditionLabels.length}
                </span>
              )}

              {/* Active Turn Badge */}
              {isActiveTurn && (
                <span
                  data-testid={`token-turn-badge-${tok.id}`}
                  className="absolute -top-3 left-1/2 -translate-x-1/2 px-1 py-0.5 rounded bg-amber-400 text-[10px] font-black uppercase text-black leading-none shadow"
                >
                  ★
                </span>
              )}

              {/* Enemy Stealth Badge (Master only) */}
              {role === 'master' && tok.type === 'enemy' && tok.isHidden && (
                <span
                  data-testid={`token-hidden-badge-${tok.id}`}
                  className="absolute -top-1 -left-1 px-1 py-0.5 rounded bg-purple-600 text-[10px] font-bold uppercase text-white leading-none"
                >
                  INV
                </span>
              )}

              {/* Bottom Nameplate / Enemy Status */}
              <span className="absolute -bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap px-1.5 py-0.5 rounded bg-black/85 border border-white/10 text-[10px] font-label text-on-surface leading-none pointer-events-none">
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
    </>
  )
}
