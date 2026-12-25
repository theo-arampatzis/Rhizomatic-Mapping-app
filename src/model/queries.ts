import type { Snapshot } from './mapDoc'
import type { Category, NodeData } from './types'

/** How many links a node has. Links that end on another link are comments, and never count. */
export interface LinkCount { total: number; in: number; out: number; twoWay: number; undirected: number }

export function countLinks(snap: Snapshot): Map<string, LinkCount> {
  const counts = new Map<string, LinkCount>()
  for (const id of snap.nodes.keys()) counts.set(id, { total: 0, in: 0, out: 0, twoWay: 0, undirected: 0 })
  for (const link of snap.links.values()) {
    if (link.from.kind !== 'node' || link.to.kind !== 'node') continue
    const from = counts.get(link.from.id), to = counts.get(link.to.id)
    if (!from || !to) continue
    from.total++
    to.total++
    const arrows = (link.typeId && snap.linkTypes.get(link.typeId)?.arrows) || 'none'
    if (arrows === 'none') { from.undirected++; to.undirected++ }
    else if (arrows === 'both') { from.twoWay++; to.twoWay++ }
    else if ((arrows === 'forward') !== !!link.reversed) { from.out++; to.in++ }
    else { from.in++; to.out++ }
  }
  return counts
}

/** "14 links (9 in, 5 out)" */
export function describeLinks(c: LinkCount): string {
  const parts = ([[c.in, 'in'], [c.out, 'out'], [c.twoWay, 'two-way'], [c.undirected, 'undirected']] as const)
    .filter(([n]) => n > 0).map(([n, what]) => `${n} ${what}`)
  return `${c.total} ${c.total === 1 ? 'link' : 'links'}${parts.length ? ` (${parts.join(', ')})` : ''}`
}

export const nodeName = (n: NodeData) =>
  n.text.trim().replace(/\s+/g, ' ') || (n.type === 'image' ? 'Image' : n.type === 'thought' ? 'Empty thought' : 'Empty rectangle')

const inReadingOrder = (a: NodeData, b: NodeData) => a.y - b.y || a.x - b.x

/** The 10 nodes with the most links, and any that tie with the tenth. */
export function mostConnected(snap: Snapshot): { node: NodeData; count: LinkCount }[] {
  const counts = countLinks(snap)
  const ranked = [...snap.nodes.values()]
    .map((node) => ({ node, count: counts.get(node.id)! }))
    .filter((r) => r.count.total > 0)
    .sort((a, b) => b.count.total - a.count.total || inReadingOrder(a.node, b.node))
  const last = ranked[9]?.count.total ?? 0
  return ranked.filter((r) => r.count.total >= last)
}

/** The 10 nodes with the fewest links, and any that tie with the tenth. Nodes without links count too. */
export function leastConnected(snap: Snapshot): { node: NodeData; count: LinkCount }[] {
  const counts = countLinks(snap)
  const ranked = [...snap.nodes.values()]
    .map((node) => ({ node, count: counts.get(node.id)! }))
    .sort((a, b) => a.count.total - b.count.total || inReadingOrder(a.node, b.node))
  const last = ranked[9]?.count.total ?? Infinity
  return ranked.filter((r) => r.count.total <= last)
}

function withLinkTotal(snap: Snapshot, total: number) {
  const counts = countLinks(snap)
  return [...snap.nodes.values()].filter((n) => counts.get(n.id)!.total === total).sort(inReadingOrder)
}
export const floatingIslands = (snap: Snapshot) => withLinkTotal(snap, 0)
export const halfIslands = (snap: Snapshot) => withLinkTotal(snap, 1)

/** Categories from fewest nodes to most. `low` marks those under a quarter of the average. */
export function leastMapped(snap: Snapshot): { category: Category; count: number; low: boolean }[] {
  const counts = new Map([...snap.categories.keys()].map((id) => [id, 0]))
  for (const n of snap.nodes.values()) for (const c of n.categories) if (counts.has(c)) counts.set(c, counts.get(c)! + 1)
  const average = [...counts.values()].reduce((a, b) => a + b, 0) / (counts.size || 1)
  return [...snap.categories.values()]
    .map((category) => ({ category, count: counts.get(category.id)!, low: counts.get(category.id)! < average / 4 }))
    .sort((a, b) => a.count - b.count || a.category.z - b.category.z)
}

/** Categories from most nodes to fewest. `top` marks the largest, or several that tie. */
export function mostMapped(snap: Snapshot): { category: Category; count: number; top: boolean }[] {
  const rows = leastMapped(snap)
  const most = Math.max(1, ...rows.map((r) => r.count))
  return rows.map(({ category, count }) => ({ category, count, top: count === most }))
    .sort((a, b) => b.count - a.count || a.category.z - b.category.z)
}
