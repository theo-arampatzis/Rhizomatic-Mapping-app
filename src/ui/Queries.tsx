import { boxOf } from '../geometry/routing'
import { boundsOf, fitView } from '../geometry/view'
import type { QueryKind } from '../model/filters'
import { queryNodes } from '../model/filters'
import type { Snapshot } from '../model/mapDoc'
import { LIGHT } from '../model/palette'
import { describeLinks, floatingIslands, halfIslands, leastConnected, leastMapped, mostConnected, mostMapped, nodeName } from '../model/queries'
import type { NodeData } from '../model/types'
import { glideTo, jumpTo, setFilters, setUi, ui, useUi } from './store'

const QUERIES: { kind: QueryKind; label: string; explain: string }[] = [
  { kind: 'mostConnected', label: 'Most connected', explain: 'The 10 items with the most links' },
  { kind: 'leastConnected', label: 'Least connected', explain: 'The 10 items with the fewest links' },
  { kind: 'floatingIslands', label: 'Floating islands', explain: 'Items with no links at all' },
  { kind: 'halfIslands', label: 'Peninsulas', explain: 'Items with exactly one link' },
  { kind: 'leastMapped', label: 'Least mapped', explain: 'Categories with the fewest items first' },
  { kind: 'mostMapped', label: 'Most mapped', explain: 'Categories with the most items first' },
]

export function QueryButtons() {
  const active = useUi((s) => s.filters.query?.kind)
  return (
    <div className="queries" role="group" aria-label="Queries">
      {QUERIES.map((q) => (
        <button key={q.kind} aria-pressed={q.kind === active} title={q.explain}
          onClick={() => setFilters({ query: q.kind === active ? null : { kind: q.kind } })}>{q.label}</button>
      ))}
    </div>
  )
}

function jumpToNode(node: NodeData) {
  setUi({ selection: new Set([node.id]) })
  jumpTo(node)
}

const NodeRow = ({ node, detail }: { node: NodeData; detail?: string }) => (
  <li><button onClick={() => jumpToNode(node)}><span className={node.type}>{nodeName(node)}</span>{detail && <small>{detail}</small>}</button></li>
)

function CategoryResults({ snap, kind, picked }: { snap: Snapshot; kind: 'leastMapped' | 'mostMapped'; picked?: string }) {
  const rows = kind === 'leastMapped' ? leastMapped(snap) : mostMapped(snap).map((r) => ({ ...r, low: false }))
  if (!rows.length) return <p>This map has no categories yet.</p>
  const show = (id: string) => {
    const query = { kind, category: picked === id ? undefined : id }
    setFilters({ query })
    const bounds = boundsOf([...queryNodes(snap, query)].map((n) => boxOf(snap, snap.nodes.get(n)!)))
    const { size } = ui()
    if (bounds) glideTo(fitView(bounds, size.w, size.h, 90))
  }
  const note = kind === 'mostMapped' ? 'The largest is highlighted. Click another to see its items.'
    : rows.some((r) => r.low) ? '“Low” means under a quarter of the average per category.' : 'No category is under a quarter of the average.'
  return (
    <>
      <ul>
        {rows.map(({ category, count, low }) => (
          <li key={category.id}>
            <button aria-pressed={picked === category.id} disabled={!count} className={low ? 'low' : ''} onClick={() => show(category.id)}>
              <span className="category" style={{ background: LIGHT[category.color] }}>{category.name}</span>
              <small>{low && <b>Low</b>} {count}</small>
            </button>
          </li>
        ))}
      </ul>
      <p>{note}</p>
    </>
  )
}

/** The answer to the chosen query. It stays open while the user visits results. */
export function QueryResults({ snap }: { snap: Snapshot }) {
  const query = useUi((s) => s.filters.query)
  if (!query) return null
  const { label, explain } = QUERIES.find((q) => q.kind === query.kind)!
  let count: number | null = null
  let body
  if (query.kind === 'leastMapped' || query.kind === 'mostMapped') body = <CategoryResults snap={snap} kind={query.kind} picked={query.category} />
  else {
    const rows = query.kind === 'mostConnected' || query.kind === 'leastConnected'
      ? (query.kind === 'mostConnected' ? mostConnected(snap) : leastConnected(snap)).map((r) => ({ node: r.node, detail: describeLinks(r.count) }))
      : (query.kind === 'floatingIslands' ? floatingIslands(snap) : halfIslands(snap)).map((node) => ({ node, detail: undefined }))
    count = rows.length
    body = rows.length
      ? <ul>{rows.map((r) => <NodeRow key={r.node.id} {...r} />)}</ul>
      : <p>{query.kind === 'mostConnected' ? 'Nothing on this map is linked yet.' : query.kind === 'leastConnected' ? 'This map has no items yet.' : query.kind === 'floatingIslands' ? 'Every item has at least one link.' : 'No item has exactly one link.'}</p>
  }
  return (
    <section className="results" data-ui data-scroll aria-label={label}>
      <h2>{label}{count ? <small>{count}</small> : null}</h2>
      <p>{explain}</p>
      {body}
    </section>
  )
}
