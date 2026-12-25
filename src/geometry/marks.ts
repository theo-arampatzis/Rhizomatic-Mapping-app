import type { Snapshot } from '../model/mapDoc'
import { DARK } from '../model/palette'
import type { Box, PanelKind, Point } from '../model/types'
import { curvePoint, type Curve } from './links'

/** An Analysis or Ideation marker as it appears on the map. `id` is its placement. */
export interface Mark { id: string; ownerId: string; kind: PanelKind; symbol: string; color: string; t?: number }

/** Ideation markers go on the top edge, Analysis markers on the bottom. On links, all are in `top`. */
export interface Marks { top: Mark[]; bottom: Mark[] }

const NONE: ReadonlySet<string> = new Set()
type Index = ReadonlyMap<string, Marks>
let recent: { snap: Snapshot; hidden: ReadonlySet<string>; index: Index }[] = []

/** The markers on every node and link, without those this user has hidden. */
export function marksOf(snap: Snapshot, hidden: ReadonlySet<string> = NONE): Index {
  const known = recent.find((r) => r.hidden === hidden && r.snap.placements === snap.placements &&
    r.snap.examples === snap.examples && r.snap.markers === snap.markers && r.snap.panels === snap.panels)
  if (known) return known.index
  const index = new Map<string, Marks>()
  const placements = [...snap.placements.values()].sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1))
  for (const p of placements) {
    if (hidden.has(p.ownerId)) continue
    const example = snap.examples.get(p.ownerId), marker = snap.markers.get(p.ownerId)
    const panel = snap.panels.get((example ?? marker)?.panelId ?? '')
    if (!panel) continue
    let marks = index.get(p.on.id)
    if (!marks) index.set(p.on.id, (marks = { top: [], bottom: [] }))
    marks[example && p.on.kind === 'node' ? 'bottom' : 'top'].push({
      id: p.id, ownerId: p.ownerId, kind: panel.kind, color: DARK[panel.color],
      symbol: example ? example.symbol : String(marker!.number), t: p.on.kind === 'link' ? p.on.t : undefined,
    })
  }
  recent = [{ snap, hidden, index }, ...recent].slice(0, 2)
  return index
}

const TAB_WIDTH = 32
/** An even margin around the marker: a circle above, a rounded square below. */
const TAB = { top: { height: 29, radius: 14 }, bottom: { height: 30, radius: 8 } }
const TAB_STEP = 34
const ROW_STEP = 26

const tabsStart = (b: Box) => Math.max(8, b.r * 0.75)
/** How many tabs fit side by side. Further markers stack on the same tabs. */
export const tabsAcross = (b: Box) => Math.max(1, Math.floor((b.w - tabsStart(b) * 2 + 2) / TAB_STEP))

export const tabsWidth = (b: Box, count: number) =>
  count ? tabsStart(b) + Math.min(count, tabsAcross(b)) * TAB_STEP : 0

/** The centre of the i-th marker, from the node's top left corner. */
export function tabPoint(b: Box, i: number, side: 'top' | 'bottom'): Point {
  const across = tabsAcross(b)
  const out = 14 + Math.floor(i / across) * ROW_STEP
  return { x: tabsStart(b) + (i % across) * TAB_STEP + TAB_WIDTH / 2, y: side === 'top' ? -out : b.h + out }
}

/**
 * One outline around all markers on a side. When the outermost row is only
 * partly filled, the outline steps down beside it.
 */
export function tabOutline(b: Box, count: number, side: 'top' | 'bottom') {
  const across = tabsAcross(b), cols = Math.min(count, across), rows = Math.ceil(count / across)
  const outer = count - (rows - 1) * across // markers in the outermost row
  const { height, radius: r } = TAB[side]
  const top = side === 'top', s = top ? 1 : -1 // towards the node
  const convex = top ? 1 : 0, concave = 1 - convex
  const edge = (row: number) => { const out = height + (row - 1) * ROW_STEP; return top ? -out : b.h + out }
  const from = top ? (b.r ? 8 : 0) : b.h - (b.r ? 8 : 0)
  const x = tabsStart(b), w = cols * TAB_STEP - (TAB_STEP - TAB_WIDTH)
  const turn = `a${r} ${r} 0 0 ${convex} ${r} ${s * r}`
  let path = `M${x} ${from}V${edge(rows) + s * r}a${r} ${r} 0 0 ${convex} ${r} ${-s * r}`
  if (outer < cols) {
    const inner = 6
    path += `H${x + outer * TAB_STEP - 1 - r}${turn}V${edge(rows - 1) - s * inner}a${inner} ${inner} 0 0 ${concave} ${inner} ${s * inner}`
  }
  return { x, w, path: `${path}H${x + w - r}${turn}V${from}` }
}

/** Markers on a link sit where they were dropped. Ones that would overlap move aside. */
export function linkMarkPoints(c: Curve, marks: Mark[]): Point[] {
  const placed: Point[] = []
  for (const m of marks) {
    const p = curvePoint(c, m.t ?? 0.5)
    while (placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 23)) p.x += 25
    placed.push(p)
  }
  return placed
}
