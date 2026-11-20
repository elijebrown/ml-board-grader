import { useState, type CSSProperties } from 'react'
import { BOARD, HOLDS, ROLE_INFO, type Hold, type HoldRole, type HoldSelection } from './board'
import mainlineImg from './images/70-v2.png'
import auxiliaryImg from './images/71-v3.png'
import mainlineKickImg from './images/72.png'
import auxiliaryKickImg from './images/73.png'

const LAYERS = [mainlineImg, auxiliaryImg, mainlineKickImg, auxiliaryKickImg]

const RING_RADIUS = 21
const HIT_RADIUS = 20

export interface KilterBoardProps {
  /** Highlighted holds: placement id -> role. Each gets a ring in its role colour. */
  selection?: HoldSelection
  /**
   * Called with the clicked hold. `hold.id` is the numeric Kilter placement id,
   * `hold.key` the string form ("p4131"). `role` is its current role, if highlighted.
   */
  onHoldClick?: (hold: Hold, role: HoldRole | undefined) => void
  onHoldHover?: (hold: Hold | null) => void
  /** Colour behind the (transparent) hold images. */
  background?: string
  className?: string
  style?: CSSProperties
}

export function KilterBoard({
  selection = {},
  onHoldClick,
  onHoldHover,
  background = '#16181d',
  className,
  style,
}: KilterBoardProps) {
  const [hoveredId, setHoveredId] = useState<number | null>(null)

  const setHover = (hold: Hold | null) => {
    setHoveredId(hold ? hold.id : null)
    onHoldHover?.(hold)
  }

  return (
    <svg
      viewBox={`0 0 ${BOARD.imageWidth} ${BOARD.imageHeight}`}
      className={className}
      style={{ display: 'block', width: '100%', height: 'auto', background, userSelect: 'none', ...style }}
      role="group"
      aria-label={BOARD.name}
    >
      {LAYERS.map((href) => (
        <image key={href} href={href} width={BOARD.imageWidth} height={BOARD.imageHeight} pointerEvents="none" />
      ))}

      {HOLDS.map((hold) => {
        const role = selection[hold.id]
        const hovered = hoveredId === hold.id
        return (
          <g key={hold.id}>
            {role && (
              <circle
                data-ring={role}
                cx={hold.cx}
                cy={hold.cy}
                r={RING_RADIUS}
                fill="none"
                stroke={ROLE_INFO[role].color}
                strokeWidth={5}
                pointerEvents="none"
              />
            )}
            {hovered && (
              <circle
                data-ring="hover"
                cx={hold.cx}
                cy={hold.cy}
                r={RING_RADIUS + (role ? 6 : 0)}
                fill="none"
                stroke="#9ca3af"
                strokeWidth={4}
                pointerEvents="none"
              />
            )}
            <circle
              data-hold={hold.key}
              cx={hold.cx}
              cy={hold.cy}
              r={HIT_RADIUS}
              fill="transparent"
              style={{ cursor: 'pointer', outline: 'none' }}
              tabIndex={0}
              role="button"
              aria-label={`Hold ${hold.key}${role ? `, ${ROLE_INFO[role].label}` : ''}`}
              aria-pressed={!!role}
              onPointerEnter={() => setHover(hold)}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(hold)}
              onBlur={() => setHover(null)}
              onClick={() => onHoldClick?.(hold, role)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onHoldClick?.(hold, role)
                }
              }}
            />
          </g>
        )
      })}
    </svg>
  )
}

export default KilterBoard
