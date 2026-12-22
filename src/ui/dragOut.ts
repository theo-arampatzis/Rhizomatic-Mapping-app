import { toWorld } from '../geometry/view'
import type { Point } from '../model/types'
import { setUi, ui, type Ghost } from './store'

/**
 * Drag something from the toolbar or legend onto the map. A press that doesn't
 * move is left alone, so the same button can also be clicked.
 */
export function dragOut(down: React.PointerEvent, ghost: Omit<Ghost, 'x' | 'y'>, over: (p: Point) => string | null, drop: (p: Point) => void) {
  if (down.button !== 0) return
  let dragging = false
  const mapPoint = (e: PointerEvent) => {
    const r = document.querySelector('.board')!.getBoundingClientRect()
    const p = { x: e.clientX - r.left, y: e.clientY - r.top }
    return p.x >= 0 && p.y >= 0 && p.x <= r.width && p.y <= r.height ? toWorld(ui().view, p) : null
  }
  const move = (e: PointerEvent) => {
    if (!dragging && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 6) return
    dragging = true
    const p = mapPoint(e)
    setUi({ ghost: { ...ghost, x: e.clientX, y: e.clientY }, dropTarget: p && over(p), popup: null })
  }
  const finish = (e: PointerEvent) => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', finish)
    window.removeEventListener('pointercancel', finish)
    setUi({ ghost: null, dropTarget: null })
    const p = mapPoint(e)
    if (dragging && p && e.type === 'pointerup') drop(p)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', finish)
  window.addEventListener('pointercancel', finish)
}
