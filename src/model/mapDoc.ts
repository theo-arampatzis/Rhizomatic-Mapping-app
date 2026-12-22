import * as Y from 'yjs'
import type { Endpoint, LinkData, NodeData, NodeType, Pin } from './types'

export const SCHEMA_VERSION = 1

export interface Snapshot {
  name: string
  nodes: ReadonlyMap<string, NodeData>
  links: ReadonlyMap<string, LinkData>
}

/** Transactions with this origin are the local user's, and only those can be undone. */
const LOCAL = 'local-user'

export const newId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(9))
  return Array.from(bytes, (b) => (b % 36).toString(36)).join('')
}

/**
 * One map, stored as a Yjs document so it can be synced between users later.
 *
 * Every node and link is a Y.Map of plain values, which gives "last write wins"
 * per property. The UI never touches Yjs: it reads immutable snapshots, in which
 * unchanged items keep their identity, and calls the methods below.
 */
export class MapDoc {
  readonly doc: Y.Doc
  private readonly nodes: Y.Map<Y.Map<unknown>>
  private readonly links: Y.Map<Y.Map<unknown>>
  private readonly meta: Y.Map<unknown>
  private readonly undoManager: Y.UndoManager
  private listeners = new Set<() => void>()
  private snap: Snapshot = { name: '', nodes: new Map(), links: new Map() }

  constructor(doc = new Y.Doc()) {
    this.doc = doc
    this.nodes = doc.getMap('nodes')
    this.links = doc.getMap('links')
    this.meta = doc.getMap('meta')
    this.undoManager = new Y.UndoManager([this.nodes, this.links], {
      trackedOrigins: new Set([LOCAL]),
      captureTimeout: 0, // one action = one undo step
    })
    this.nodes.observeDeep((events) => {
      const nodes = new Map(this.snap.nodes)
      for (const id of changedIds(events, this.nodes)) refresh(nodes, this.nodes, id)
      this.publish({ nodes })
    })
    this.links.observeDeep((events) => {
      const links = new Map(this.snap.links)
      for (const id of changedIds(events, this.links)) refresh(links, this.links, id)
      this.publish({ links })
    })
    this.meta.observe(() => this.publish({ name: this.readName() }))
    this.undoManager.on('stack-item-added', () => this.emit())
    this.undoManager.on('stack-item-popped', () => this.emit())

    const nodes = new Map<string, NodeData>()
    const links = new Map<string, LinkData>()
    this.nodes.forEach((_, id) => refresh(nodes, this.nodes, id))
    this.links.forEach((_, id) => refresh(links, this.links, id))
    this.snap = { name: this.readName(), nodes, links }
  }

  // --- reading -------------------------------------------------------------

  getSnapshot = (): Snapshot => this.snap

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }

  get canUndo() { return this.undoManager.undoStack.length > 0 }
  get canRedo() { return this.undoManager.redoStack.length > 0 }

  // --- writing -------------------------------------------------------------

  undo() { this.undoManager.undo() }
  redo() { this.undoManager.redo() }

  setName(name: string) {
    this.doc.transact(() => {
      this.meta.set('name', name)
      this.meta.set('schemaVersion', SCHEMA_VERSION)
    }, LOCAL)
  }

  addNode(init: { type: NodeType; x: number; y: number; text?: string; assetId?: string; w?: number; h?: number }): string {
    const id = newId()
    this.act(() => this.nodes.set(id, toYMap({ text: '', ...init, z: this.nextZ() })))
    return id
  }

  addLink(from: Endpoint, to: Endpoint, fromPin?: Pin, toPin?: Pin): string | null {
    if (from.id === to.id) return null
    const id = newId()
    this.act(() => this.links.set(id, toYMap({ from, to, fromPin, toPin, z: this.nextZ() })))
    return id
  }

  /** Attach one end of an existing link to something else. */
  reattach(linkId: string, end: 'from' | 'to', target: Endpoint, pin?: Pin) {
    const link = this.links.get(linkId)
    const other = this.snap.links.get(linkId)?.[end === 'from' ? 'to' : 'from']
    if (!link || other?.id === target.id) return
    this.act(() => {
      link.set(end, target)
      if (pin) link.set(`${end}Pin`, pin)
      else link.delete(`${end}Pin`)
    })
  }

  /**
   * Change a node's text. With `merge`, the change joins the previous undo step,
   * so a whole editing session is undone at once although every keystroke is saved.
   */
  setText(id: string, text: string, merge: boolean) {
    const node = this.nodes.get(id)
    if (!node || node.get('text') === text) return
    this.act(() => node.set('text', text), merge)
  }

  /** Move nodes, and let every attached link find its closest anchors again. */
  moveNodes(ids: Iterable<string>, dx: number, dy: number) {
    const moved = new Set([...ids].filter((id) => this.nodes.has(id)))
    if (!moved.size || (!dx && !dy)) return
    this.act(() => {
      for (const id of moved) {
        const node = this.nodes.get(id)!
        node.set('x', (node.get('x') as number) + dx)
        node.set('y', (node.get('y') as number) + dy)
      }
      for (const link of this.snap.links.values()) {
        if (!moved.has(link.from.id) && !moved.has(link.to.id)) continue
        const y = this.links.get(link.id)
        if (link.fromPin) y?.delete('fromPin')
        if (link.toPin) y?.delete('toPin')
      }
    })
  }

  /** Delete nodes and links, together with every link attached to them. */
  remove(ids: Iterable<string>) {
    const doomed = new Set(ids)
    for (let grew = true; grew; ) {
      grew = false
      for (const link of this.snap.links.values()) {
        if (!doomed.has(link.id) && (doomed.has(link.from.id) || doomed.has(link.to.id))) {
          doomed.add(link.id)
          grew = true
        }
      }
    }
    if (!doomed.size) return
    this.act(() => {
      for (const id of doomed) {
        if (this.nodes.has(id)) this.nodes.delete(id)
        if (this.links.has(id)) this.links.delete(id)
      }
    })
  }

  /** Bulk load, for generated maps. Not undoable. */
  load(name: string, nodes: NodeData[], links: LinkData[]) {
    this.doc.transact(() => {
      this.meta.set('name', name)
      this.meta.set('schemaVersion', SCHEMA_VERSION)
      for (const { id, ...rest } of nodes) this.nodes.set(id, toYMap(rest))
      for (const { id, ...rest } of links) this.links.set(id, toYMap(rest))
    }, 'load')
  }

  // --- internals -----------------------------------------------------------

  private act(fn: () => void, merge = false) {
    this.undoManager.captureTimeout = merge ? Number.POSITIVE_INFINITY : 0
    this.doc.transact(fn, LOCAL)
    this.undoManager.captureTimeout = 0
  }

  private nextZ() {
    let z = 0
    for (const n of this.snap.nodes.values()) z = Math.max(z, n.z)
    for (const l of this.snap.links.values()) z = Math.max(z, l.z)
    return z + 1
  }

  private readName = () => (this.meta.get('name') as string | undefined) ?? ''

  private publish(part: Partial<Snapshot>) {
    this.snap = { ...this.snap, ...part }
    this.emit()
  }

  private emit() { for (const fn of this.listeners) fn() }
}

function toYMap(values: object) {
  const map = new Y.Map<unknown>()
  for (const [k, v] of Object.entries(values)) if (v !== undefined) map.set(k, v)
  return map
}

function changedIds(events: Y.YEvent<any>[], root: Y.Map<any>) {
  const ids = new Set<string>()
  for (const e of events) {
    if (e.target === root) for (const id of (e as Y.YMapEvent<any>).keysChanged) ids.add(id)
    else ids.add(String(e.path[0]))
  }
  return ids
}

function refresh<T>(into: Map<string, T>, from: Y.Map<Y.Map<unknown>>, id: string) {
  const item = from.get(id)
  if (item) into.set(id, { id, ...item.toJSON() } as T)
  else into.delete(id)
}
