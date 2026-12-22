import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { contains, curveTouches, pinForDrop } from '../geometry/links'
import { layoutNode } from '../geometry/text'
import { boundsOf, fitView, toWorld, zoomAt } from '../geometry/view'
import type { MapDoc, Snapshot } from '../model/mapDoc'
import type { Point, Side } from '../model/types'
import { addImages } from './images'
import { MiniMap } from './MiniMap'
import { Overlay } from './Overlay'
import { placeNode, select, setUi, ui, useUi } from './store'
import { currentCurves, sorted, World } from './World'

type Gesture =
  | { kind: 'pan'; last: Point }
  | { kind: 'press'; start: Point; id: string; wasSelected: boolean; additive: boolean }
  | { kind: 'move'; start: Point }
  | { kind: 'marquee'; start: Point; base: ReadonlySet<string> }
  | { kind: 'link' }

const DRAG_THRESHOLD = 4
const PIN_TOLERANCE = 12

function nodeAt(snap: Snapshot, p: Point, margin = 0) {
  return sorted(snap.nodes).reverse().find((n) => contains(layoutNode(n).box, p, margin))
}

export function fitMap(snap: Snapshot) {
  const { size } = ui()
  const bounds = boundsOf([...snap.nodes.values()].map((n) => layoutNode(n).box))
  setUi({ view: bounds ? fitView(bounds, size.w, size.h) : { tx: size.w / 2, ty: size.h / 2, zoom: 1 } })
}

export const zoomBy = (factor: number) => {
  const { view, size } = ui()
  setUi({ view: zoomAt(view, { x: size.w / 2, y: size.h / 2 }, view.zoom * factor) })
}

export function Board({ map, snap }: { map: MapDoc; snap: Snapshot }) {
  const board = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const pointer = useRef<Point | null>(null)
  const [panning, setPanning] = useState(false)
  const tool = useUi((s) => s.tool)
  const spaceHeld = useUi((s) => s.spaceHeld)
  const dropping = useUi((s) => !!s.linkDraft)

  // Size, first fit, and the dot grid (which follows the view without re-rendering).
  useLayoutEffect(() => {
    const el = board.current!
    let fitted = false
    const observer = new ResizeObserver(() => {
      setUi({ size: { w: el.clientWidth, h: el.clientHeight } })
      if (!fitted && el.clientWidth) { fitted = true; fitMap(map.getSnapshot()) }
    })
    observer.observe(el)
    const grid = () => {
      const { tx, ty, zoom } = ui().view
      let step = 24 * zoom
      while (step < 14) step *= 2
      el.style.backgroundSize = `${step}px ${step}px`
      el.style.backgroundPosition = `${tx - step / 2}px ${ty - step / 2}px`
    }
    grid()
    const off = useUi.subscribe((s, prev) => { if (s.view !== prev.view) grid() })
    return () => { observer.disconnect(); off() }
  }, [map])

  const local = (e: { clientX: number; clientY: number }): Point => {
    const r = board.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  // Wheel: a mouse wheel zooms; two fingers on a trackpad pan, and pinching zooms.
  useEffect(() => {
    const el = board.current!
    let mode: 'zoom' | 'pan' = 'pan', last = 0
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const now = performance.now()
      // Decide once per scroll gesture, so it cannot switch halfway through.
      if (now - last > 220) {
        const ticks = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY ?? 0
        const wheel = e.deltaMode !== 0 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 40 && ticks % 120 === 0)
        mode = wheel ? 'zoom' : 'pan'
      }
      last = now
      const { view } = ui()
      const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1
      if (e.ctrlKey || e.metaKey || mode === 'zoom') {
        const speed = e.ctrlKey && Math.abs(e.deltaY) < 40 ? 0.012 : 0.0018
        setUi({ view: zoomAt(view, local(e), view.zoom * Math.exp(-e.deltaY * unit * speed)) })
      } else {
        const sideways = e.shiftKey && !e.deltaX
        const dx = sideways ? e.deltaY : e.deltaX, dy = sideways ? 0 : e.deltaY
        setUi({ view: { ...view, tx: view.tx - dx * unit, ty: view.ty - dy * unit } })
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // Paste images at the pointer.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea')) return
      const files = [...(e.clipboardData?.files ?? [])]
      if (!files.length) return
      e.preventDefault()
      const { view, size } = ui()
      void addImages(map, files, toWorld(view, pointer.current ?? { x: size.w / 2, y: size.h / 2 }))
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [map])

  const onPointerDown = (e: React.PointerEvent) => {
    const target = e.target as Element
    if (target.closest('[data-ui]')) return
    const s = ui()
    const p = local(e)
    const w = toWorld(s.view, p)
    if (s.editing) {
      ;(document.activeElement as HTMLElement | null)?.blur()
      setUi({ editing: null })
    }
    if (e.button !== 0 && e.button !== 1) return
    e.preventDefault()
    board.current!.focus({ preventScroll: true })
    board.current!.setPointerCapture(e.pointerId)

    if (e.button === 1 || s.tool === 'hand' || s.spaceHeld) {
      gesture.current = { kind: 'pan', last: p }
      setPanning(true)
      return
    }
    if (s.tool === 'rectangle' || s.tool === 'thought') return placeNode(map, s.tool, w)

    const connect = target.closest('[data-connect]')?.getAttribute('data-connect') as Side | undefined
    const end = target.closest('[data-end]')?.getAttribute('data-end') as 'from' | 'to' | undefined
    const only = [...s.selection][0]
    if (connect && only) {
      gesture.current = { kind: 'link' }
      setUi({ linkDraft: { fixedId: only, to: w } })
      return
    }
    if (end && only) {
      const link = snap.links.get(only)
      if (!link) return
      const other = end === 'from' ? 'to' : 'from'
      gesture.current = { kind: 'link' }
      setUi({ linkDraft: { fixedId: link[other].id, fixedPin: link[`${other}Pin`], to: w, relink: { linkId: only, end } } })
      return
    }

    const slack = 6 / s.view.zoom
    if (s.tool === 'link') {
      const from = nodeAt(snap, w, slack)
      if (!from) return
      gesture.current = { kind: 'link' }
      setUi({ linkDraft: { fixedId: from.id, fixedPin: pinForDrop(layoutNode(from).box, w, PIN_TOLERANCE / s.view.zoom), to: w } })
      return
    }

    const id = nodeAt(snap, w)?.id ?? target.closest('[data-link]')?.getAttribute('data-link')
    if (id) {
      const wasSelected = s.selection.has(id)
      gesture.current = { kind: 'press', start: p, id, wasSelected, additive: e.shiftKey }
      if (!wasSelected) select(e.shiftKey ? [...s.selection, id] : [id])
    } else {
      const base = e.shiftKey ? s.selection : new Set<string>()
      gesture.current = { kind: 'marquee', start: w, base }
      select(base)
    }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const p = local(e)
    pointer.current = p
    const g = gesture.current
    if (!g) return
    const { view, selection, linkDraft } = ui()
    const w = toWorld(view, p)
    if (g.kind === 'pan') {
      setUi({ view: { ...view, tx: view.tx + p.x - g.last.x, ty: view.ty + p.y - g.last.y } })
      g.last = p
    } else if (g.kind === 'press') {
      if (Math.hypot(p.x - g.start.x, p.y - g.start.y) < DRAG_THRESHOLD) return
      const ids = new Set([...selection].filter((id) => snap.nodes.has(id)))
      if (!snap.nodes.has(g.id) || !ids.size) return
      gesture.current = { kind: 'move', start: g.start }
      setUi({ drag: { ids, dx: (p.x - g.start.x) / view.zoom, dy: (p.y - g.start.y) / view.zoom } })
    } else if (g.kind === 'move') {
      const { drag } = ui()
      if (drag) setUi({ drag: { ...drag, dx: (p.x - g.start.x) / view.zoom, dy: (p.y - g.start.y) / view.zoom } })
    } else if (g.kind === 'marquee') {
      const area = { x: Math.min(g.start.x, w.x), y: Math.min(g.start.y, w.y), w: Math.abs(w.x - g.start.x), h: Math.abs(w.y - g.start.y), r: 0 }
      const hits = new Set(g.base)
      for (const n of snap.nodes.values()) {
        const b = layoutNode(n).box
        if (b.x < area.x + area.w && b.x + b.w > area.x && b.y < area.y + area.h && b.y + b.h > area.y) hits.add(n.id)
      }
      for (const [id, c] of currentCurves(snap)) if (curveTouches(c, area)) hits.add(id)
      setUi({ marquee: area, selection: hits })
    } else if (g.kind === 'link' && linkDraft) {
      const over = nodeAt(snap, w, 6 / view.zoom)
      setUi({ linkDraft: { ...linkDraft, to: w, overId: over && over.id !== linkDraft.fixedId ? over.id : undefined } })
    }
  }

  const onPointerUp = (e: React.PointerEvent) => {
    const g = gesture.current
    gesture.current = null
    setPanning(false)
    if (!g) return
    const { drag, linkDraft, selection, view } = ui()
    if (g.kind === 'press') {
      if (g.additive && g.wasSelected) select([...selection].filter((id) => id !== g.id))
      else if (!g.additive) select([g.id])
    } else if (g.kind === 'move' && drag) {
      map.moveNodes(drag.ids, Math.round(drag.dx), Math.round(drag.dy))
      setUi({ drag: null })
    } else if (g.kind === 'marquee') {
      setUi({ marquee: null })
    } else if (g.kind === 'link' && linkDraft) {
      const target = linkDraft.overId ? snap.nodes.get(linkDraft.overId) : undefined
      if (target) {
        const pin = pinForDrop(layoutNode(target).box, toWorld(view, local(e)), PIN_TOLERANCE / view.zoom)
        const end = { kind: 'node' as const, id: target.id }
        if (linkDraft.relink) map.reattach(linkDraft.relink.linkId, linkDraft.relink.end, end, pin)
        else map.addLink({ kind: 'node', id: linkDraft.fixedId }, end, linkDraft.fixedPin, pin)
        setUi({ tool: 'select' })
      }
      setUi({ linkDraft: null })
    }
  }

  /** The system took the pointer away: drop the gesture without changing the map. */
  const onPointerCancel = () => {
    gesture.current = null
    setPanning(false)
    setUi({ drag: null, linkDraft: null, marquee: null })
  }

  const cursor = panning ? 'grabbing' : tool === 'hand' || spaceHeld ? 'grab' : tool === 'select' && !dropping ? 'default' : 'crosshair'
  return (
    <div
      ref={board} className="board" style={{ cursor }} tabIndex={-1} aria-label="Map"
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}
      onDoubleClick={(e) => {
        if ((e.target as Element).closest('[data-ui]') || ui().tool !== 'select') return
        const n = nodeAt(snap, toWorld(ui().view, local(e)))
        if (n && n.type !== 'image') setUi({ editing: { id: n.id, isNew: false }, selection: new Set([n.id]) })
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        void addImages(map, [...e.dataTransfer.files], toWorld(ui().view, local(e)))
      }}
    >
      <svg className="map-svg"><World snap={snap} /></svg>
      <Overlay map={map} snap={snap} />
      {!snap.nodes.size && (
        <div className="empty">
          <strong>Start anywhere</strong>
          <span>Drag a rectangle or a thought from the left onto the map, or paste an image.</span>
        </div>
      )}
      <ZoomBar snap={snap} />
      <MiniMap snap={snap} />
    </div>
  )
}

function ZoomBar({ snap }: { snap: Snapshot }) {
  const zoom = useUi((s) => s.view.zoom)
  const tool = useUi((s) => s.tool)
  return (
    <div className="zoombar" data-ui>
      <button className={tool === 'hand' ? 'on' : ''} aria-pressed={tool === 'hand'} title="Hand: move around the map (H, or hold Space)"
        aria-label="Hand tool" onClick={() => setUi({ tool: tool === 'hand' ? 'select' : 'hand' })}>
        <svg viewBox="0 0 20 20"><path d="M6 10V5.2a1.2 1.2 0 0 1 2.4 0V9 3.8a1.2 1.2 0 0 1 2.4 0V9 4.6a1.2 1.2 0 0 1 2.4 0V10 6.8a1.2 1.2 0 0 1 2.4 0V12c0 3.2-2 5.3-5 5.3-2.4 0-3.6-1-4.8-3L3.6 11a1.2 1.2 0 0 1 2-1.3L6 10.3" /></svg>
      </button>
      <i />
      <button aria-label="Zoom out" title="Zoom out (−)" onClick={() => zoomBy(1 / 1.25)}>−</button>
      <button className="percent" title="Back to 100% (0)" onClick={() => zoomBy(1 / zoom)}>{Math.round(zoom * 100)}%</button>
      <button aria-label="Zoom in" title="Zoom in (+)" onClick={() => zoomBy(1.25)}>+</button>
      <i />
      <button className="fit" title="Show the whole map (1)" onClick={() => fitMap(snap)}>Fit</button>
    </div>
  )
}
