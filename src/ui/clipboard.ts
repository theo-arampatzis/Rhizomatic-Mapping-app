import type { Clip, MapDoc } from '../model/mapDoc'
import { boxOf } from '../geometry/routing'
import { boundsOf } from '../geometry/view'
import type { Point } from '../model/types'
import { notify, setUi, ui } from './store'

/** Names our own data on the system clipboard, so it can be told apart from text and images. */
const FORMAT = 'application/x-rhizomatic-map'
const STEP = 28

let lastText = '', pastes = 0

const add = (map: MapDoc, clip: Clip, dx: number, dy: number) => {
  const ids = map.pasteItems(clip, dx, dy)
  if (ids.length) setUi({ selection: new Set(ids), popup: null, editing: null })
}

/** Copy the selected items and put the copies just beside them. */
export function duplicateSelection(map: MapDoc) {
  const clip = map.copyItems(ui().selection)
  if (!clip.nodes.length && !clip.links.length) {
    if (ui().selection.size) notify('Question marks, stars and markers can’t be copied. Drag out a new one instead.')
    return
  }
  add(map, clip, STEP, STEP)
}

export function copySelection(map: MapDoc, e: ClipboardEvent) {
  const clip = map.copyItems(ui().selection)
  if (!e.clipboardData || (!clip.nodes.length && !clip.links.length)) return
  e.preventDefault()
  e.clipboardData.setData(FORMAT, JSON.stringify(clip))
  e.clipboardData.setData('text/plain', clip.nodes.map((n) => n.text).filter(Boolean).join('\n'))
}

/** Paste copied items at the pointer. Returns false if the clipboard holds something else. */
export function pasteItems(map: MapDoc, e: ClipboardEvent, pointer: Point | null): boolean {
  const text = e.clipboardData?.getData(FORMAT)
  if (!text) return false
  let clip: Clip
  try {
    clip = JSON.parse(text)
    if (!Array.isArray(clip.nodes) || !Array.isArray(clip.links)) return false
  } catch {
    return false
  }
  pastes = text === lastText ? pastes + 1 : 1
  lastText = text
  const snap = map.getSnapshot()
  const bounds = boundsOf(clip.nodes.map((n) => boxOf(snap, n)))
  // At the pointer, unless it still rests on the originals: then step aside a little more each time.
  const inside = bounds && pointer && pointer.x > bounds.x - 10 && pointer.x < bounds.x + bounds.w + 10 && pointer.y > bounds.y - 10 && pointer.y < bounds.y + bounds.h + 10
  if (bounds && pointer && !inside) add(map, clip, Math.round(pointer.x - bounds.x - bounds.w / 2), Math.round(pointer.y - bounds.y - bounds.h / 2))
  else add(map, clip, STEP * pastes, STEP * pastes)
  return true
}
