import { attachAt } from '../geometry/routing'
import type { MapDoc } from '../model/mapDoc'
import type { Point, Sticker } from '../model/types'
import { notify, setUi, ui } from './store'

const STAR = Array.from({ length: 10 }, (_, i) => {
  const a = (Math.PI * i) / 5 - Math.PI / 2, r = i % 2 ? 4.6 : 10
  return `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r + 0.6).toFixed(2)}`
}).join('') + 'Z'

/** The drawing alone, centred on 0,0. Used on the map, in the toolbar and in lists. */
export function StickerIcon({ kind }: { kind: Sticker['kind'] }) {
  return kind === 'star'
    ? <path d={STAR} className="star" />
    : <text className="question" y={9}>?</text>
}

/** Put a new question mark or star on whatever is at `p`. */
export function placeSticker(map: MapDoc, kind: Sticker['kind'], p: Point) {
  const at = attachAt(map.getSnapshot(), p, ui().view.zoom, { snapToBorder: true })
  if (!at) return notify(kind === 'star' ? 'Drop the star on an item or a link.' : 'Drop the question mark on an item or a link.')
  const id = map.addSticker(kind, at.on, at.pin)
  setUi({ tool: 'select', selection: new Set([id]), popup: kind === 'question' ? { kind: 'note', id } : null })
}
