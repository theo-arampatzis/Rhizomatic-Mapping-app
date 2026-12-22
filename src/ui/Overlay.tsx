import { useEffect, useLayoutEffect, useRef } from 'react'
import { FONT_SIZE, LINE_HEIGHT, layoutNode } from '../geometry/text'
import type { MapDoc, Snapshot } from '../model/mapDoc'
import type { NodeData } from '../model/types'
import { setUi, useUi } from './store'
import { currentCurves } from './World'

function TextEditor({ map, node, isNew }: { map: MapDoc; node: NodeData; isNew: boolean }) {
  const view = useUi((s) => s.view)
  const ref = useRef<HTMLTextAreaElement>(null)
  // The first change starts an undo step, unless the node itself was just added.
  const merge = useRef(isNew)
  const { box, lines } = layoutNode(node)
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
        transform: `translate(${view.tx + (box.x + 4) * view.zoom}px, ${view.ty + (node.y - height / 2) * view.zoom}px) scale(${view.zoom})`,
      }}
    />
  )
}

/** Controls drawn over the map at a constant size, whatever the zoom. */
export function Overlay({ map, snap }: { map: MapDoc; snap: Snapshot }) {
  const { view, selection, editing, drag, linkDraft, tool } = useUi()
  const editingNode = editing && snap.nodes.get(editing.id)
  const only = selection.size === 1 ? [...selection][0] : null
  const idle = !drag && !linkDraft && !editing && tool === 'select'
  const node = idle && only ? snap.nodes.get(only) : undefined
  const curve = idle && only && snap.links.has(only) ? currentCurves(snap).get(only) : undefined

  const at = (x: number, y: number) => ({ left: view.tx + x * view.zoom, top: view.ty + y * view.zoom })
  const box = node && layoutNode(node).box
  const gap = 18 / view.zoom
  const dots = box && ([
    ['top', box.x + box.w / 2, box.y - gap], ['bottom', box.x + box.w / 2, box.y + box.h + gap],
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
      {editing && editingNode && <TextEditor key={editing.id} map={map} node={editingNode} isNew={editing.isNew} />}
    </div>
  )
}
