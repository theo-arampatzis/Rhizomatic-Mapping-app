import type { Box, Pin, Point, Side } from '../model/types'

const NORMAL: Record<Side, Point> = {
  left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 },
}
const LANE_GAP = 16

export interface Curve { a: Point; c1: Point; c2: Point; b: Point }

const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)))

export function contains(b: Box, p: Point, margin = 0) {
  return p.x >= b.x - margin && p.x <= b.x + b.w + margin && p.y >= b.y - margin && p.y <= b.y + b.h + margin
}

/** The point on a box's outline for a pin, following rounded corners. */
export function pinPoint(b: Box, { side, t }: Pin): Point {
  const across = side === 'top' || side === 'bottom'
  const length = across ? b.w : b.h
  const along = t * length
  const intoCorner = Math.max(0, b.r - along, along - (length - b.r))
  const inset = b.r - Math.sqrt(Math.max(0, b.r * b.r - intoCorner * intoCorner))
  if (side === 'left') return { x: b.x + inset, y: b.y + along }
  if (side === 'right') return { x: b.x + b.w - inset, y: b.y + along }
  if (side === 'top') return { x: b.x + along, y: b.y + inset }
  return { x: b.x + along, y: b.y + b.h - inset }
}

/** The pin nearest to a point that was dropped on or near a border. */
export function nearestPin(b: Box, p: Point): Pin {
  const u = clamp((p.x - b.x) / b.w, 0, 1)
  const v = clamp((p.y - b.y) / b.h, 0, 1)
  const options: [number, Pin][] = [
    [Math.abs(p.x - b.x), { side: 'left', t: v }],
    [Math.abs(p.x - b.x - b.w), { side: 'right', t: v }],
    [Math.abs(p.y - b.y), { side: 'top', t: u }],
    [Math.abs(p.y - b.y - b.h), { side: 'bottom', t: u }],
  ]
  return options.reduce((best, o) => (o[0] < best[0] ? o : best))[1]
}

/** Pin a drop that landed near the border. Deeper inside, there is no exact point to keep. */
export function pinForDrop(b: Box, p: Point, tolerance: number): Pin | undefined {
  const pin = nearestPin(b, p)
  const q = pinPoint(b, pin)
  return Math.hypot(q.x - p.x, q.y - p.y) <= tolerance ? pin : undefined
}

/**
 * Choose the facing sides of two boxes and the closest points on them.
 * Anchors keep clear of the corners, where a link would seem detached.
 * `lane` spreads several links between the same two nodes.
 */
export function autoPins(a: Box, b: Box, lane = 0): [Pin, Pin] {
  const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w))
  const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h))
  const horizontal = gapX >= gapY
  const [aStart, aLen, bStart, bLen] = horizontal ? [a.y, a.h, b.y, b.h] : [a.x, a.w, b.x, b.w]
  const range = (start: number, len: number, r: number) => {
    const inset = Math.min(Math.max(24, r * 0.8), len * 0.35)
    return [start + inset, start + len - inset] as const
  }
  const [aLo, aHi] = range(aStart, aLen, a.r)
  const [bLo, bHi] = range(bStart, bLen, b.r)
  // Where the two sides overlap, any shared point is closest: take the middle.
  const lo = Math.max(aLo, bLo), hi = Math.min(aHi, bHi)
  const shared = (lo + hi) / 2
  const pa = clamp((lo <= hi ? shared : clamp(shared, aLo, aHi)) + lane * LANE_GAP, aLo, aHi)
  const pb = clamp((lo <= hi ? shared : clamp(shared, bLo, bHi)) + lane * LANE_GAP, bLo, bHi)
  const forward = horizontal ? b.x + b.w / 2 >= a.x + a.w / 2 : b.y + b.h / 2 >= a.y + a.h / 2
  const [sa, sb]: [Side, Side] = horizontal
    ? forward ? ['right', 'left'] : ['left', 'right']
    : forward ? ['bottom', 'top'] : ['top', 'bottom']
  return [{ side: sa, t: (pa - aStart) / aLen }, { side: sb, t: (pb - bStart) / bLen }]
}

/**
 * A curve that leaves and enters at right angles to the borders. Handles never
 * reach past the other end, so an automatically anchored curve stays in the gap
 * between its two nodes and cannot cross them.
 */
export function curveBetween(a: Point, na: Point, b: Point, nb: Point | null): Curve {
  const dx = b.x - a.x, dy = b.y - a.y
  const reach = clamp(Math.hypot(dx, dy) * 0.45, 16, 220)
  const handle = (ahead: number) => (ahead > 0 ? Math.min(reach, ahead) : reach)
  const ha = handle(dx * na.x + dy * na.y)
  const c1 = { x: a.x + na.x * ha, y: a.y + na.y * ha }
  if (!nb) return { a, c1, c2: b, b }
  const hb = handle(-dx * nb.x - dy * nb.y)
  return { a, c1, c2: { x: b.x + nb.x * hb, y: b.y + nb.y * hb }, b }
}

export function routeLink(a: Box, b: Box, fromPin?: Pin, toPin?: Pin, lane = 0): Curve {
  const [autoA, autoB] = autoPins(a, b, lane)
  const pa = fromPin ?? autoA, pb = toPin ?? autoB
  return curveBetween(pinPoint(a, pa), NORMAL[pa.side], pinPoint(b, pb), NORMAL[pb.side])
}

/** A link still being drawn, from a box to the pointer. */
export function routeToPoint(a: Box, p: Point, pin?: Pin): Curve {
  const from = pin ?? autoPins(a, { x: p.x, y: p.y, w: 0, h: 0, r: 0 })[0]
  return curveBetween(pinPoint(a, from), NORMAL[from.side], p, null)
}

export const curvePath = ({ a, c1, c2, b }: Curve) =>
  `M${a.x} ${a.y}C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y}`

export function curvePoint({ a, c1, c2, b }: Curve, t: number): Point {
  const s = 1 - t
  const f = (k: 'x' | 'y') => s * s * s * a[k] + 3 * s * s * t * c1[k] + 3 * s * t * t * c2[k] + t * t * t * b[k]
  return { x: f('x'), y: f('y') }
}

/** Does a selection rectangle touch the curve? */
export function curveTouches(c: Curve, area: Box) {
  for (let i = 0; i <= 24; i++) if (contains(area, curvePoint(c, i / 24))) return true
  return false
}
