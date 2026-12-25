import { useRef } from 'react'
import { attachAt } from '../geometry/routing'
import { toWorld } from '../geometry/view'
import type { MapDoc, Snapshot } from '../model/mapDoc'
import { dragOut } from './dragOut'
import { MarkSvg } from './marks'
import { addImages } from './images'
import { Legend, Questions } from './Legend'
import { placeSticker, StickerIcon } from './stickers'
import { placeNode, setUi, ui, useUi, type Ghost, type Tool } from './store'

const ICONS = {
  rectangle: <rect x="3" y="5" width="18" height="14" rx="1" />,
  thought: <rect x="2.5" y="6" width="19" height="12" rx="6" />,
  link: <path className="sharp" d="M4.5 20.5A12.5 12.5 0 0 1 17 8h3M15.3 2.8 20.5 8l-5.2 5.2" />,
  image: <><rect x="3" y="4.5" width="18" height="15" rx="1.5" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="m4 18 5.5-5 3.5 3 3-2.5 4.5 4" /></>,
  question: <g transform="translate(12 12) scale(.95)"><StickerIcon kind="question" /></g>,
  star: <g transform="translate(12 12)"><StickerIcon kind="star" /></g>,
}

export function Sidebar({ map, snap }: { map: MapDoc; snap: Snapshot }) {
  const tool = useUi((s) => s.tool)
  const file = useRef<HTMLInputElement>(null)

  const button = (id: keyof typeof ICONS, label: string, title: string, props: React.ComponentProps<'button'>) => (
    <button className={tool === id ? 'tool on' : 'tool'} aria-pressed={id === 'image' ? undefined : tool === id} title={title} {...props}>
      <svg viewBox="0 0 24 24">{ICONS[id]}</svg>
      {label}
    </button>
  )
  const toggle = (t: Tool) => () => setUi({ tool: ui().tool === t ? 'select' : t })
  const node = (type: 'rectangle' | 'thought') => ({
    onClick: toggle(type),
    onPointerDown: (e: React.PointerEvent) => dragOut(e, { kind: type }, () => null, (p) => placeNode(map, type, p)),
  })
  const sticker = (kind: 'question' | 'star') => ({
    onClick: toggle(kind),
    onPointerDown: (e: React.PointerEvent) => dragOut(e, { kind },
      (p) => attachAt(map.getSnapshot(), p, ui().view.zoom)?.on.id ?? null, (p) => placeSticker(map, kind, p)),
  })

  return (
    <aside className="sidebar">
      <div className="scroll">
        <div className="tools">
          {button('rectangle', 'Rectangle', 'Drag onto the map, or click here and then click or draw on the map (R)', node('rectangle'))}
          {button('thought', 'Thought', 'Drag onto the map, or click here and then click or draw on the map (T)', node('thought'))}
          {button('image', 'Image', 'Upload images, or paste them with Ctrl+V', { onClick: () => file.current?.click() })}
          {button('link', 'Link', 'Drag from one item to another item or link (L)', { onClick: toggle('link') })}
          {button('question', 'Question', 'Drag onto an item or a link (Q)', sticker('question'))}
          {button('star', 'Star', 'Drag onto an item or a link (S)', sticker('star'))}
        </div>
        <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => {
          const { view, size } = ui()
          void addImages(map, [...(e.target.files ?? [])], toWorld(view, { x: size.w / 2, y: size.h / 2 }))
          e.target.value = ''
        }} />
        <Legend map={map} snap={snap} />
      </div>
      <Questions snap={snap} />
    </aside>
  )
}

/** Turns solid when it is over something it can be dropped on. */
function GhostMark({ ghost }: { ghost: Ghost }) {
  const valid = useUi((s) => !!s.dropTarget)
  return <div className={valid ? 'ghost ghost-mark valid' : 'ghost ghost-mark'} style={{ left: ghost.x, top: ghost.y }}><MarkSvg {...ghost.mark!} /></div>
}

/** What the pointer carries while dragging out of the sidebar. */
export function GhostView() {
  const ghost = useUi((s) => s.ghost)
  if (!ghost) return null
  const style = { left: ghost.x, top: ghost.y }
  if (ghost.kind === 'category') return <span className="ghost category" style={{ ...style, background: ghost.color }}>{ghost.name}</span>
  if (ghost.kind === 'item') return <span className="ghost category item-ghost" style={{ ...style, background: ghost.color }}>{ghost.name}</span>
  if (ghost.kind === 'mark') return <GhostMark ghost={ghost} />
  if (ghost.kind === 'question' || ghost.kind === 'star') {
    return <svg className="ghost sticker-ghost" style={style} viewBox="-15 -15 30 30"><StickerIcon kind={ghost.kind} /></svg>
  }
  return <div className={`ghost ${ghost.kind}`} style={style} />
}
