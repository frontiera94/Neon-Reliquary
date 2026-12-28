import type React from 'react'
import type { GridConfig, MapPing, MapWallSegment } from '../../../types/map'
import { isWallVisibleToParty } from '../../../lib/battlemap-engine'
import { useTranslation } from '../../../i18n'
import {
  ACCENT_HEX,
  type AlliedVisionCone,
  type CalibrateBox,
  type MasterMapTool,
  type MovePreviewData,
  type PlayerMapTool,
  type RenderedTemplateItem,
  type RulerStatsData,
  type TokenDragState,
} from './types'

interface BattlemapSvgOverlayProps {
  stageWidth: number
  stageHeight: number
  gridPatternId: string
  grid: GridConfig
  cellPx: number
  gridWidthPx: number
  gridHeightPx: number
  role: 'player' | 'master'
  masterTool: MasterMapTool
  playerTool: PlayerMapTool
  effectivePingMode: boolean
  isFogPaintingMode: boolean
  isRulerMode: boolean
  isAoEMode: boolean
  isCalibrateMode: boolean
  isWallDrawingMode: boolean
  isPanning: boolean
  selectedTokenId: string | null
  highlightedWallId?: string | null
  reachablePath: string
  renderedTemplates: RenderedTemplateItem[]
  aoePreview: { path: string; hex: string } | null
  hoverCell: { col: number; row: number } | null
  alliedCones: AlliedVisionCone[]
  exploredFogPath: string
  unexploredFogPath: string
  fogPreviewPath: string
  movePreview: MovePreviewData | null
  dragState: TokenDragState | null
  walls: MapWallSegment[]
  exploredSet: Set<string>
  wallAnchor: { x: number; y: number } | null
  wallPreview: { x: number; y: number } | null
  rulerStats: RulerStatsData | null
  activePings: MapPing[]
  calBox: CalibrateBox | null
  onGridSurfaceClick: (e: React.MouseEvent<SVGRectElement>) => void
  onGridSurfacePointerDown: (e: React.PointerEvent<SVGRectElement>) => void
  onDeleteWall?: (wallId: string) => void
  onToggleDoor?: (wallId: string) => void
  onWallLayerClick: (e: React.MouseEvent<SVGRectElement>) => void
  onWallLayerMove: (e: React.MouseEvent<SVGRectElement>) => void
  onFinishWallChain: () => void
}

export function BattlemapSvgOverlay({
  stageWidth,
  stageHeight,
  gridPatternId,
  grid,
  cellPx,
  gridWidthPx,
  gridHeightPx,
  role,
  masterTool,
  playerTool,
  effectivePingMode,
  isFogPaintingMode,
  isRulerMode,
  isAoEMode,
  isCalibrateMode,
  isWallDrawingMode,
  isPanning,
  selectedTokenId,
  highlightedWallId,
  reachablePath,
  renderedTemplates,
  aoePreview,
  hoverCell,
  alliedCones,
  exploredFogPath,
  unexploredFogPath,
  fogPreviewPath,
  movePreview,
  dragState,
  walls,
  exploredSet,
  wallAnchor,
  wallPreview,
  rulerStats,
  activePings,
  calBox,
  onGridSurfaceClick,
  onGridSurfacePointerDown,
  onDeleteWall,
  onToggleDoor,
  onWallLayerClick,
  onWallLayerMove,
  onFinishWallChain,
}: BattlemapSvgOverlayProps) {
  const { t } = useTranslation()

  return (
    <svg
      width={stageWidth}
      height={stageHeight}
      viewBox={`0 0 ${stageWidth} ${stageHeight}`}
      className="absolute top-0 left-0 overflow-visible"
    >
      <defs>
        <pattern
          id={gridPatternId}
          width={cellPx}
          height={cellPx}
          patternUnits="userSpaceOnUse"
        >
          <path
            d={`M ${cellPx} 0 L 0 0 0 ${cellPx}`}
            fill="none"
            stroke={`rgba(255, 255, 255, ${grid.gridOpacity})`}
            strokeWidth={1}
          />
        </pattern>
      </defs>

      <g transform={`translate(${grid.offsetX}, ${grid.offsetY})`}>
        {/* 2A. Pattern-based Grid + Single Interactive Grid Surface */}
        <rect
          x={0}
          y={0}
          width={gridWidthPx}
          height={gridHeightPx}
          fill={`url(#${gridPatternId})`}
          stroke={`rgba(255, 255, 255, ${grid.gridOpacity})`}
          strokeWidth={1}
          pointerEvents="none"
        />

        {/* PF1e Reachable Movement Highlight (Single Path) */}
        {reachablePath && (
          <path
            data-testid="reachable-cells-layer"
            d={reachablePath}
            fill="rgba(0, 240, 255, 0.14)"
            stroke="rgba(0, 240, 255, 0.5)"
            strokeWidth={1.2}
            pointerEvents="none"
          />
        )}

        {/* Shared AoE Templates */}
        {renderedTemplates.map(({ tpl, path, hex }) => (
          <g key={tpl.id} data-testid={`aoe-template-${tpl.id}`} pointerEvents="none">
            <path
              d={path}
              fill={hex}
              fillOpacity={0.22}
              stroke={hex}
              strokeOpacity={0.7}
              strokeWidth={1.5}
            />
            {tpl.label && (
              <text
                x={(tpl.originCol + 0.5) * cellPx}
                y={(tpl.originRow + 0.5) * cellPx}
                textAnchor="middle"
                fill="#fff"
                fontSize={10}
                fontWeight="bold"
              >
                {tpl.label}
              </text>
            )}
          </g>
        ))}

        {/* Live AoE Placement Preview */}
        {aoePreview && aoePreview.path && (
          <path
            data-testid="aoe-preview-layer"
            d={aoePreview.path}
            fill={aoePreview.hex}
            fillOpacity={0.18}
            stroke={aoePreview.hex}
            strokeWidth={2}
            strokeDasharray="5 3"
            pointerEvents="none"
          />
        )}

        {/* Hover Cell Highlight */}
        {hoverCell && !isWallDrawingMode && !isCalibrateMode && (
          <rect
            x={hoverCell.col * cellPx}
            y={hoverCell.row * cellPx}
            width={cellPx}
            height={cellPx}
            fill="rgba(255, 255, 255, 0.06)"
            stroke="rgba(0, 240, 255, 0.4)"
            strokeWidth={1}
            pointerEvents="none"
          />
        )}

        {/* Single Grid Interaction Surface */}
        <rect
          data-testid="grid-interaction-surface"
          x={0}
          y={0}
          width={gridWidthPx}
          height={gridHeightPx}
          fill="transparent"
          onClick={onGridSurfaceClick}
          onPointerDown={onGridSurfacePointerDown}
          className={
            isFogPaintingMode || isRulerMode || isAoEMode || isCalibrateMode
              ? 'cursor-crosshair'
              : isPanning
                ? 'cursor-grabbing'
                : 'cursor-pointer'
          }
        />

        {/* 2B. Smooth Vision Cone Glow Polygons */}
        {alliedCones.map(({ token, points }) => {
          const polyStr = points
            .map((p) => `${(p.x * cellPx).toFixed(1)},${(p.y * cellPx).toFixed(1)}`)
            .join(' ')
          const accent = ACCENT_HEX[token.color] ?? '#00f0ff'
          return (
            <polygon
              key={`cone-${token.id}`}
              data-testid={`vision-cone-${token.id}`}
              points={polyStr}
              fill={accent}
              fillOpacity={token.id === selectedTokenId ? 0.16 : 0.08}
              stroke={accent}
              strokeOpacity={token.id === selectedTokenId ? 0.55 : 0.25}
              strokeWidth={1.5}
              pointerEvents="none"
            />
          )
        })}

        {/* 2C. Fog of War Composite Paths (Explored Shroud + Unexplored Darkness) */}
        {exploredFogPath && (
          <path
            data-testid="fog-layer-explored"
            d={exploredFogPath}
            fill="#05050b"
            fillOpacity={role === 'master' ? 0.22 : 0.68}
            pointerEvents="none"
          />
        )}
        {unexploredFogPath && (
          <path
            data-testid="fog-layer-unexplored"
            d={unexploredFogPath}
            fill="#05050b"
            fillOpacity={role === 'master' ? 0.44 : 0.97}
            pointerEvents="none"
          />
        )}
        {fogPreviewPath && (
          <path
            data-testid="fog-brush-preview"
            d={fogPreviewPath}
            fill={
              masterTool === 'fogReveal' ? 'rgba(16, 185, 129, 0.32)' : 'rgba(255, 75, 96, 0.32)'
            }
            stroke={masterTool === 'fogReveal' ? '#10b981' : '#ff4b60'}
            strokeWidth={1.5}
            pointerEvents="none"
          />
        )}

        {/* Path Preview & Distance Badge */}
        {movePreview && (
          <g data-testid="move-path-preview" pointerEvents="none">
            <polyline
              points={movePreview.points}
              fill="none"
              stroke={movePreview.color}
              strokeWidth={2.5}
              strokeDasharray={movePreview.ok ? '7 5' : '4 4'}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <rect
              x={movePreview.labelX - 24}
              y={movePreview.labelY - 10}
              width={48}
              height={20}
              rx={6}
              fill="rgba(6, 6, 13, 0.9)"
              stroke={movePreview.color}
              strokeWidth={1.2}
            />
            <text
              x={movePreview.labelX}
              y={movePreview.labelY + 4}
              textAnchor="middle"
              fill={movePreview.color}
              fontSize={10}
              fontWeight="bold"
            >
              {movePreview.ok ? `${movePreview.distanceFeet} ft` : '✕'}
            </text>
          </g>
        )}

        {/* Token Drag Ghost Preview */}
        {dragState?.active && (
          <rect
            data-testid="token-drag-ghost"
            x={dragState.col * cellPx + 2}
            y={dragState.row * cellPx + 2}
            width={dragState.size * cellPx - 4}
            height={dragState.size * cellPx - 4}
            rx={dragState.size * cellPx * 0.5}
            fill={ACCENT_HEX[dragState.color] ?? '#00f0ff'}
            fillOpacity={0.18}
            stroke={ACCENT_HEX[dragState.color] ?? '#00f0ff'}
            strokeWidth={2.5}
            strokeDasharray="6 4"
            pointerEvents="none"
          />
        )}

        {/* 2D. Walls & Doors Layer */}
        {walls.map((seg) => {
          const isDoor = seg.kind === 'door'
          const isOpen = Boolean(seg.open)
          const isHighlighted = seg.id === highlightedWallId

          if (role === 'player' && !isWallVisibleToParty(seg, exploredSet)) {
            return null
          }

          const x1 = seg.x1 * cellPx
          const y1 = seg.y1 * cellPx
          const x2 = seg.x2 * cellPx
          const y2 = seg.y2 * cellPx

          const strokeColor = isDoor ? (isOpen ? '#10b981' : '#fbbf24') : '#d946ef'

          const canMasterInteract =
            role === 'master' &&
            (masterTool === 'eraseWall' || (masterTool === 'select' && isDoor))
          const canPlayerInteract =
            role === 'player' &&
            Boolean(grid.allowPlayerDoors) &&
            isDoor &&
            !effectivePingMode &&
            playerTool === 'move'

          return (
            <g key={seg.id}>
              {isHighlighted && (
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="#00f0ff"
                  strokeWidth={14}
                  strokeOpacity={0.45}
                  strokeLinecap="round"
                  pointerEvents="none"
                />
              )}
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={strokeColor}
                strokeWidth={isDoor ? 6 : 4}
                strokeDasharray={isDoor && isOpen ? '8 6' : undefined}
                strokeLinecap="round"
                pointerEvents="none"
              />
              {(canMasterInteract || canPlayerInteract) && (
                <line
                  data-testid={`wall-seg-${seg.id}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="transparent"
                  strokeWidth={18}
                  strokeLinecap="round"
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation()
                    if (role === 'master' && masterTool === 'eraseWall') {
                      onDeleteWall?.(seg.id)
                    } else if (isDoor) {
                      onToggleDoor?.(seg.id)
                    }
                  }}
                >
                  <title>
                    {role === 'master' && masterTool === 'eraseWall'
                      ? t('battlemap.toolEraseWall')
                      : isOpen
                        ? t('battlemap.doorOpen')
                        : t('battlemap.doorClosed')}
                  </title>
                </line>
              )}
            </g>
          )
        })}

        {/* 2E. Active Wall/Door Drawing Surface & Preview */}
        {isWallDrawingMode && (
          <>
            {wallAnchor && wallPreview && (
              <line
                x1={wallAnchor.x * cellPx}
                y1={wallAnchor.y * cellPx}
                x2={wallPreview.x * cellPx}
                y2={wallPreview.y * cellPx}
                stroke={masterTool === 'door' ? '#fbbf24' : '#00f0ff'}
                strokeWidth={4}
                strokeDasharray="6 4"
                pointerEvents="none"
              />
            )}
            <rect
              data-testid="wall-drawing-surface"
              x={0}
              y={0}
              width={gridWidthPx}
              height={gridHeightPx}
              fill="transparent"
              className="cursor-crosshair"
              onClick={onWallLayerClick}
              onMouseMove={onWallLayerMove}
              onDoubleClick={(e) => {
                e.stopPropagation()
                onFinishWallChain()
              }}
              onContextMenu={(e) => {
                if (wallAnchor) {
                  e.preventDefault()
                  onFinishWallChain()
                }
              }}
            />
          </>
        )}

        {/* 2F. PF1e Ruler Overlay */}
        {rulerStats && (
          <g data-testid="ruler-overlay" pointerEvents="none">
            <line
              x1={rulerStats.x1}
              y1={rulerStats.y1}
              x2={rulerStats.x2}
              y2={rulerStats.y2}
              stroke={rulerStats.los ? '#10b981' : '#ff4b60'}
              strokeWidth={2.5}
              strokeDasharray="6 4"
            />
            <circle cx={rulerStats.x1} cy={rulerStats.y1} r={4} fill="#00f0ff" />
            <circle
              cx={rulerStats.x2}
              cy={rulerStats.y2}
              r={4}
              fill={rulerStats.los ? '#10b981' : '#ff4b60'}
            />
            <rect
              x={rulerStats.mx - 48}
              y={rulerStats.my - 12}
              width={96}
              height={22}
              rx={6}
              fill="rgba(6, 6, 13, 0.92)"
              stroke={rulerStats.los ? '#10b981' : '#ff4b60'}
              strokeWidth={1.2}
            />
            <text
              x={rulerStats.mx}
              y={rulerStats.my + 3}
              textAnchor="middle"
              fill="#fff"
              fontSize={10}
              fontWeight="bold"
            >
              {t('battlemap.rulerDistance', { feet: rulerStats.feet })} ·{' '}
              {rulerStats.los ? '✓' : '✕'}
            </text>
          </g>
        )}

        {/* 2G. Shared Radar Pings with Animated Ripple */}
        {activePings.map((p) => {
          const cx = (p.col + 0.5) * cellPx
          const cy = (p.row + 0.5) * cellPx
          const pingHex =
            p.color === 'magenta' ? '#d946ef' : p.color === 'amber' ? '#fbbf24' : '#00f0ff'
          return (
            <g key={p.id} data-testid={`map-ping-${p.col}-${p.row}`} pointerEvents="none">
              <circle cx={cx} cy={cy} r={cellPx * 0.2} fill="none" stroke={pingHex} strokeWidth={2.5}>
                <animate
                  attributeName="r"
                  from={cellPx * 0.15}
                  to={cellPx * 0.95}
                  dur="1.4s"
                  repeatCount="indefinite"
                />
                <animate
                  attributeName="opacity"
                  from="0.95"
                  to="0"
                  dur="1.4s"
                  repeatCount="indefinite"
                />
              </circle>
              <circle
                cx={cx}
                cy={cy}
                r={cellPx * 0.42}
                fill="none"
                stroke={pingHex}
                strokeWidth={3}
              />
              <circle cx={cx} cy={cy} r={5} fill={pingHex} />
              <text
                x={cx}
                y={cy - cellPx * 0.52}
                textAnchor="middle"
                fill={pingHex}
                fontSize={11}
                fontWeight="bold"
              >
                {p.senderName}
              </text>
            </g>
          )
        })}
      </g>

      {/* 2H. Visual 3x3 Grid Calibration Overlay (stage pixels) */}
      {isCalibrateMode && calBox && (
        <g data-testid="calibrate-overlay" pointerEvents="none">
          <rect
            x={calBox.x}
            y={calBox.y}
            width={calBox.w}
            height={calBox.h}
            fill="rgba(0, 240, 255, 0.12)"
            stroke="#00f0ff"
            strokeWidth={2}
          />
          {[1, 2].map((i) => (
            <g key={i}>
              <line
                x1={calBox.x + (calBox.w * i) / 3}
                y1={calBox.y}
                x2={calBox.x + (calBox.w * i) / 3}
                y2={calBox.y + calBox.h}
                stroke="#00f0ff"
                strokeDasharray="4 4"
                strokeWidth={1.5}
              />
              <line
                x1={calBox.x}
                y1={calBox.y + (calBox.h * i) / 3}
                x2={calBox.x + calBox.w}
                y2={calBox.y + (calBox.h * i) / 3}
                stroke="#00f0ff"
                strokeDasharray="4 4"
                strokeWidth={1.5}
              />
            </g>
          ))}
        </g>
      )}
    </svg>
  )
}
