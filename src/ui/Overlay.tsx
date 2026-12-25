import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { boxOf, routeAll } from '../geometry/routing'
import { FONT_SIZE, FONT_SIZES, isItalic, layoutNode, nodeFill } from '../geometry/text'
import { boundsOf } from '../geometry/view'
import type { MapDoc, Snapshot } from '../model/mapDoc'
import { LIGHT } from '../model/palette'
import type { NodeData } from '../model/types'
import { Cropper } from './Cropper'
import { CropIcon } from './icons'
import { textStyle } from './NodeView'
import { MapPopups } from './popups'
import { setUi, useUi } from './store'

function TextEditor({ map, snap, node, isNew }: { map: MapDoc; snap: Snapshot; node: NodeData; isNew: boolean }) {
  const view = useUi((s) => s.view)
  const ref = useRef<HTMLTextAreaElement>(null)
  // The first change starts an undo step, unless the node itself was just added.
  const merge = useRef(isNew)
  const { box, lines, textTop, fontSize, lineHeight, side } = layoutNode(node, snap.categories)
  const height = Math.max(1, lines.length) * lineHeight

  useLayoutEffect(() => { ref.current?.focus(); ref.current?.select() }, [])
  // The box grows with its text; keep the browser from scrolling inside it.
  useEffect(() => { if (ref.current) ref.current.scrollTop = 0 })

  return (
    <textarea
      ref={ref}
      className={`node-editor ${node.type}${lines.length ? '' : ' starting'}`}
      placeholder={node.type === 'image' ? 'Text' : undefined}
      aria-label="Node text"
      value={node.text}
      onChange={(e) => { map.setText(node.id, e.target.value, merge.current); merge.current = true }}
      onBlur={() => setUi({ editing: null })}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (formatKey(map, [node], e.nativeEvent)) return
        if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing)) {
          e.preventDefault()
          setUi({ editing: null })
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        width: box.w - 8, height, fontSize, lineHeight: `${lineHeight}px`, ...textStyle(node),
        padding: `0 ${Math.max(0, side - 7)}px`,
        transform: `translate(${view.tx + (box.x + 4) * view.zoom}px, ${view.ty + (box.y + textTop) * view.zoom}px) scale(${view.zoom})`,
      }}
    />
  )
}

const FORMATS = [['bold', 'B', 'Bold', 'b'], ['italic', 'I', 'Italic', 'i'], ['underline', 'U', 'Underline', 'u'], ['strike', 'S', 'Strikethrough', null]] as const
type Format = (typeof FORMATS)[number][0]
const hasFormat = (n: NodeData, key: Format) => (key === 'italic' ? isItalic(n) : !!n[key])
/** On for all nodes, or off if all of them have it already. */
const toggleFormat = (map: MapDoc, nodes: NodeData[], key: Format) => map.setFormat(nodes.map((n) => n.id), key, !nodes.every((n) => hasFormat(n, key)))

/** Ctrl+B, Ctrl+I and Ctrl+U. */
export function formatKey(map: MapDoc, nodes: NodeData[], e: KeyboardEvent): boolean {
  const format = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && FORMATS.find((f) => f[3] === e.key.toLowerCase())
  if (!format || !nodes.length) return false
  e.preventDefault()
  toggleFormat(map, nodes, format[0])
  return true
}

/** Tools for the selected nodes: background, text size, and for a picture its crop and text. */
function ItemBar({ map, snap, nodes }: { map: MapDoc; snap: Snapshot; nodes: NodeData[] }) {
  const view = useUi((s) => s.view)
  const size = useUi((s) => s.size)
  const bar = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(200)
  useLayoutEffect(() => setWidth(bar.current!.offsetWidth))

  const bounds = boundsOf(nodes.map((n) => boxOf(snap, n)))!
  const fills = new Set(nodes.map((n) => nodeFill(n, snap.categories)))
  const current = fills.size === 1 ? [...fills][0] : undefined
  const ids = nodes.map((n) => n.id)
  const tabs = nodes.some((n) => boxOf(snap, n).tabsTop) ? 26 * view.zoom : 0
  const above = view.ty + bounds.y * view.zoom - 72 - tabs
  const top = above > 8 ? above : view.ty + (bounds.y + bounds.h) * view.zoom + 36
  // Stay inside the board while its nodes are, at least partly.
  const half = width / 2 + 8
  const center = view.tx + (bounds.x + bounds.w / 2) * view.zoom
  const reach = (bounds.w / 2) * view.zoom
  const left = center + reach < 0 || center - reach > size.w ? center : Math.max(half, Math.min(size.w - half, center))

  const withText = nodes.filter((n) => n.type !== 'image' || n.text)
  const sizes = withText.map((n) => n.fontSize ?? FONT_SIZE)
  const step = (by: 1 | -1) => map.setFontSizes(new Map(withText.map((n, i) => {
    const at = FONT_SIZES.indexOf(sizes[i])
    return [n.id, FONT_SIZES[Math.max(0, Math.min(FONT_SIZES.length - 1, at + by))]]
  })))
  const picture = nodes.length === 1 && nodes[0].type === 'image' ? nodes[0] : null
  return (
    <div ref={bar} className="fillbar" data-ui style={{ left, top }}>
      {snap.categories.size > 0 && (
        <>
          Fill
          <button aria-label="White" title="White" aria-pressed={current === null} style={{ background: '#fff' }} onClick={() => map.setFill(ids, 'white')} />
          {[...snap.categories.values()].sort((a, b) => a.z - b.z).map((c) => (
            <button key={c.id} aria-label={c.name} title={c.name} aria-pressed={current === LIGHT[c.color]} style={{ background: LIGHT[c.color] }} onClick={() => map.setFill(ids, c.id)} />
          ))}
          {(withText.length > 0 || picture) && <i />}
        </>
      )}
      {withText.length > 0 && (
        <>
          <span className="letter" aria-hidden>A</span>
          <button className="step" aria-label="Larger text" title="Larger text" disabled={Math.min(...sizes) >= FONT_SIZES.at(-1)!} onClick={() => step(1)}>+</button>
          <button className="step" aria-label="Smaller text" title="Smaller text" disabled={Math.max(...sizes) <= FONT_SIZES[0]} onClick={() => step(-1)}>−</button>
          {FORMATS.map(([key, letter, name]) => (
            <button key={key} className={`step format ${key}`} aria-label={name} title={name} aria-pressed={withText.every((n) => hasFormat(n, key))} onClick={() => toggleFormat(map, withText, key)}>{letter}</button>
          ))}
        </>
      )}
      {picture && (
        <>
          <button className="text-button" onClick={() => setUi({ editing: { id: picture.id, isNew: false } })}>{picture.text ? 'Edit text' : 'Add text'}</button>
          <button className="text-button" onClick={() => setUi({ cropping: picture.id })}><CropIcon /> Crop</button>
        </>
      )}
    </div>
  )
}

const CORNERS = ['nw', 'ne', 'sw', 'se'] as const

/** Controls drawn over the map at a constant size, whatever the zoom. */
export function Overlay({ map, snap }: { map: MapDoc; snap: Snapshot }) {
  const { view, selection, editing, drag, linkDraft, tool, marquee, ghost, movingSticker, movingMark, popup, drawing, resizing, cropping } = useUi()
  const editingNode = editing && snap.nodes.get(editing.id)
  const only = selection.size === 1 ? [...selection][0] : null
  const idle = !drag && !linkDraft && !editing && !marquee && !ghost && !movingSticker && !movingMark && !drawing && !cropping && tool === 'select'
  const node = idle && !resizing && only ? snap.nodes.get(only) : undefined
  const curve = idle && only && snap.links.has(only) ? routeAll(snap).get(only) : undefined

  const at = (x: number, y: number) => ({ left: view.tx + x * view.zoom, top: view.ty + y * view.zoom })
  const box = node && boxOf(snap, node)
  const filling = idle && !resizing && !popup ? [...selection].map((id) => snap.nodes.get(id)).filter((n) => !!n) : []
  // Corners stay available while typing, so that a new item can be sized at once.
  const sized = editingNode || (idle && only ? snap.nodes.get(only) : undefined)
  const outer = sized && boxOf(snap, sized)
  const cropNode = cropping ? snap.nodes.get(cropping) : undefined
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
      {outer && CORNERS.map((c) => (
        <div key={c} className={`handle corner ${c}`} data-resize={c} title="Drag to change the size. Double-click for the automatic size."
          style={at(outer.x + (c[1] === 'e' ? outer.w : 0), outer.y + (c[0] === 's' ? outer.h : 0))} />
      ))}
      {curve && (
        <>
          <div className="handle end" style={at(curve.a.x, curve.a.y)} data-end="from" title="Drag to attach elsewhere" />
          <div className="handle end" style={at(curve.b.x, curve.b.y)} data-end="to" title="Drag to attach elsewhere" />
        </>
      )}
      {filling.length > 0 && <ItemBar map={map} snap={snap} nodes={filling} />}
      {cropNode && <Cropper key={cropNode.id} map={map} snap={snap} node={cropNode} />}
      <MapPopups map={map} snap={snap} />
      {editing && editingNode && <TextEditor key={editing.id} map={map} snap={snap} node={editingNode} isNew={editing.isNew} />}
    </div>
  )
}
