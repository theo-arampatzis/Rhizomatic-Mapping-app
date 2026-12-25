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
  const forward = horizontal ? b.x + b.w / 2 >= a.x + a.w / 2 : b.y + b.h / 2 >= a.y + a.h / 2
  const range = (start: number, len: number, r: number, tabs = 0) => {
    const inset = Math.min(Math.max(24, r * 0.8), len * 0.35)
    const end = start + len - inset
    return [Math.min(end, start + Math.max(inset, tabs && tabs + 8)), end] as const
  }
  // Marker tabs would hide a link's end, so anchor beside them.
  const [aLo, aHi] = range(aStart, aLen, a.r, horizontal ? 0 : forward ? a.tabsBottom : a.tabsTop)
  const [bLo, bHi] = range(bStart, bLen, b.r, horizontal ? 0 : forward ? b.tabsTop : b.tabsBottom)
  // Where the two sides overlap, any shared point is closest: take the middle.
  const lo = Math.max(aLo, bLo), hi = Math.min(aHi, bHi)
  const shared = (lo + hi) / 2
  const pa = clamp((lo <= hi ? shared : clamp(shared, aLo, aHi)) + lane * LANE_GAP, aLo, aHi)
  const pb = clamp((lo <= hi ? shared : clamp(shared, bLo, bHi)) + lane * LANE_GAP, bLo, bHi)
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

/** Slide a chosen anchor sideways if marker tabs have since covered it. */
function clearOfTabs(b: Box, pin: Pin): Pin {
  const tabs = pin.side === 'top' ? b.tabsTop : pin.side === 'bottom' ? b.tabsBottom : 0
  return tabs && pin.t * b.w < tabs + 6 ? { side: pin.side, t: Math.min(0.96, (tabs + 6) / b.w) } : pin
}

export function routeLink(a: Box, b: Box, fromPin?: Pin, toPin?: Pin, lane = 0): Curve {
  const [autoA, autoB] = autoPins(a, b, lane)
  const pa = fromPin ? clearOfTabs(a, fromPin) : autoA, pb = toPin ? clearOfTabs(b, toPin) : autoB
  return curveBetween(pinPoint(a, pa), NORMAL[pa.side], pinPoint(b, pb), NORMAL[pb.side])
}

/** A link still being drawn, from a box to the pointer. */
export function routeToPoint(a: Box, p: Point, pin?: Pin): Curve {
  const from = pin ? clearOfTabs(a, pin) : autoPins(a, { x: p.x, y: p.y, w: 0, h: 0, r: 0 })[0]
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

const sub = (p: Point, q: Point) => ({ x: p.x - q.x, y: p.y - q.y })
const mix = (p: Point, q: Point, t: number) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t })

/** The part of a curve between two positions along it. */
export function slice(c: Curve, t0: number, t1: number): Curve {
  const cut = ({ a, c1, c2, b }: Curve, t: number): [Curve, Curve] => {
    const p = mix(a, c1, t), q = mix(c1, c2, t), r = mix(c2, b, t)
    const pq = mix(p, q, t), qr = mix(q, r, t), m = mix(pq, qr, t)
    return [{ a, c1: p, c2: pq, b: m }, { a: m, c1: qr, c2: r, b }]
  }
  const head = t1 >= 1 ? c : cut(c, t1)[0]
  return t0 <= 0 ? head : cut(head, t0 / t1)[1]
}

/** The closest position on a curve to a point, and how far away it is. */
export function nearestOnCurve(c: Curve, p: Point): { t: number; distance: number } {
  let best = { t: 0, distance: Infinity }
  const steps = 32
  let prev = c.a
  for (let i = 1; i <= steps; i++) {
    const next = curvePoint(c, i / steps)
    const d = sub(next, prev), rel = sub(p, prev)
    const k = clamp((rel.x * d.x + rel.y * d.y) / (d.x * d.x + d.y * d.y || 1), 0, 1)
    const q = mix(prev, next, k)
    const distance = Math.hypot(q.x - p.x, q.y - p.y)
    if (distance < best.distance) best = { t: (i - 1 + k) / steps, distance }
    prev = next
  }
  return best
}

/** The position whose straight distance from one end of the curve is `length`. */
function insetT(c: Curve, length: number, fromEnd: boolean) {
  const tip = fromEnd ? c.b : c.a
  const distance = (k: number) => { const p = curvePoint(c, fromEnd ? 1 - k : k); return Math.hypot(p.x - tip.x, p.y - tip.y) }
  let near = 0, far = 0
  while (far < 0.5 && distance(far) < length) { near = far; far += 0.02 }
  for (let i = 0; i < 12; i++) { const mid = (near + far) / 2; if (distance(mid) < length) near = mid; else far = mid }
  return fromEnd ? 1 - far : far
}

/** Everything needed to draw one link: line parts, arrowheads, and its label's place. */
export interface LinkShape { path: string; lines: string; heads: string; middle: Point }

export function shapeLink(c: Curve, arrows: { start: boolean; end: boolean }, width: number, labelBox: { w: number; h: number } | null): LinkShape {
  // An open arrowhead: two arms at 45 degrees, and a short solid shaft, so that
  // the head stays attached when the line itself is dashed.
  const arm = 4 + width * 2.2
  const heads: string[] = []
  const head = (tip: Point, back: Point) => {
    const d = Math.hypot(tip.x - back.x, tip.y - back.y) || 1
    const ux = (tip.x - back.x) / d, uy = (tip.y - back.y) / d
    // The sharp corner reaches past the point where the arms meet.
    const x = tip.x - ux * width * 0.71, y = tip.y - uy * width * 0.71
    heads.push(`M${x - ux * arm - uy * arm} ${y - uy * arm + ux * arm}L${x} ${y}L${x - ux * arm + uy * arm} ${y - uy * arm - ux * arm}M${back.x} ${back.y}L${x} ${y}`)
  }
  let t0 = 0, t1 = 1
  if (arrows.start) { t0 = insetT(c, arm, false); head(c.a, curvePoint(c, t0)) }
  if (arrows.end) { t1 = insetT(c, arm, true); head(c.b, curvePoint(c, t1)) }

  const middle = curvePoint(c, 0.5)
  let lines: string
  if (labelBox) {
    // The line breaks where it would pass behind the label.
    const area = { x: middle.x - labelBox.w / 2, y: middle.y - labelBox.h / 2, w: labelBox.w, h: labelBox.h, r: 0 }
    let from = 0.5, to = 0.5
    while (from > t0 && contains(area, curvePoint(c, from))) from -= 0.005
    while (to < t1 && contains(area, curvePoint(c, to))) to += 0.005
    lines = (from > t0 ? curvePath(slice(c, t0, from)) : '') + (to < t1 ? curvePath(slice(c, to, t1)) : '')
  } else lines = curvePath(slice(c, t0, t1))
  return { path: curvePath(c), lines, heads: heads.join(''), middle }
}
