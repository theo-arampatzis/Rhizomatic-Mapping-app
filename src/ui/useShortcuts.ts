import { useEffect } from 'react'
import type { MapDoc } from '../model/mapDoc'
import { fitMap, zoomBy } from './Board'
import { select, setUi, ui, type Tool } from './store'

const TOOLS: Record<string, Tool> = { v: 'select', h: 'hand', r: 'rectangle', t: 'thought', l: 'link' }
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

export function useShortcuts(map: MapDoc) {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest?.('input, textarea')) return
      const s = ui()
      const busy = !!(s.drag || s.linkDraft || s.marquee)
      const key = e.key.toLowerCase()
      if (e.ctrlKey || e.metaKey) {
        if (key === 'z' || key === 'y') {
          e.preventDefault()
          if (busy) return
          if (key === 'y' || e.shiftKey) map.redo()
          else map.undo()
        } else if (key === 'a') {
          e.preventDefault()
          const { nodes, links } = map.getSnapshot()
          select([...nodes.keys(), ...links.keys()])
        } else if (key === '=' || key === '+') { e.preventDefault(); zoomBy(1.25) }
        else if (key === '-') { e.preventDefault(); zoomBy(1 / 1.25) }
        else if (key === '0') { e.preventDefault(); zoomBy(1 / s.view.zoom) }
        return
      }
      if (e.altKey) return
      if (key === ' ') {
        if (target.closest?.('button')) return
        e.preventDefault()
        if (!s.spaceHeld) setUi({ spaceHeld: true })
      } else if (key === 'delete' || key === 'backspace') {
        if (busy || !s.selection.size) return
        e.preventDefault()
        map.remove(s.selection)
        select([])
      } else if (key === 'escape') {
        setUi({ tool: 'select', selection: new Set(), linkDraft: null, drag: null, marquee: null })
      } else if (key === 'enter' && s.selection.size === 1 && !target.closest?.('button')) {
        const node = map.getSnapshot().nodes.get([...s.selection][0])
        if (node && node.type !== 'image') { e.preventDefault(); setUi({ editing: { id: node.id, isNew: false } }) }
      } else if (ARROWS[e.key]) {
        e.preventDefault()
        if (busy) return
        const [x, y] = ARROWS[e.key]
        const step = e.shiftKey ? 10 : 2
        if (s.selection.size) map.moveNodes(s.selection, x * step, y * step)
        else setUi({ view: { ...s.view, tx: s.view.tx - x * 60, ty: s.view.ty - y * 60 } })
      } else if (key === '+' || key === '=') zoomBy(1.25)
      else if (key === '-') zoomBy(1 / 1.25)
      else if (key === '0') zoomBy(1 / s.view.zoom)
      else if (key === '1') fitMap(map.getSnapshot())
      else if (TOOLS[key] && !busy) setUi({ tool: TOOLS[key] })
    }
    const up = (e: KeyboardEvent) => { if (e.key === ' ') setUi({ spaceHeld: false }) }
    const blur = () => setUi({ spaceHeld: false })
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [map])
}
