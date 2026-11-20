import holdsJson from './holds.json'

/**
 * Kilter Board Homewall — 10x12 Full Ride LED Kit
 * (product_size 25, layout 8, sets 26/27/28/29 in the Kilter database).
 */
export const BOARD = {
  name: 'Kilter Board Homewall 10x12 Full Ride LED Kit',
  layoutId: 8,
  productSizeId: 25,
  edgeLeft: -56,
  edgeRight: 56,
  edgeBottom: -12,
  edgeTop: 144,
  imageWidth: 1080,
  imageHeight: 1504,
} as const

export type HoldRole = 'start' | 'middle' | 'finish' | 'foot'

export const HOLD_ROLES: readonly HoldRole[] = ['start', 'middle', 'finish', 'foot']

/** Kilter placement_role ids (product 7 = Homewall) and the app's screen colours. */
export const ROLE_INFO: Record<HoldRole, { id: number; label: string; color: string }> = {
  start: { id: 42, label: 'Start', color: '#00DD00' },
  middle: { id: 43, label: 'Middle', color: '#00FFFF' },
  finish: { id: 44, label: 'Finish', color: '#FF00FF' },
  foot: { id: 45, label: 'Foot only', color: '#FFA500' },
}

const ROLE_BY_ID: Record<number, HoldRole> = { 42: 'start', 43: 'middle', 44: 'finish', 45: 'foot' }

export const SET_NAMES: Record<number, string> = {
  26: 'Mainline',
  27: 'Auxiliary',
  28: 'Mainline Kickboard',
  29: 'Auxiliary Kickboard',
}

export interface Hold {
  /** Kilter placement id — the number used in climb `frames` strings. */
  id: number
  /** String form of the placement, e.g. "p4131". */
  key: string
  holeId: number
  /** Hole name from the Kilter database. */
  name: string
  /** Board coordinates (Kilter units, origin bottom-centre). */
  x: number
  y: number
  setId: number
  setName: string
  /** Placement id of the left/right mirrored hold, if any. */
  mirroredId: number | null
  /** Pixel centre in the 1080x1504 board image. */
  cx: number
  cy: number
}

type RawHold = Omit<Hold, 'key' | 'setName' | 'cx' | 'cy'>

const xScale = BOARD.imageWidth / (BOARD.edgeRight - BOARD.edgeLeft)
const yScale = BOARD.imageHeight / (BOARD.edgeTop - BOARD.edgeBottom)

export const HOLDS: readonly Hold[] = (holdsJson as RawHold[]).map((h) => ({
  ...h,
  key: `p${h.id}`,
  setName: SET_NAMES[h.setId],
  cx: (h.x - BOARD.edgeLeft) * xScale,
  cy: BOARD.imageHeight - (h.y - BOARD.edgeBottom) * yScale,
}))

export const HOLDS_BY_ID: ReadonlyMap<number, Hold> = new Map(HOLDS.map((h) => [h.id, h]))

/** Selected holds: placement id -> role. */
export type HoldSelection = Readonly<Record<number, HoldRole>>

/** Serialise to the Kilter `frames` format, e.g. "p4131r42p4200r43". */
export function selectionToFrames(selection: HoldSelection): string {
  return Object.entries(selection)
    .map(([id, role]) => `p${id}r${ROLE_INFO[role].id}`)
    .join('')
}

/** Parse a Kilter `frames` string; placements not on this board are dropped. */
export function framesToSelection(frames: string): Record<number, HoldRole> {
  const out: Record<number, HoldRole> = {}
  for (const m of frames.matchAll(/p(\d+)r(\d+)/g)) {
    const id = Number(m[1])
    const role = ROLE_BY_ID[Number(m[2])]
    if (role && HOLDS_BY_ID.has(id)) out[id] = role
  }
  return out
}
