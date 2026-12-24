import { useEffect, useRef, useState } from 'react'
import { cropTo, pictureArea } from '../geometry/text'
import type { MapDoc, Snapshot } from '../model/mapDoc'
import type { Crop, NodeData } from '../model/types'
import { setUi, useUi } from './store'
import { useAsset } from './useAsset'

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Shows the whole picture with the visible part marked. A click elsewhere applies the crop. */
export function Cropper({ map, snap, node }: { map: MapDoc; snap: Snapshot; node: NodeData }) {
  const view = useUi((s) => s.view)
  const url = useAsset(node.assetId)
  const { crop, full } = pictureArea(node, snap.categories)
  const [area, setArea] = useState<Crop>(crop)
  const latest = useRef(area)
  latest.current = area
  const frame = useRef<HTMLDivElement>(null)

  const close = () => setUi({ cropping: null })
  const apply = () => {
    const c = latest.current
    if (c.x !== crop.x || c.y !== crop.y || c.w !== crop.w || c.h !== crop.h) map.cropImage(node.id, cropTo(node, snap.categories, c))
    close()
  }
  const act = useRef({ apply, close })
  act.current = { apply, close }

  useEffect(() => {
    const down = (e: PointerEvent) => { if (!frame.current?.contains(e.target as Node)) act.current.apply() }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Enter') act.current.apply()
      else act.current.close()
    }
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('keydown', key, true)
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true) }
  }, [])

  const w = full.w * view.zoom, h = full.h * view.zoom
  const drag = (handle: string) => (down: React.PointerEvent) => {
    down.stopPropagation()
    down.preventDefault()
    const from = area, el = down.currentTarget as HTMLElement
    const minW = Math.min(1, 20 / full.w), minH = Math.min(1, 20 / full.h)
    el.setPointerCapture(down.pointerId)
    const move = (e: PointerEvent) => {
      const dx = (e.clientX - down.clientX) / w, dy = (e.clientY - down.clientY) / h
      if (handle === 'move') return setArea({ ...from, x: clamp(from.x + dx, 0, 1 - from.w), y: clamp(from.y + dy, 0, 1 - from.h) })
      let [x0, y0, x1, y1] = [from.x, from.y, from.x + from.w, from.y + from.h]
      if (handle.includes('w')) x0 = clamp(x0 + dx, 0, x1 - minW)
      if (handle.includes('e')) x1 = clamp(x1 + dx, x0 + minW, 1)
      if (handle.includes('n')) y0 = clamp(y0 + dy, 0, y1 - minH)
      if (handle.includes('s')) y1 = clamp(y1 + dy, y0 + minH, 1)
      setArea({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 })
    }
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  }

  const percent = (v: number) => `${v * 100}%`
  return (
    <div ref={frame} className="cropper" data-ui style={{ left: view.tx + full.x * view.zoom, top: view.ty + full.y * view.zoom, width: w, height: h }}>
      {url && <img src={url} alt="" draggable={false} />}
      <div className="crop-shade"><div className="crop-area" style={{ left: percent(area.x), top: percent(area.y), width: percent(area.w), height: percent(area.h) }} /></div>
      <div className="crop-area crop-frame" data-crop="move" onPointerDown={drag('move')} style={{ left: percent(area.x), top: percent(area.y), width: percent(area.w), height: percent(area.h) }}>
        {HANDLES.map((k) => <i key={k} className={`crop-${k}`} data-crop={k} onPointerDown={drag(k)} />)}
      </div>
      <div className="fillbar crop-bar">
        <button className="text-button" onClick={() => setArea({ x: 0, y: 0, w: 1, h: 1 })}>Whole picture</button>
        <button className="text-button" onClick={close}>Cancel</button>
        <button className="text-button strong" onClick={apply}>Done</button>
      </div>
    </div>
  )
}
