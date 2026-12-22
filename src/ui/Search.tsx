import { useEffect, useMemo, useRef, useState } from 'react'
import type { Snapshot } from '../model/mapDoc'
import { searchNodes } from '../model/search'
import { jumpTo, setUi } from './store'

export function Search({ snap }: { snap: Snapshot }) {
  const [query, setQuery] = useState('')
  const [current, setCurrent] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const results = useMemo(() => searchNodes(snap, query), [snap, query])
  const position = current ? results.indexOf(current) : -1

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); input.current?.focus(); input.current?.select() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const go = (step: number) => {
    if (!results.length) return
    const next = position < 0 ? (step > 0 ? 0 : results.length - 1) : (position + step + results.length) % results.length
    const node = snap.nodes.get(results[next])!
    setCurrent(node.id)
    setUi({ selection: new Set([node.id]) })
    jumpTo(node)
  }

  return (
    <div className="search" role="search">
      <svg viewBox="0 0 20 20" aria-hidden><circle cx="8.8" cy="8.8" r="5.3" /><path d="m13 13 4 4" /></svg>
      <input ref={input} aria-label="Search the map" placeholder="Search the map" title="Press Enter to go to the next match" value={query}
        onChange={(e) => { setQuery(e.target.value); setCurrent(null) }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey ? -1 : 1) }
          else if (e.key === 'Escape') { setQuery(''); setCurrent(null); e.currentTarget.blur() }
        }} />
      {query.trim() && (
        <span role="status">{!results.length ? 'No matches' : position < 0 ? `${results.length} found` : `${position + 1} of ${results.length}`}</span>
      )}
    </div>
  )
}
