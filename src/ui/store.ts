import { create } from 'zustand'
import type { MapDoc } from '../model/mapDoc'
import type { Box, Pin, Point } from '../model/types'
import type { View } from '../geometry/view'

export type Tool = 'select' | 'hand' | 'rectangle' | 'thought' | 'link'

/** A link being drawn, or an existing one whose end is being moved. */
export interface LinkDraft {
  fixedId: string
  fixedPin?: Pin
  to: Point
  overId?: string
  relink?: { linkId: string; end: 'from' | 'to' }
}

/** Everything personal to this user and never shared: view, tool, selection. */
interface UiState {
  view: View
  size: { w: number; h: number }
  tool: Tool
  selection: ReadonlySet<string>
  editing: { id: string; isNew: boolean } | null
  drag: { ids: ReadonlySet<string>; dx: number; dy: number } | null
  linkDraft: LinkDraft | null
  marquee: Box | null
  spaceHeld: boolean
  fontEpoch: number
  notice: string | null
}

export const useUi = create<UiState>(() => ({
  view: { tx: 0, ty: 0, zoom: 1 },
  size: { w: 0, h: 0 },
  tool: 'select',
  selection: new Set<string>(),
  editing: null,
  drag: null,
  linkDraft: null,
  marquee: null,
  spaceHeld: false,
  fontEpoch: 0,
  notice: null,
}))

export const ui = useUi.getState
export const setUi = useUi.setState

export const select = (ids: Iterable<string>) => setUi({ selection: new Set(ids) })

let noticeTimer: ReturnType<typeof setTimeout>
export function notify(notice: string) {
  setUi({ notice })
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => setUi({ notice: null }), 5000)
}

/** Add a node and start typing in it straight away. */
export function placeNode(map: MapDoc, type: 'rectangle' | 'thought', at: Point) {
  const id = map.addNode({ type, x: Math.round(at.x), y: Math.round(at.y) })
  setUi({ tool: 'select', selection: new Set([id]), editing: { id, isNew: true } })
}
