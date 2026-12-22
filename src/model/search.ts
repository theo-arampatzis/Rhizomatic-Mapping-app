import { exampleName } from './examples'
import type { Snapshot } from './mapDoc'

/** Ignore case and accents, so "τραπεζι" finds "Τραπέζι". */
export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ς', 'σ')

/** Nodes matching by text first, then by category or example name. Each in reading order. */
export function searchNodes(snap: Snapshot, query: string): string[] {
  const q = fold(query.trim())
  if (!q) return []
  const matching = new Set([...snap.categories.values()].filter((c) => fold(c.name).includes(q)).map((c) => c.id))
  const examples = new Set([...snap.examples.values()].filter((e) => fold(exampleName(snap, e)).includes(q)).map((e) => e.id))
  const tagged = new Set([...snap.placements.values()].filter((p) => examples.has(p.ownerId)).map((p) => p.on.id))
  const nodes = [...snap.nodes.values()].sort((a, b) => a.y - b.y || a.x - b.x)
  const byText = nodes.filter((n) => fold(n.text).replace(/\s+/g, ' ').includes(q))
  const seen = new Set(byText)
  return [...byText, ...nodes.filter((n) => !seen.has(n) && (tagged.has(n.id) || n.categories.some((c) => matching.has(c))))].map((n) => n.id)
}
