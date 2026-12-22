import { create } from 'zustand'
import { NO_FILTERS, type Filters } from '../model/filters'
import type { MapDoc } from '../model/mapDoc'
import type { Box, Endpoint, Pin, Point, Sticker } from '../model/types'
import type { View } from '../geometry/view'

/** The one small window that can be open at a time. A click elsewhere closes it. */
export type Popup =
  | { kind: 'link'; id: string; editLabel?: boolean }
  | { kind: 'note'; id: string }
  | { kind: 'menu'; at: Point }
  | { kind: 'category'; id?: string; top: number; applyTo?: string[] }
  | { kind: 'linkType'; id?: string; top: number }
  | { kind: 'questions' }
  | { kind: 'shortcuts' }

/** Something being dragged out of the toolbar or legend. */
export interface Ghost { kind: 'rectangle' | 'thought' | Sticker['kind'] | 'category'; x: number; y: number; name?: string; color?: string }

export type Tool = 'select' | 'hand' | 'rectangle' | 'thought' | 'link' | 'question' | 'star'

/** A link being drawn, or an existing one whose end is being moved. */
export interface LinkDraft {
  fixed: Endpoint
  fixedPin?: Pin
  to: Point
  relink?: { linkId: string; end: 'from' | 'to' }
}

/** Everything personal to this user and never shared: view, tool, selection. */
interface UiState {
  view: View
  size: { w: number; h: number }
  tool: Tool
  selection: ReadonlySet<string>
  filters: Filters
  editing: { id: string; isNew: boolean } | null
  drag: { ids: ReadonlySet<string>; dx: number; dy: number } | null
  linkDraft: LinkDraft | null
  marquee: Box | null
  /** The item that would receive what is being dragged. */
  dropTarget: string | null
  ghost: Ghost | null
  popup: Popup | null
  movingSticker: { id: string; to: Point } | null
  spaceHeld: boolean
  fontEpoch: number
  notice: string | null
}

export const useUi = create<UiState>(() => ({
  view: { tx: 0, ty: 0, zoom: 1 },
  size: { w: 0, h: 0 },
  tool: 'select',
  selection: new Set<string>(),
  filters: NO_FILTERS,
  editing: null,
  drag: null,
  linkDraft: null,
  marquee: null,
  dropTarget: null,
  ghost: null,
  popup: null,
  movingSticker: null,
  spaceHeld: false,
  fontEpoch: 0,
  notice: null,
}))

export const ui = useUi.getState
export const setUi = useUi.setState

export const select = (ids: Iterable<string>) => setUi({ selection: new Set(ids) })

export const setFilters = (change: Partial<Filters>) => setUi({ filters: { ...ui().filters, ...change } })
export const clearFilters = () => { if (ui().filters !== NO_FILTERS) setUi({ filters: NO_FILTERS }) }

/** Add one category or link type to the filter, or take it out again. */
export function toggleFilter(kind: 'categories' | 'linkTypes', id: string) {
  const now = ui().filters[kind]
  setFilters({ [kind]: now.includes(id) ? now.filter((x) => x !== id) : [...now, id] })
}

let noticeTimer: ReturnType<typeof setTimeout>
export function notify(notice: string) {
  setUi({ notice })
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => setUi({ notice: null }), 5000)
}

/** Everything a gesture may have left on screen. */
export const NO_GESTURE = { drag: null, linkDraft: null, marquee: null, dropTarget: null, movingSticker: null }

/** Glide to a view, unless the user prefers less motion or moves the map meanwhile. */
export function glideTo(to: View) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setUi({ view: to })
  const from = ui().view, start = performance.now()
  let last = from
  const step = (now: number) => {
    if (ui().view !== last) return
    const k = Math.min(1, Math.max(0, (now - start) / 260)), e = 1 - (1 - k) ** 3
    last = { zoom: from.zoom + (to.zoom - from.zoom) * e, tx: from.tx + (to.tx - from.tx) * e, ty: from.ty + (to.ty - from.ty) * e }
    setUi({ view: last })
    if (k < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

/** Centre the map on a point, zooming in only if text would be too small to read. */
export function jumpTo(p: Point) {
  const { view, size } = ui()
  const zoom = view.zoom < 0.6 ? 1 : view.zoom
  glideTo({ zoom, tx: size.w / 2 - p.x * zoom, ty: size.h / 2 - p.y * zoom })
}

/** Add a node and start typing in it straight away. */
export function placeNode(map: MapDoc, type: 'rectangle' | 'thought', at: Point) {
  const id = map.addNode({ type, x: Math.round(at.x), y: Math.round(at.y) })
  setUi({ tool: 'select', selection: new Set([id]), editing: { id, isNew: true } })
}
