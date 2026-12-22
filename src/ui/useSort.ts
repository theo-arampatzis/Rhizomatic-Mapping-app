import { useRef, useState } from 'react'

/**
 * Reorder items inside a container by dragging. Items carry `data-sort` with
 * their id. A press that doesn't move is left alone, so items can be clicked.
 */
export function useSort(direction: 'column' | 'flow', move: (id: string, before: string | null) => void) {
  const container = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<{ id: string; before: string | null } | null>(null)

  const start = (id: string) => (down: React.PointerEvent) => {
    if (down.button !== 0) return
    down.stopPropagation()
    let current: { id: string; before: string | null } | null = null
    const onMove = (e: PointerEvent) => {
      if (!current && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 5) return
      const items = [...container.current!.querySelectorAll<HTMLElement>(':scope > [data-sort]')]
      const next = items.find((el) => {
        const r = el.getBoundingClientRect()
        if (direction === 'column') return e.clientY < r.top + r.height / 2
        return e.clientY < r.top || (e.clientY <= r.bottom + 3 && e.clientX < r.left + r.width / 2)
      })
      current = { id, before: next?.dataset.sort ?? null }
      setState(current)
    }
    const finish = (e: PointerEvent) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      setState(null)
      if (!current) return
      // Swallow the click that follows a drag.
      const swallow = (c: Event) => { c.stopPropagation(); c.preventDefault() }
      window.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', swallow, true))
      if (e.type === 'pointerup') move(id, current.before)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
  }

  const classOf = (id: string) => `${state?.id === id ? ' sorting' : ''}${state && state.before === id && state.id !== id ? ' insert-before' : ''}`
  return { container, start, classOf, atEnd: !!state && state.before === null }
}
