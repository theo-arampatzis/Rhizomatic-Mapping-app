import { useEffect, useMemo, useRef } from 'react'
import { boxOf } from '../geometry/routing'
import { nodeFill } from '../geometry/text'
import { boundsOf, fitView, toWorld, type View } from '../geometry/view'
import { currentHighlight } from '../model/filters'
import type { Snapshot } from '../model/mapDoc'
import type { Box } from '../model/types'
import { setUi, ui, useUi } from './store'

const W = 174, H = 112

function viewport(): Box {
  const { view, size } = ui()
  return { x: -view.tx / view.zoom, y: -view.ty / view.zoom, w: size.w / view.zoom, h: size.h / view.zoom, r: 0 }
}

export function MiniMap({ snap }: { snap: Snapshot }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const scale = useRef<View>({ tx: 0, ty: 0, zoom: 1 })
  const dragging = useRef(false)
  const epoch = useUi((s) => s.fontEpoch)
  const lit = currentHighlight(snap, useUi((s) => s.filters))
  const boxes = useMemo(() => [...snap.nodes.values()].map((n) => ({ ...boxOf(snap, n), color: nodeFill(n, snap.categories) ?? '#c3c3ca', dim: !!lit && !lit.nodes.has(n.id) })), [snap.nodes, snap.categories, epoch, lit])

  useEffect(() => {
    const el = canvas.current!
    const dpr = window.devicePixelRatio || 1
    el.width = W * dpr
    el.height = H * dpr
    const ctx = el.getContext('2d')!
    let frame = 0
    const draw = () => {
      frame = 0
      const port = viewport()
      // While the viewer drags here, the scale stays put so the map can't slide away.
      if (!dragging.current) {
        const all = boundsOf([...boxes, port])!
        const zoom = Math.min((W - 16) / all.w, (H - 16) / all.h)
        scale.current = { ...fitView(all, W, H), zoom, tx: W / 2 - (all.x + all.w / 2) * zoom, ty: H / 2 - (all.y + all.h / 2) * zoom }
      }
      const { tx, ty, zoom } = scale.current
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      for (const b of boxes) {
        ctx.globalAlpha = b.dim ? 0.25 : 1
        ctx.fillStyle = b.color
        ctx.fillRect(b.x * zoom + tx, b.y * zoom + ty, Math.max(2, b.w * zoom), Math.max(1.5, b.h * zoom))
      }
      ctx.globalAlpha = 1
      const [x, y, w, h] = [port.x * zoom + tx, port.y * zoom + ty, port.w * zoom, port.h * zoom]
      ctx.fillStyle = 'rgba(24,24,27,.05)'
      ctx.fillRect(x, y, w, h)
      ctx.strokeStyle = '#52525b'
      ctx.lineWidth = 1.25
      ctx.strokeRect(x, y, w, h)
    }
    const request = () => { frame ||= requestAnimationFrame(draw) }
    request()
    const off = useUi.subscribe((s, prev) => { if (s.view !== prev.view || s.size !== prev.size) request() })
    return () => { off(); cancelAnimationFrame(frame) }
  }, [boxes])

  const jump = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect()
    const w = toWorld(scale.current, { x: e.clientX - r.left, y: e.clientY - r.top })
    const { view, size } = ui()
    setUi({ view: { ...view, tx: size.w / 2 - w.x * view.zoom, ty: size.h / 2 - w.y * view.zoom } })
  }
  const stop = () => { dragging.current = false; setUi({ view: { ...ui().view } }) }

  return (
    <canvas
      ref={canvas} data-ui className="minimap" style={{ width: W, height: H }} role="img" aria-label="Mini-map. Click to jump."
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); dragging.current = true; jump(e) }}
      onPointerMove={(e) => { if (dragging.current) jump(e) }}
      onPointerUp={stop} onPointerCancel={stop}
    />
  )
}
