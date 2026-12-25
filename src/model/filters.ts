import type { Snapshot } from './mapDoc'
import { floatingIslands, halfIslands, leastConnected, leastMapped, mostConnected, mostMapped } from './queries'

export type QueryKind = 'mostConnected' | 'leastConnected' | 'floatingIslands' | 'halfIslands' | 'leastMapped' | 'mostMapped'

/** Links without a type, and nodes without a category, can be filtered too, under this id. */
export const UNTYPED_ID = 'untyped'

/** One user's filters. Personal: never stored in the map. */
export interface Filters {
  categories: readonly string[]
  linkTypes: readonly string[]
  /** Show this node and its neighbours. */
  node: string | null
  /** `category` looks at one row of the "least mapped" or "most mapped" results. */
  query: { kind: QueryKind; category?: string } | null
  /** Items tagged with this example, or carrying this numbered marker. */
  example: string | null
  marker: string | null
}

export const NO_FILTERS: Filters = { categories: [], linkTypes: [], node: null, query: null, example: null, marker: null }

/** What stays at full opacity. */
export interface Highlight { nodes: ReadonlySet<string>; links: ReadonlySet<string> }

const typeOf = (snap: Snapshot, typeId?: string) => (typeId && snap.linkTypes.has(typeId) ? typeId : UNTYPED_ID)

/** Links with both ends inside a set of nodes, and comments from those nodes on those links. */
function linksWithin(snap: Snapshot, nodes: ReadonlySet<string>): Set<string> {
  const links = new Set<string>()
  const comments = []
  for (const l of snap.links.values()) {
    if (!nodes.has(l.from.id)) continue
    if (l.to.kind === 'link') comments.push(l)
    else if (nodes.has(l.to.id)) links.add(l.id)
  }
  // Repeat, because a comment can itself be commented on.
  for (let grew = true; grew; ) {
    grew = false
    for (const l of comments) if (!links.has(l.id) && links.has(l.to.id)) { links.add(l.id); grew = true }
  }
  return links
}

const nodesOnly = (snap: Snapshot, nodes: Set<string>): Highlight => ({ nodes, links: linksWithin(snap, nodes) })

const withCategory = (snap: Snapshot, ids: ReadonlySet<string>) =>
  new Set([...snap.nodes.values()].filter((n) => (n.categories.length ? n.categories.some((c) => ids.has(c)) : ids.has(UNTYPED_ID))).map((n) => n.id))

function byLinkType(snap: Snapshot, types: ReadonlySet<string>): Highlight {
  const nodes = new Set<string>(), links = new Set<string>()
  const add = (id: string) => {
    const l = snap.links.get(id)
    if (!l || links.has(id)) return
    links.add(id)
    nodes.add(l.from.id)
    if (l.to.kind === 'node') nodes.add(l.to.id)
  }
  for (const l of snap.links.values()) if (types.has(typeOf(snap, l.typeId))) add(l.id)
  return { nodes, links }
}

function neighbourhood(snap: Snapshot, id: string): Highlight {
  const nodes = new Set([id])
  const own: string[] = []
  for (const l of snap.links.values()) {
    if (l.to.kind === 'link') { if (l.from.id === id) own.push(l.id, l.to.id) }
    else if (l.from.id === id) nodes.add(l.to.id)
    else if (l.to.id === id) nodes.add(l.from.id)
  }
  // A comment made by this node stays visible, with the link it is about.
  return { nodes, links: new Set([...linksWithin(snap, nodes), ...own]) }
}

function carrying(snap: Snapshot, ownerId: string): Highlight {
  const nodes = new Set<string>(), links: string[] = []
  for (const p of snap.placements.values()) {
    if (p.ownerId !== ownerId) continue
    if (p.on.kind === 'node') nodes.add(p.on.id)
    else links.push(p.on.id)
  }
  return { nodes, links: new Set([...linksWithin(snap, nodes), ...links]) }
}

export function queryNodes(snap: Snapshot, query: NonNullable<Filters['query']>): Set<string> {
  switch (query.kind) {
    case 'mostConnected': return new Set(mostConnected(snap).map((r) => r.node.id))
    case 'floatingIslands': return new Set(floatingIslands(snap).map((n) => n.id))
    case 'halfIslands': return new Set(halfIslands(snap).map((n) => n.id))
    case 'leastConnected': return new Set(leastConnected(snap).map((r) => r.node.id))
    case 'leastMapped':
    case 'mostMapped': {
      const one = query.category && snap.categories.has(query.category) ? [query.category] : null
      return withCategory(snap, new Set(one ?? (query.kind === 'leastMapped' ? leastMapped(snap).filter((r) => r.low) : mostMapped(snap).filter((r) => r.top)).map((r) => r.category.id)))
    }
  }
}

/**
 * Combine filters. Several of one kind add up ("People or Places"); different
 * kinds narrow each other. Returns null when nothing is filtered.
 */
export function highlight(snap: Snapshot, f: Filters): Highlight | null {
  const active: Highlight[] = []
  const categories = f.categories.filter((id) => id === UNTYPED_ID || snap.categories.has(id))
  if (categories.length) active.push(nodesOnly(snap, withCategory(snap, new Set(categories))))
  const types = f.linkTypes.filter((id) => id === UNTYPED_ID || snap.linkTypes.has(id))
  if (types.length) active.push(byLinkType(snap, new Set(types)))
  if (f.node && snap.nodes.has(f.node)) active.push(neighbourhood(snap, f.node))
  for (const owner of [f.example && snap.examples.has(f.example) && f.example, f.marker && snap.markers.has(f.marker) && f.marker]) {
    if (owner) active.push(carrying(snap, owner))
  }
  if (f.query) {
    const nodes = queryNodes(snap, f.query)
    // A query that found nothing says so in its window; dimming everything would not help.
    if (nodes.size) active.push(nodesOnly(snap, nodes))
  }
  if (!active.length) return null
  const [first, ...rest] = active
  return {
    nodes: new Set([...first.nodes].filter((id) => rest.every((h) => h.nodes.has(id)))),
    links: new Set([...first.links].filter((id) => rest.every((h) => h.links.has(id)))),
  }
}

let last: { snap: Snapshot; filters: Filters; result: Highlight | null } | undefined

/** The same, remembering the latest answer: several parts of the screen ask for it. */
export function currentHighlight(snap: Snapshot, filters: Filters): Highlight | null {
  if (last?.snap !== snap || last.filters !== filters) last = { snap, filters, result: highlight(snap, filters) }
  return last.result
}
