import { useRef, useState } from 'react'
import { toWorld } from '../geometry/view'
import type { MapDoc } from '../model/mapDoc'
import { addImages } from './images'
import { placeNode, setUi, ui, useUi, type Tool } from './store'

const ICONS = {
  rectangle: <rect x="3" y="5" width="18" height="14" rx="1" />,
  thought: <rect x="2.5" y="6" width="19" height="12" rx="6" />,
  link: <path d="M4 18c7 0 6-11 14-11M14.5 3.5 18.5 7l-4 3.5" />,
  image: <><rect x="3" y="4.5" width="18" height="15" rx="1.5" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="m4 18 5.5-5 3.5 3 3-2.5 4.5 4" /></>,
}

const SHORTCUTS: [string, string][] = [
  ['Edit text', 'Double-click'], ['Select several', 'Shift + click'], ['Move around', 'Space + drag'],
  ['Delete', 'Del'], ['Undo', 'Ctrl Z'], ['Redo', 'Ctrl Shift Z'], ['Show whole map', '1'],
]
const isMac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform)

export function Sidebar({ map }: { map: MapDoc }) {
  const tool = useUi((s) => s.tool)
  const file = useRef<HTMLInputElement>(null)
  const [ghost, setGhost] = useState<{ type: 'rectangle' | 'thought'; x: number; y: number } | null>(null)

  /** A press that moves drags a new node onto the map; one that doesn't picks the tool. */
  const startDrag = (type: 'rectangle' | 'thought') => (down: React.PointerEvent) => {
    if (down.button !== 0) return
    let dragging = false
    const move = (e: PointerEvent) => {
      if (!dragging && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 6) return
      dragging = true
      setGhost({ type, x: e.clientX, y: e.clientY })
    }
    const finish = (e: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      setGhost(null)
      if (!dragging || e.type === 'pointercancel') return
      const r = document.querySelector('.board')!.getBoundingClientRect()
      const p = { x: e.clientX - r.left, y: e.clientY - r.top }
      if (p.x >= 0 && p.y >= 0 && p.x <= r.width && p.y <= r.height) placeNode(map, type, toWorld(ui().view, p))
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
  }

  const button = (id: keyof typeof ICONS, label: string, title: string, props: React.ComponentProps<'button'>) => (
    <button className={tool === id ? 'tool on' : 'tool'} aria-pressed={id === 'image' ? undefined : tool === id} title={title} {...props}>
      <svg viewBox="0 0 24 24">{ICONS[id]}</svg>
      {label}
    </button>
  )
  const toggle = (t: Tool) => () => setUi({ tool: ui().tool === t ? 'select' : t })

  return (
    <aside className="sidebar">
      <div className="tools">
        {button('rectangle', 'Rectangle', 'Drag onto the map, or click and then click the map (R)', { onPointerDown: startDrag('rectangle'), onClick: toggle('rectangle') })}
        {button('thought', 'Thought', 'Drag onto the map, or click and then click the map (T)', { onPointerDown: startDrag('thought'), onClick: toggle('thought') })}
        {button('link', 'Link', 'Drag from one item to another (L)', { onClick: toggle('link') })}
        {button('image', 'Image', 'Upload images, or paste them with Ctrl+V', { onClick: () => file.current?.click() })}
      </div>
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => {
        const { view, size } = ui()
        void addImages(map, [...(e.target.files ?? [])], toWorld(view, { x: size.w / 2, y: size.h / 2 }))
        e.target.value = ''
      }} />
      <dl className="shortcuts">
        {SHORTCUTS.map(([what, keys]) => (
          <div key={what}><dt>{what}</dt><dd>{isMac ? keys.replace('Ctrl', '⌘') : keys}</dd></div>
        ))}
      </dl>
      {ghost && <div className={`ghost ${ghost.type}`} style={{ left: ghost.x, top: ghost.y }} />}
    </aside>
  )
}
