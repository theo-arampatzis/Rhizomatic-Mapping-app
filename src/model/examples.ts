import type { Snapshot } from './mapDoc'
import { nodeName } from './queries'
import type { Endpoint, Example, ExampleFile } from './types'

export const filesOf = (snap: Snapshot, exampleId: string) =>
  [...snap.files.values()].filter((f) => f.exampleId === exampleId).sort((a, b) => a.z - b.z)

/** An example's own name, or else its first file's, without the extension. */
export function exampleName(snap: Snapshot, e: Example): string {
  return e.name.trim() || filesOf(snap, e.id)[0]?.name.replace(/\.[a-z0-9]{2,5}$/i, '') || `Example ${e.symbol}`
}

export type FileKind = 'image' | 'audio' | 'video' | 'pdf' | 'link'

export function fileKind(f: Pick<ExampleFile, 'mime' | 'url'>): FileKind | null {
  if (f.url) return 'link'
  if (f.mime === 'application/pdf') return 'pdf'
  const group = f.mime?.split('/')[0]
  return group === 'image' || group === 'audio' || group === 'video' ? group : null
}

/** A safe web address, or null. Only http and https, so a link can never run code. */
export function webAddress(text: string): string | null {
  const t = text.trim()
  if (!t || /\s/.test(t)) return null
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[^/]+:\d/.test(t) ? t : `https://${t}`)
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname.includes('.') ? url.href : null
  } catch {
    return null
  }
}

/** What an item is called in a panel's list. */
export function itemName(snap: Snapshot, on: Endpoint): string | null {
  if (on.kind === 'node') {
    const node = snap.nodes.get(on.id)
    return node ? nodeName(node) : null
  }
  const link = snap.links.get(on.id)
  if (!link) return null
  if (link.label?.trim()) return link.label.trim()
  const from = itemName(snap, link.from)
  const to = link.to.kind === 'link' ? 'a link' : itemName(snap, link.to)
  return `${from ?? '?'} → ${to ?? '?'}`
}
