import type { Snapshot } from '../model/mapDoc'
import type { Box, LinkData, NodeData, Pin, Point, Sticker } from '../model/types'
import { contains, curvePoint, nearestOnCurve, nearestPin, pinForDrop, pinPoint, routeLink, routeToPoint, type Curve } from './links'
import { layoutNode } from './text'

export type Curves = ReadonlyMap<string, Curve>
type Ordered = { z: number; id: string }

export const sorted = <T extends Ordered>(items: ReadonlyMap<string, T>) =>
  [...items.values()].sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1))

export const boxOf = (snap: Snapshot, node: NodeData): Box => layoutNode(node, snap.categories).box

/** Which of several links between the same two nodes each one is, centred on 0. */
function computeLanes(links: LinkData[]) {
  const groups = new Map<string, string[]>()
  for (const l of links) {
    if (l.to.kind === 'link') continue
    const key = l.from.id < l.to.id ? `${l.from.id} ${l.to.id}` : `${l.to.id} ${l.from.id}`
    const g = groups.get(key)
    if (g) g.push(l.id)
    else groups.set(key, [l.id])
  }
  const lanes = new Map<string, number>()
  for (const g of groups.values()) if (g.length > 1) g.forEach((id, i) => lanes.set(id, i - (g.length - 1) / 2))
  return lanes
}

let cache = new WeakMap<Snapshot, Curves>()
export const resetRouting = () => { cache = new WeakMap() }

/** The curve of every link. Links whose ends are missing are left out. */
export function routeAll(snap: Snapshot): Curves {
  let curves = cache.get(snap)
  if (!curves) cache.set(snap, (curves = route(snap)))
  return curves
}

export interface Shift { ids: ReadonlySet<string>; dx: number; dy: number }

/** The same while nodes are being dragged: only the links that follow them are recomputed. */
export function routeDragged(snap: Snapshot, shift: Shift): Curves {
  return route(snap, shift, routeAll(snap))
}

function route(snap: Snapshot, shift?: Shift, still?: Curves): Curves {
  const links = sorted(snap.links)
  const lanes = computeLanes(links)
  const done = new Map<string, Curve | null>()
  const box = (n: NodeData) => {
    const b = boxOf(snap, n)
    return shift?.ids.has(n.id) ? { ...b, x: b.x + shift.dx, y: b.y + shift.dy } : b
  }
  const visit = (l: LinkData): Curve | null => {
    const known = done.get(l.id)
    if (known !== undefined) return known
    done.set(l.id, null) // also ends any loop two people might create at once
    const a = l.from.kind === 'node' ? snap.nodes.get(l.from.id) : undefined
    let curve: Curve | null = null
    const target = l.to.kind === 'link' ? snap.links.get(l.to.id) : undefined
    const targetCurve = target ? visit(target) : null
    const b = l.to.kind === 'node' ? snap.nodes.get(l.to.id) : undefined
    const moved = !!shift && (shift.ids.has(l.from.id) || shift.ids.has(l.to.id))
    const follows = !!target && targetCurve !== still?.get(target.id)
    if (still && !moved && !follows) curve = still.get(l.id) ?? null
    else if (a && b) curve = routeLink(box(a), box(b), moved ? undefined : l.fromPin, moved ? undefined : l.toPin, lanes.get(l.id))
    else if (a && targetCurve && l.to.kind === 'link') {
      curve = routeToPoint(box(a), curvePoint(targetCurve, l.to.t), moved ? undefined : l.fromPin)
    }
    done.set(l.id, curve)
    return curve
  }
  for (const l of links) visit(l)
  const out = new Map<string, Curve>()
  for (const [id, c] of done) if (c) out.set(id, c)
  return out
}

export function stickerPoint(snap: Snapshot, curves: Curves, s: Sticker, shift?: Shift | null): Point | null {
  if (s.on.kind === 'link') {
    const c = curves.get(s.on.id)
    return c ? curvePoint(c, s.on.t) : null
  }
  const node = snap.nodes.get(s.on.id)
  if (!node) return null
  const p = pinPoint(boxOf(snap, node), s.pin ?? { side: 'top', t: 0.95 })
  return shift?.ids.has(node.id) ? { x: p.x + shift.dx, y: p.y + shift.dy } : p
}

// --- what is under a point ---------------------------------------------------

export function nodeAt(snap: Snapshot, p: Point, margin = 0): NodeData | undefined {
  let found: NodeData | undefined
  for (const n of snap.nodes.values()) {
    if (contains(boxOf(snap, n), p, margin) && (!found || n.z > found.z || (n.z === found.z && n.id > found.id))) found = n
  }
  return found
}

export function linkAt(snap: Snapshot, p: Point, tolerance: number, allowed: (id: string) => boolean = () => true) {
  let best: { id: string; t: number; distance: number } | undefined
  for (const [id, c] of routeAll(snap)) {
    if (!allowed(id)) continue
    const hit = nearestOnCurve(c, p)
    if (hit.distance <= tolerance && (!best || hit.distance < best.distance)) best = { id, ...hit }
  }
  return best
}

export function stickerAt(snap: Snapshot, p: Point, radius: number): Sticker | undefined {
  const curves = routeAll(snap)
  return sorted(snap.stickers).reverse().find((s) => {
    const q = stickerPoint(snap, curves, s)
    return q && Math.hypot(q.x - p.x, q.y - p.y) <= radius
  })
}

/** Where something dropped at `p` would attach: a node first, then a link. */
export function attachAt(snap: Snapshot, p: Point, zoom: number, opts: { snapToBorder?: boolean; links?: (id: string) => boolean } = {}) {
  const node = nodeAt(snap, p, 8 / zoom)
  if (node) {
    const box = boxOf(snap, node)
    const pin: Pin | undefined = opts.snapToBorder ? nearestPin(box, p) : pinForDrop(box, p, 12 / zoom)
    return { on: { kind: 'node' as const, id: node.id }, pin }
  }
  const link = linkAt(snap, p, 12 / zoom, opts.links)
  return link ? { on: { kind: 'link' as const, id: link.id, t: Math.min(0.97, Math.max(0.03, link.t)) }, pin: undefined } : null
}
