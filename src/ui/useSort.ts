import { useRef, useState } from 'react'
import { swallowClick } from './dragOut'
import { setUi, ui } from './store'

/**
 * Reorder items inside a container by dragging. Items carry `data-sort` with
 * their id. A press that doesn't move is left alone, so items can be clicked.
 */
export function useSort(direction: 'column' | 'flow', move: (id: string, before: string | null) => void) {
  const container = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<{ id: string; before: string | null } | null>(null)

  /** `ghost` follows the pointer, to show what is being moved. */
  const start = (id: string, ghost?: { name: string; color: string }) => (down: React.PointerEvent) => {
    if (down.button !== 0) return
    down.stopPropagation()
    let current: { id: string; before: string | null } | null = null
    const onMove = (e: PointerEvent) => {
      if (!current && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 5) return
      const items = [...container.current!.querySelectorAll<HTMLElement>(':scope > [data-sort]')]
      let next = items.find((el) => {
        const r = el.getBoundingClientRect()
        if (direction === 'column') return e.clientY < r.top + r.height / 2
        return e.clientY < r.top || (e.clientY <= r.bottom + 3 && e.clientX < r.left + r.width / 2)
      })
      if (direction === 'flow') {
        // Over another item, take its place: after it when moving forward, before it when moving back.
        const own = items.findIndex((el) => el.dataset.sort === id)
        const over = items.findIndex((el) => {
          const r = el.getBoundingClientRect()
          return e.clientX >= r.left - 3 && e.clientX <= r.right + 3 && e.clientY >= r.top - 3 && e.clientY <= r.bottom + 3
        })
        if (over >= 0) next = items[over > own ? over + 1 : over]
        if (ghost) setUi({ ghost: { kind: 'item', ...ghost, x: e.clientX, y: e.clientY } })
      }
      current = { id, before: next?.dataset.sort ?? null }
      setState(current)
    }
    const finish = (e: PointerEvent) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      setState(null)
      if (ghost && ui().ghost?.kind === 'item') setUi({ ghost: null })
      if (!current) return
      swallowClick()
      const items = [...(container.current?.querySelectorAll<HTMLElement>(':scope > [data-sort]') ?? [])].map((el) => el.dataset.sort)
      const stays = current.before === id || (items[items.indexOf(id) + 1] ?? null) === current.before
      if (e.type === 'pointerup' && !stays) move(id, current.before)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
  }

  const classOf = (id: string) => `${state?.id === id ? ' sorting' : ''}${state && state.before === id && state.id !== id ? ' insert-before' : ''}`
  return { container, start, classOf, atEnd: !!state && state.before === null }
}
