import { useEffect, useLayoutEffect, useRef } from 'react'
import { boxOf, routeAll } from '../geometry/routing'
import { FONT_SIZE, LINE_HEIGHT, layoutNode, nodeFill } from '../geometry/text'
import { boundsOf } from '../geometry/view'
import type { MapDoc, Snapshot } from '../model/mapDoc'
import { LIGHT } from '../model/palette'
import type { NodeData } from '../model/types'
import { MapPopups } from './popups'
import { setUi, useUi } from './store'

function TextEditor({ map, snap, node, isNew }: { map: MapDoc; snap: Snapshot; node: NodeData; isNew: boolean }) {
  const view = useUi((s) => s.view)
  const ref = useRef<HTMLTextAreaElement>(null)
  // The first change starts an undo step, unless the node itself was just added.
  const merge = useRef(isNew)
  const { box, lines, textTop } = layoutNode(node, snap.categories)
  const height = lines.length * LINE_HEIGHT

  useLayoutEffect(() => { ref.current?.focus(); ref.current?.select() }, [])
  // The box grows with its text; keep the browser from scrolling inside it.
  useEffect(() => { if (ref.current) ref.current.scrollTop = 0 })

  return (
    <textarea
      ref={ref}
      className={`node-editor ${node.type}`}
      aria-label="Node text"
      value={node.text}
      onChange={(e) => { map.setText(node.id, e.target.value, merge.current); merge.current = true }}
      onBlur={() => setUi({ editing: null })}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing)) {
          e.preventDefault()
          setUi({ editing: null })
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        width: box.w - 8, height, fontSize: FONT_SIZE, lineHeight: `${LINE_HEIGHT}px`,
        padding: `0 ${node.type === 'thought' ? 20 : 12}px`,
        transform: `translate(${view.tx + (box.x + 4) * view.zoom}px, ${view.ty + (box.y + textTop) * view.zoom}px) scale(${view.zoom})`,
      }}
    />
  )
}

/** Sets the background of the selected nodes: white, or any category's color. */
function FillBar({ map, snap, nodes }: { map: MapDoc; snap: Snapshot; nodes: NodeData[] }) {
  const view = useUi((s) => s.view)
  const size = useUi((s) => s.size)
  const bounds = boundsOf(nodes.map((n) => boxOf(snap, n)))!
  const fills = new Set(nodes.map((n) => nodeFill(n, snap.categories)))
  const current = fills.size === 1 ? [...fills][0] : undefined
  const ids = nodes.map((n) => n.id)
  const tabs = nodes.some((n) => boxOf(snap, n).tabsTop) ? 26 * view.zoom : 0
  const above = view.ty + bounds.y * view.zoom - 72 - tabs
  const top = above > 8 ? above : view.ty + (bounds.y + bounds.h) * view.zoom + 36
  // Stay inside the board while its nodes are, at least partly.
  const half = (58 + (snap.categories.size + 1) * 26) / 2 + 8
  const center = view.tx + (bounds.x + bounds.w / 2) * view.zoom
  const reach = (bounds.w / 2) * view.zoom
  const left = center + reach < 0 || center - reach > size.w ? center : Math.max(half, Math.min(size.w - half, center))
  return (
    <div className="fillbar" data-ui style={{ left, top }}>
      Fill
      <button aria-label="White" title="White" aria-pressed={current === null} style={{ background: '#fff' }} onClick={() => map.setFill(ids, 'white')} />
      {[...snap.categories.values()].sort((a, b) => a.z - b.z).map((c) => (
        <button key={c.id} aria-label={c.name} title={c.name} aria-pressed={current === LIGHT[c.color]} style={{ background: LIGHT[c.color] }} onClick={() => map.setFill(ids, c.id)} />
      ))}
    </div>
  )
}

/** Controls drawn over the map at a constant size, whatever the zoom. */
export function Overlay({ map, snap }: { map: MapDoc; snap: Snapshot }) {
  const { view, selection, editing, drag, linkDraft, tool, marquee, ghost, movingSticker, movingMark, popup } = useUi()
  const editingNode = editing && snap.nodes.get(editing.id)
  const only = selection.size === 1 ? [...selection][0] : null
  const idle = !drag && !linkDraft && !editing && !marquee && !ghost && !movingSticker && !movingMark && tool === 'select'
  const node = idle && only ? snap.nodes.get(only) : undefined
  const curve = idle && only && snap.links.has(only) ? routeAll(snap).get(only) : undefined

  const at = (x: number, y: number) => ({ left: view.tx + x * view.zoom, top: view.ty + y * view.zoom })
  const box = node && boxOf(snap, node)
  const filling = idle && !popup && snap.categories.size ? [...selection].map((id) => snap.nodes.get(id)).filter((n) => !!n) : []
  const gap = 18 / view.zoom
  const past = (tabs?: number) => (tabs && box && tabs > box.w / 2 - 6 ? 26 : 0) // clear of marker tabs
  const dots = box && ([
    ['top', box.x + box.w / 2, box.y - gap - past(box.tabsTop)], ['bottom', box.x + box.w / 2, box.y + box.h + gap + past(box.tabsBottom)],
    ['left', box.x - gap, box.y + box.h / 2], ['right', box.x + box.w + gap, box.y + box.h / 2],
  ] as const)

  return (
    <div className="overlay">
      {dots?.map(([side, x, y]) => (
        <div key={side} className="handle connect" style={at(x, y)} data-connect={side} title="Drag to another item to link them" />
      ))}
      {curve && (
        <>
          <div className="handle end" style={at(curve.a.x, curve.a.y)} data-end="from" title="Drag to attach elsewhere" />
          <div className="handle end" style={at(curve.b.x, curve.b.y)} data-end="to" title="Drag to attach elsewhere" />
        </>
      )}
      {filling.length > 0 && <FillBar map={map} snap={snap} nodes={filling} />}
      <MapPopups map={map} snap={snap} />
      {editing && editingNode && <TextEditor key={editing.id} map={map} snap={snap} node={editingNode} isNew={editing.isNew} />}
    </div>
  )
}
