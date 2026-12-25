import { create } from 'zustand'
import { NO_FILTERS, type Filters } from '../model/filters'
import { panelsInOrder, type MapDoc, type Snapshot } from '../model/mapDoc'
import type { Box, Endpoint, PanelKind, Pin, Point, Sticker } from '../model/types'
import type { View } from '../geometry/view'

/** Where a form opens: at this height, beside the thing that was clicked. */
export interface Beside { top: number; left: number; right: number }

/** The one small window that can be open at a time. A click elsewhere closes it. */
export type Popup =
  | { kind: 'link'; id: string; editLabel?: boolean }
  | { kind: 'note'; id: string }
  | { kind: 'menu'; at: Point }
  | { kind: 'category'; id?: string; top: number; applyTo?: string[] }
  | { kind: 'linkType'; id?: string; top: number }
  | { kind: 'panel'; panelKind: PanelKind; id?: string; beside: Beside }
  | { kind: 'erase'; id: string; beside: Beside }
  | { kind: 'example'; id: string; beside: Beside }
  | { kind: 'marker'; id: string; beside: Beside }
  /** The small card beside an Analysis marker on the map. */
  | { kind: 'card'; placementId: string }
  | { kind: 'questions' }
  | { kind: 'icon' }

/** Something being dragged out of the toolbar or legend. */
export interface Ghost { kind: 'rectangle' | 'thought' | Sticker['kind'] | 'category' | 'item' | 'mark'; x: number; y: number; name?: string; color?: string
  mark?: { kind: PanelKind; symbol: string; color: string } }

export type Tool = 'select' | 'hand' | 'rectangle' | 'thought' | 'link' | 'question' | 'star'

/** A link being drawn, or an existing one whose end is being moved. */
export interface LinkDraft {
  fixed: Endpoint
  fixedPin?: Pin
  to: Point
  relink?: { linkId: string; end: 'from' | 'to' }
}

export interface Floating { x: number; y: number; z: number; minimized: boolean }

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
  /** A rectangle or thought being drawn to size. */
  drawing: { type: 'rectangle' | 'thought'; box: Box } | null
  resizing: boolean
  /** The picture being cropped. */
  cropping: string | null
  /** The item that would receive what is being dragged. */
  dropTarget: string | null
  ghost: Ghost | null
  popup: Popup | null
  movingSticker: { id: string; to: Point } | null
  movingMark: string | null
  /** Examples and markers this user has hidden on the map. */
  hidden: ReadonlySet<string>
  /** Panels to show open, latest first. Null until the user chooses. */
  openPanels: readonly string[] | null
  /** Panels taken out of the right column. The one used last is on top. */
  floating: Readonly<Record<string, Floating>>
  /** Whether the right column is shown. */
  paneOpen: boolean
  viewer: { exampleId: string; fileId: string } | null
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
  drawing: null,
  resizing: false,
  cropping: null,
  dropTarget: null,
  ghost: null,
  popup: null,
  movingSticker: null,
  movingMark: null,
  hidden: new Set<string>(),
  openPanels: null,
  floating: {},
  paneOpen: true,
  viewer: null,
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

/** Highlight one example or marker, or stop if it is already highlighted. */
export const toggleOwner = (kind: 'example' | 'marker', id: string) => setFilters({ [kind]: ui().filters[kind] === id ? null : id })

export function toggleHidden(id: string) {
  const hidden = new Set(ui().hidden)
  if (!hidden.delete(id)) hidden.add(id)
  setUi({ hidden })
}

/** At most two panels are open at a time in the right column. Floating ones don't count. */
export function visiblePanels(snap: Snapshot, chosen: readonly string[] | null): readonly string[] {
  return chosen ?? panelsInOrder(snap).slice(0, 2).map((p) => p.id)
}

export function openPanel(map: MapDoc, id: string) {
  const { panels } = map.getSnapshot()
  const others = visiblePanels(map.getSnapshot(), ui().openPanels).filter((p) => p !== id && panels.has(p) && !ui().floating[p])
  setUi({ openPanels: [id, ...others].slice(0, 2) })
}

export function togglePanel(map: MapDoc, id: string) {
  const open = visiblePanels(map.getSnapshot(), ui().openPanels)
  if (open.includes(id)) setUi({ openPanels: open.filter((p) => p !== id) })
  else openPanel(map, id)
}

export function setFloating(id: string, change: Partial<Floating> | null) {
  const { [id]: now, ...others } = ui().floating
  if (!change) return setUi({ floating: others })
  const z = Math.max(0, ...Object.values(others).map((f) => f.z)) + 1
  setUi({ floating: { ...others, [id]: { ...(now ?? { x: 0, y: 0, minimized: false }), ...change, z } } })
}

/** Put a panel back in the right column, open or minimized as it was. */
export function dockPanel(map: MapDoc, id: string) {
  const { floating, openPanels } = ui()
  const minimized = floating[id]?.minimized
  setFloating(id, null)
  setUi({ paneOpen: true })
  if (minimized) setUi({ openPanels: visiblePanels(map.getSnapshot(), openPanels).filter((p) => p !== id) })
  else openPanel(map, id)
}

const personalKey = (mapId: string) => `rm-view-${mapId}`

/** Hidden markers and how the panels are arranged are remembered per map, in this browser only. */
export function restorePersonal(mapId: string) {
  let saved: { hidden?: unknown; openPanels?: unknown; paneOpen?: unknown; floating?: unknown } = {}
  try { saved = JSON.parse(localStorage.getItem(personalKey(mapId)) ?? '{}') ?? {} } catch { /* start fresh */ }
  setUi({
    hidden: new Set(Array.isArray(saved.hidden) ? saved.hidden.map(String) : []),
    openPanels: Array.isArray(saved.openPanels) ? saved.openPanels.map(String) : null,
    paneOpen: saved.paneOpen !== false,
    floating: Object.fromEntries(Object.entries((saved.floating ?? {}) as Record<string, Partial<Floating>>)
      .filter(([, f]) => Number.isFinite(f?.x) && Number.isFinite(f?.y))
      .map(([id, f]) => [id, { x: f.x!, y: f.y!, z: Number(f.z) || 0, minimized: !!f.minimized }])),
  })
}

export const rememberPersonal = (mapId: string) => useUi.subscribe((s, prev) => {
  if (s.hidden === prev.hidden && s.openPanels === prev.openPanels && s.floating === prev.floating && s.paneOpen === prev.paneOpen) return
  try { localStorage.setItem(personalKey(mapId), JSON.stringify({ hidden: [...s.hidden], openPanels: s.openPanels, floating: s.floating, paneOpen: s.paneOpen })) } catch { /* only a convenience */ }
})

let noticeTimer: ReturnType<typeof setTimeout>
export function notify(notice: string) {
  setUi({ notice })
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => setUi({ notice: null }), 5000)
}

/** Everything a gesture may have left on screen. */
export const NO_GESTURE = { drawing: null, resizing: false, drag: null, linkDraft: null, marquee: null, dropTarget: null, movingSticker: null, movingMark: null }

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
export function placeNode(map: MapDoc, type: 'rectangle' | 'thought', at: Point, size?: { w: number; h: number }) {
  const id = map.addNode({ type, ...size, x: Math.round(at.x), y: Math.round(at.y) })
  setUi({ tool: 'select', selection: new Set([id]), editing: { id, isNew: true } })
}
