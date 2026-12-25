import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { contains, curveTouches, pinForDrop } from '../geometry/links'
import { attachAt, boxOf, nodeAt, routeAll, stickerAt, stickerPoint } from '../geometry/routing'
import { layoutNode, resizeTo, type Corner } from '../geometry/text'
import { boundsOf, fitView, toWorld, zoomAt } from '../geometry/view'
import { currentHighlight } from '../model/filters'
import { DARK } from '../model/palette'
import type { MapDoc, Snapshot } from '../model/mapDoc'
import type { Point, Side } from '../model/types'
import { copySelection, pasteItems } from './clipboard'
import { overMap } from './dragOut'
import { addImages } from './images'
import { MiniMap } from './MiniMap'
import { Overlay } from './Overlay'
import { placeSticker } from './stickers'
import { markTarget } from './Panels'
import { QueryResults } from './Queries'
import { clearFilters, NO_GESTURE, placeNode, select, setFilters, setUi, ui, useUi } from './store'
import { World } from './World'

type Gesture =
  | { kind: 'pan'; last: Point }
  | { kind: 'press'; start: Point; id: string; wasSelected: boolean; additive: boolean; web: boolean }
  | { kind: 'move'; start: Point }
  | { kind: 'marquee'; start: Point; base: ReadonlySet<string> }
  | { kind: 'link' }
  | { kind: 'draw'; type: 'rectangle' | 'thought'; start: Point }
  | { kind: 'resize'; id: string; corner: Corner; grip: Point; changed: boolean }
  | { kind: 'sticker'; id: string }
  | { kind: 'mark'; id: string; start: Point; moved: boolean }

const DRAG_THRESHOLD = 4
const PIN_TOLERANCE = 12
const STICKER_RADIUS = 14
/** Wait this long after a click before dimming, so a double-click to edit doesn't flash. */
const DOUBLE_CLICK_WAIT = 220

/** How a marker on the map looks, to draw it under the pointer. */
function markLook(snap: Snapshot, placementId: string) {
  const owner = snap.placements.get(placementId)?.ownerId ?? ''
  const example = snap.examples.get(owner), marker = snap.markers.get(owner)
  const panel = snap.panels.get((example ?? marker)?.panelId ?? '')
  return panel ? { kind: panel.kind, symbol: example?.symbol ?? String(marker!.number), color: DARK[panel.color] } : null
}

export function fitMap(snap: Snapshot) {
  const { size } = ui()
  const bounds = boundsOf([...snap.nodes.values()].map((n) => boxOf(snap, n)))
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
  const clickTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(clickTimer.current), [])
  const cornerPress = useRef(-1000)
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
      if ((e.target as Element).closest('[data-scroll], textarea')) return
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

  // Copy items; paste items or images at the pointer.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea')) return
      const { view, size } = ui()
      if (pasteItems(map, e, pointer.current && toWorld(view, pointer.current))) return e.preventDefault()
      const files = [...(e.clipboardData?.files ?? [])]
      if (!files.length) return
      e.preventDefault()
      void addImages(map, files, toWorld(view, pointer.current ?? { x: size.w / 2, y: size.h / 2 }))
    }
    const onCopy = (e: ClipboardEvent) => {
      if (!(e.target as HTMLElement).closest?.('input, textarea') && !getSelection()?.toString()) copySelection(map, e)
    }
    window.addEventListener('paste', onPaste)
    window.addEventListener('copy', onCopy)
    return () => { window.removeEventListener('paste', onPaste); window.removeEventListener('copy', onCopy) }
  }, [map])

  const onPointerDown = (e: React.PointerEvent) => {
    const target = e.target as Element
    if (target.closest('[data-ui]')) return
    clearTimeout(clickTimer.current)
    const s = ui()
    const p = local(e)
    const w = toWorld(s.view, p)
    if (s.editing) {
      ;(document.activeElement as HTMLElement | null)?.blur()
      setUi({ editing: null })
    }
    if (e.button !== 0 && e.button !== 1) return
    // A press on a web address may become a click, which the browser must see to open the page.
    const web = e.button === 0 && s.tool === 'select' && !s.spaceHeld && !e.shiftKey && !!target.closest('[data-web]')
    if (!web) {
      e.preventDefault()
      board.current!.focus({ preventScroll: true })
      board.current!.setPointerCapture(e.pointerId)
    }

    if (e.button === 1 || s.tool === 'hand' || s.spaceHeld) {
      gesture.current = { kind: 'pan', last: p }
      setPanning(true)
      return
    }
    if (s.tool === 'rectangle' || s.tool === 'thought') {
      gesture.current = { kind: 'draw', type: s.tool, start: w }
      return
    }
    if (s.tool === 'question' || s.tool === 'star') return placeSticker(map, s.tool, w)

    const connect = target.closest('[data-connect]')?.getAttribute('data-connect') as Side | undefined
    const end = target.closest('[data-end]')?.getAttribute('data-end') as 'from' | 'to' | undefined
    const only = [...s.selection][0]
    const corner = target.closest('[data-resize]')?.getAttribute('data-resize') as Corner | undefined
    const sized = corner && only ? snap.nodes.get(only) : undefined
    if (corner && sized) {
      const b = boxOf(snap, sized)
      // Keep the pointer's offset from the corner, so the item doesn't jump when grabbed.
      const grip = { x: w.x - (corner[1] === 'e' ? b.x + b.w : b.x), y: w.y - (corner[0] === 's' ? b.y + b.h : b.y) }
      // Two quick presses on a corner. The browser reports the double-click on the board, not on the corner.
      const twice = performance.now() - cornerPress.current < 400
      if (twice && sized.type !== 'image') {
        if (sized.w || sized.h) map.resizeNode(only, { x: sized.x, y: sized.y }, false)
        return
      }
      gesture.current = { kind: 'resize', id: only, corner, grip, changed: false }
      return
    }
    if (connect && only) {
      gesture.current = { kind: 'link' }
      setUi({ linkDraft: { fixed: { kind: 'node', id: only }, to: w } })
      return
    }
    if (end && only) {
      const link = snap.links.get(only)
      if (!link) return
      const other = end === 'from' ? 'to' : 'from'
      gesture.current = { kind: 'link' }
      setUi({ linkDraft: { fixed: link[other], fixedPin: link[`${other}Pin`], to: w, relink: { linkId: only, end } } })
      return
    }

    const slack = 6 / s.view.zoom
    if (s.tool === 'link') {
      const from = nodeAt(snap, w, slack)
      if (!from) return
      gesture.current = { kind: 'link' }
      setUi({ linkDraft: { fixed: { kind: 'node', id: from.id }, fixedPin: pinForDrop(boxOf(snap, from), w, PIN_TOLERANCE / s.view.zoom), to: w } })
      return
    }

    const mark = target.closest('[data-mark]')?.getAttribute('data-mark')
    if (mark && snap.placements.has(mark)) {
      gesture.current = { kind: 'mark', id: mark, start: p, moved: false }
      select([mark])
      return
    }

    const sticker = stickerAt(snap, w, STICKER_RADIUS)
    const id = sticker?.id ?? nodeAt(snap, w)?.id ?? target.closest('[data-link]')?.getAttribute('data-link')
    if (id) {
      const wasSelected = s.selection.has(id)
      gesture.current = { kind: 'press', start: p, id, wasSelected, additive: e.shiftKey, web }
      if (!wasSelected) select(e.shiftKey ? [...s.selection, id] : [id])
    } else {
      const base = e.shiftKey ? s.selection : new Set<string>()
      gesture.current = { kind: 'marquee', start: w, base }
      select(base)
    }
  }

  /** What the link being drawn would attach to at `p`, if anything. */
  const linkTarget = (p: Point) => {
    const { linkDraft: draft, view } = ui()
    if (!draft) return null
    const { relink, fixed } = draft
    const at = attachAt(snap, p, view.zoom, {
      // A link starts at a node; only its other end may sit on another link.
      links: (id) => relink?.end !== 'from' && id !== fixed.id && !(relink && map.dependsOn(id, relink.linkId)),
    })
    return at && at.on.id !== fixed.id ? at : null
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
    } else if (g.kind === 'draw') {
      if (!ui().drawing && Math.hypot(w.x - g.start.x, w.y - g.start.y) * view.zoom < DRAG_THRESHOLD * 2) return
      setUi({ drawing: { type: g.type, box: { x: Math.min(g.start.x, w.x), y: Math.min(g.start.y, w.y), w: Math.abs(w.x - g.start.x), h: Math.abs(w.y - g.start.y), r: 0 } } })
    } else if (g.kind === 'resize') {
      const node = map.getSnapshot().nodes.get(g.id)
      if (!node) return
      const to = resizeTo(node, snap.categories, g.corner, { x: w.x - g.grip.x, y: w.y - g.grip.y })
      const now = layoutNode(node, snap.categories).box
      if (!g.changed && Math.abs(to.w - (node.w ?? now.w)) < 2 && Math.abs(to.h - (node.h ?? now.h)) < 2) return
      map.resizeNode(g.id, to, g.changed)
      g.changed = true
      if (!ui().resizing) setUi({ resizing: true })
    } else if (g.kind === 'mark') {
      if (!g.moved && Math.hypot(p.x - g.start.x, p.y - g.start.y) < DRAG_THRESHOLD) return
      g.moved = true
      const look = markLook(snap, g.id)
      if (look) setUi({ movingMark: g.id, ghost: { kind: 'mark', x: e.clientX, y: e.clientY, mark: look }, dropTarget: (overMap(e) && markTarget(map, look.kind, w)?.id) || null })
    } else if (g.kind === 'press') {
      if (Math.hypot(p.x - g.start.x, p.y - g.start.y) < DRAG_THRESHOLD) return
      if (snap.stickers.has(g.id)) {
        gesture.current = { kind: 'sticker', id: g.id }
        setUi({ movingSticker: { id: g.id, to: w } })
        return
      }
      const ids = new Set([...selection].filter((id) => snap.nodes.has(id)))
      if (!snap.nodes.has(g.id) || !ids.size) return
      if (g.web) board.current!.setPointerCapture(e.pointerId)
      gesture.current = { kind: 'move', start: g.start }
      setUi({ drag: { ids, dx: (p.x - g.start.x) / view.zoom, dy: (p.y - g.start.y) / view.zoom } })
    } else if (g.kind === 'move') {
      const { drag } = ui()
      if (drag) setUi({ drag: { ...drag, dx: (p.x - g.start.x) / view.zoom, dy: (p.y - g.start.y) / view.zoom } })
    } else if (g.kind === 'marquee') {
      if (!ui().marquee && Math.hypot(w.x - g.start.x, w.y - g.start.y) * view.zoom < DRAG_THRESHOLD) return
      const area = { x: Math.min(g.start.x, w.x), y: Math.min(g.start.y, w.y), w: Math.abs(w.x - g.start.x), h: Math.abs(w.y - g.start.y), r: 0 }
      const hits = new Set(g.base)
      for (const n of snap.nodes.values()) {
        const b = boxOf(snap, n)
        if (b.x < area.x + area.w && b.x + b.w > area.x && b.y < area.y + area.h && b.y + b.h > area.y) hits.add(n.id)
      }
      for (const [id, c] of routeAll(snap)) if (curveTouches(c, area)) hits.add(id)
      for (const st of snap.stickers.values()) {
        const q = stickerPoint(snap, routeAll(snap), st)
        if (q && contains(area, q)) hits.add(st.id)
      }
      setUi({ marquee: area, selection: hits })
    } else if (g.kind === 'link' && linkDraft) {
      setUi({ linkDraft: { ...linkDraft, to: w }, dropTarget: linkTarget(w)?.on.id ?? null })
    } else if (g.kind === 'sticker') {
      setUi({ movingSticker: { id: g.id, to: w }, dropTarget: attachAt(snap, w, view.zoom)?.on.id ?? null })
    }
  }

  const onPointerUp = (e: React.PointerEvent) => {
    const g = gesture.current
    gesture.current = null
    setPanning(false)
    if (!g) return
    const { drag, linkDraft, selection, view } = ui()
    if (g.kind === 'draw') {
      const box = ui().drawing?.box
      setUi({ drawing: null })
      if (box) placeNode(map, g.type, { x: box.x + box.w / 2, y: box.y + box.h / 2 }, { w: Math.round(Math.max(60, box.w)), h: Math.round(Math.max(36, box.h)) })
      else placeNode(map, g.type, g.start)
    } else if (g.kind === 'resize') {
      cornerPress.current = g.changed ? -1000 : performance.now()
      setUi({ resizing: false })
    } else if (g.kind === 'mark') {
      const look = markLook(snap, g.id), placement = snap.placements.get(g.id)
      setUi({ movingMark: null, ghost: null, dropTarget: null })
      if (!look || !placement) return
      if (g.moved) {
        const on = overMap(e) ? markTarget(map, look.kind, toWorld(view, local(e))) : null
        // Let go over nothing: the marker goes back to its panel.
        if (on) map.movePlacement(g.id, on)
        else map.remove([g.id])
        select([])
      } else if (look.kind === 'analysis') {
        setFilters({ example: placement.ownerId, node: null })
        setUi({ popup: { kind: 'card', placementId: g.id } })
      } else setFilters({ marker: placement.ownerId, node: null })
    } else if (g.kind === 'press') {
      if (g.additive && g.wasSelected) select([...selection].filter((id) => id !== g.id))
      else if (!g.additive) {
        select([g.id])
        if (g.web) return
        if (snap.nodes.has(g.id)) clickTimer.current = setTimeout(() => setFilters({ node: g.id }), DOUBLE_CLICK_WAIT)
        else if (snap.links.has(g.id)) setUi({ popup: { kind: 'link', id: g.id } })
        else if (snap.stickers.get(g.id)?.kind === 'question') setUi({ popup: { kind: 'note', id: g.id } })
      }
    } else if (g.kind === 'move' && drag) {
      map.moveNodes(drag.ids, Math.round(drag.dx), Math.round(drag.dy))
      setUi({ drag: null })
    } else if (g.kind === 'marquee') {
      // A click on an empty spot, as opposed to drawing a selection box.
      if (!ui().marquee && !e.shiftKey) clearFilters()
      setUi({ marquee: null })
    } else if (g.kind === 'link' && linkDraft) {
      const at = linkTarget(toWorld(view, local(e)))
      const { relink, fixed, fixedPin } = linkDraft
      setUi({ linkDraft: null, dropTarget: null })
      if (!at) return
      const id = relink?.linkId ?? map.addLink(fixed, at.on, fixedPin, at.pin)
      if (relink) map.reattach(relink.linkId, relink.end, at.on, at.pin)
      if (id) setUi({ tool: 'select', selection: new Set([id]), popup: relink ? null : { kind: 'link', id } })
    } else if (g.kind === 'sticker') {
      const at = attachAt(snap, toWorld(view, local(e)), view.zoom, { snapToBorder: true })
      if (at) map.moveSticker(g.id, at.on, at.pin)
      setUi({ movingSticker: null, dropTarget: null })
    }
  }

  /** The system took the pointer away: drop the gesture without changing the map. */
  const onPointerCancel = () => {
    gesture.current = null
    setPanning(false)
    setUi({ ...NO_GESTURE, ghost: null })
  }

  const cursor = panning ? 'grabbing' : tool === 'hand' || spaceHeld ? 'grab' : tool === 'select' && !dropping ? 'default' : 'crosshair'
  return (
    <div
      ref={board} className="board" style={{ cursor }} tabIndex={-1} aria-label="Map"
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}
      onDoubleClick={(e) => {
        clearTimeout(clickTimer.current)
        if ((e.target as Element).closest('[data-ui]') || ui().tool !== 'select') return
        const p = toWorld(ui().view, local(e))
        if (performance.now() - cornerPress.current < 600) return
        if (stickerAt(snap, p, STICKER_RADIUS) || (e.target as Element).closest('[data-mark]')) return
        const n = nodeAt(snap, p)
        const linkId = !n && [...ui().selection][0]
        if (linkId && snap.links.has(linkId)) setUi({ popup: { kind: 'link', id: linkId, editLabel: true } })
        if (n) setUi({ editing: { id: n.id, isNew: false }, selection: new Set([n.id]) })
      }}
      onContextMenu={(e) => {
        if ((e.target as Element).closest('input, textarea')) return
        e.preventDefault()
        if ((e.target as Element).closest('[data-ui]')) return
        onPointerCancel()
        const p = local(e)
        const n = nodeAt(snap, toWorld(ui().view, p))
        if (!n) return
        if (!ui().selection.has(n.id)) select([n.id])
        setUi({ popup: { kind: 'menu', at: p } })
      }}
      onDragStart={(e) => e.preventDefault()}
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
      <QueryResults snap={snap} />
      <FilterStatus snap={snap} />
      <ZoomBar snap={snap} />
      <MiniMap snap={snap} />
    </div>
  )
}

/** Says that part of the map is dimmed, and offers a way back. */
function FilterStatus({ snap }: { snap: Snapshot }) {
  const lit = currentHighlight(snap, useUi((s) => s.filters))
  return (
    <div className="filter-status" data-ui role="status">
      {lit && <div>Highlighting {lit.nodes.size} of {snap.nodes.size} <button onClick={clearFilters}>Show all</button></div>}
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
