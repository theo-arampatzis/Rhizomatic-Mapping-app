import * as Y from 'yjs'
import type { Category, Endpoint, LinkData, LinkType, NodeData, NodeType, Pin, Sticker } from './types'

export const SCHEMA_VERSION = 1

export interface Snapshot {
  name: string
  nodes: ReadonlyMap<string, NodeData>
  links: ReadonlyMap<string, LinkData>
  categories: ReadonlyMap<string, Category>
  linkTypes: ReadonlyMap<string, LinkType>
  stickers: ReadonlyMap<string, Sticker>
}

type Collection = 'nodes' | 'links' | 'categories' | 'linkTypes' | 'stickers'
const COLLECTIONS: Collection[] = ['nodes', 'links', 'categories', 'linkTypes', 'stickers']

/**
 * A node's categories are separate keys rather than one list, so that two people
 * adding different categories at the same moment both succeed.
 */
const CATEGORY_KEY = 'category:'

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
  private readonly data: Record<Collection, Y.Map<Y.Map<unknown>>>
  private readonly meta: Y.Map<unknown>
  private readonly undoManager: Y.UndoManager
  private listeners = new Set<() => void>()
  private snap: Snapshot = { name: '', nodes: new Map(), links: new Map(), categories: new Map(), linkTypes: new Map(), stickers: new Map() }

  constructor(doc = new Y.Doc()) {
    this.doc = doc
    this.data = Object.fromEntries(COLLECTIONS.map((c) => [c, doc.getMap(c)])) as typeof this.data
    this.meta = doc.getMap('meta')
    this.undoManager = new Y.UndoManager(Object.values(this.data), {
      trackedOrigins: new Set([LOCAL]),
      captureTimeout: 0, // one action = one undo step
    })
    for (const c of COLLECTIONS) {
      const source = this.data[c]
      const initial = new Map<string, any>()
      source.forEach((_, id) => refresh(initial, source, id))
      this.snap = { ...this.snap, [c]: initial }
      source.observeDeep((events) => {
        const items = new Map<string, any>(this.snap[c])
        for (const id of changedIds(events, source)) refresh(items, source, id)
        this.publish({ [c]: items })
      })
    }
    this.snap = { ...this.snap, name: this.readName() }
    this.meta.observe(() => this.publish({ name: this.readName() }))
    this.undoManager.on('stack-item-added', () => this.emit())
    this.undoManager.on('stack-item-popped', () => this.emit())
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
    this.act(() => this.data.nodes.set(id, toYMap({ text: '', ...init, z: this.nextZ() })))
    return id
  }

  addLink(from: Endpoint, to: Endpoint, fromPin?: Pin, toPin?: Pin): string | null {
    if (from.id === to.id) return null
    const id = newId()
    this.act(() => this.data.links.set(id, toYMap({ from, to, fromPin, toPin, z: this.nextZ() })))
    return id
  }

  setLinkType(id: string, typeId: string | null) { this.patch('links', id, { typeId: typeId ?? undefined }) }
  setLinkLabel(id: string, label: string, merge: boolean) { this.patch('links', id, { label: label || undefined }, merge) }
  reverseLink(id: string) { this.patch('links', id, { reversed: this.snap.links.get(id)?.reversed ? undefined : true }) }

  /** Attach one end of an existing link to something else. */
  reattach(linkId: string, end: 'from' | 'to', target: Endpoint, pin?: Pin) {
    const link = this.data.links.get(linkId)
    const other = this.snap.links.get(linkId)?.[end === 'from' ? 'to' : 'from']
    if (!link || other?.id === target.id || this.dependsOn(target.id, linkId)) return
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
    const node = this.data.nodes.get(id)
    if (!node || node.get('text') === text) return
    this.act(() => node.set('text', text), merge)
  }

  /** Move nodes, and let every attached link find its closest anchors again. */
  moveNodes(ids: Iterable<string>, dx: number, dy: number) {
    const moved = new Set([...ids].filter((id) => this.data.nodes.has(id)))
    if (!moved.size || (!dx && !dy)) return
    this.act(() => {
      for (const id of moved) {
        const node = this.data.nodes.get(id)!
        node.set('x', (node.get('x') as number) + dx)
        node.set('y', (node.get('y') as number) + dy)
      }
      for (const link of this.snap.links.values()) {
        if (!moved.has(link.from.id) && !moved.has(link.to.id)) continue
        const y = this.data.links.get(link.id)
        if (link.fromPin) y?.delete('fromPin')
        if (link.toPin) y?.delete('toPin')
      }
    })
  }

  // Categories

  addCategory(init: { name: string; color: Category['color'] }): string { return this.add('categories', init) }
  updateCategory(id: string, change: Partial<Omit<Category, 'id'>>) { this.patch('categories', id, change) }

  deleteCategory(id: string) {
    this.act(() => {
      for (const n of this.snap.nodes.values()) {
        const node = this.data.nodes.get(n.id)
        if (n.categories.includes(id)) node?.delete(CATEGORY_KEY + id)
        if (n.fill === id) node?.delete('fill')
      }
      this.data.categories.delete(id)
    })
  }

  /** Add or remove a category on several nodes at once. */
  setCategory(nodeIds: Iterable<string>, categoryId: string, on: boolean) {
    if (!this.data.categories.has(categoryId)) return
    const changed = [...nodeIds]
      .map((id) => this.snap.nodes.get(id))
      .filter((n): n is NodeData => !!n && n.categories.includes(categoryId) !== on)
    if (!changed.length) return
    this.act(() => {
      for (const n of changed) {
        const node = this.data.nodes.get(n.id)!
        if (on) {
          const orders = n.categories.map((c) => node.get(CATEGORY_KEY + c) as number)
          node.set(CATEGORY_KEY + categoryId, Math.max(-1, ...orders) + 1)
          // A first category always fills the node, whatever was chosen before.
          if (!n.categories.length) node.delete('fill')
        } else {
          node.delete(CATEGORY_KEY + categoryId)
          if (n.fill === categoryId) node.delete('fill')
        }
      }
    })
  }

  setFill(nodeIds: Iterable<string>, fill: string) {
    const ids = [...nodeIds].filter((id) => this.data.nodes.has(id))
    if (ids.length) this.act(() => { for (const id of ids) this.data.nodes.get(id)!.set('fill', fill) })
  }

  // Link types

  addLinkType(init: Omit<LinkType, 'id' | 'z'>): string { return this.add('linkTypes', init) }
  updateLinkType(id: string, change: Partial<Omit<LinkType, 'id'>>) { this.patch('linkTypes', id, change) }

  /** Links of a deleted type stay on the map, untyped. */
  deleteLinkType(id: string) {
    this.act(() => {
      for (const l of this.snap.links.values()) if (l.typeId === id) this.data.links.get(l.id)?.delete('typeId')
      this.data.linkTypes.delete(id)
    })
  }

  // Question marks and stars

  addSticker(kind: Sticker['kind'], on: Endpoint, pin?: Pin): string { return this.add('stickers', { kind, on, pin }) }
  moveSticker(id: string, on: Endpoint, pin?: Pin) { this.patch('stickers', id, { on, pin }) }
  setQuestion(id: string, text: string, merge: boolean) { this.patch('stickers', id, { text }, merge) }
  setChecked(id: string, checked: boolean) { this.patch('stickers', id, { checked: checked || undefined }) }
  setKeepOpen(id: string, keepOpen: boolean) { this.patch('stickers', id, { keepOpen: keepOpen || undefined }) }

  /** Delete items, together with every link and sticker attached to them. */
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
    for (const s of this.snap.stickers.values()) if (doomed.has(s.on.id)) doomed.add(s.id)
    if (!doomed.size) return
    this.act(() => {
      for (const id of doomed) {
        for (const c of ['nodes', 'links', 'stickers'] as const) if (this.data[c].has(id)) this.data[c].delete(id)
      }
    })
  }

  /** Would following `id` through its link ends lead to `linkId`? Attaching them would make a loop. */
  dependsOn(id: string, linkId: string): boolean {
    for (let at: string | undefined = id; at; ) {
      if (at === linkId) return true
      const to: Endpoint | undefined = this.snap.links.get(at)?.to
      at = to?.kind === 'link' ? to.id : undefined
    }
    return false
  }

  /** Bulk load, for generated maps. Not undoable. */
  load(name: string, content: Partial<Record<Collection, { id: string }[]>>) {
    this.doc.transact(() => {
      this.meta.set('name', name)
      this.meta.set('schemaVersion', SCHEMA_VERSION)
      for (const c of COLLECTIONS) {
        for (const { id, ...rest } of content[c] ?? []) this.data[c].set(id, toYMap(rest))
      }
    }, 'load')
  }

  // --- internals -----------------------------------------------------------

  private add(collection: Collection, init: object) {
    const id = newId()
    this.act(() => this.data[collection].set(id, toYMap({ ...init, z: this.nextZ() })))
    return id
  }

  /** Set the given properties; `undefined` removes one. */
  private patch(collection: Collection, id: string, change: object, merge = false) {
    const item = this.data[collection].get(id)
    if (!item) return
    const entries = Object.entries(change).filter(([k, v]) => item.get(k) !== v)
    if (!entries.length) return
    this.act(() => {
      for (const [k, v] of entries) {
        if (v === undefined) item.delete(k)
        else item.set(k, v)
      }
    }, merge)
  }

  private act(fn: () => void, merge = false) {
    this.undoManager.captureTimeout = merge ? Number.POSITIVE_INFINITY : 0
    this.doc.transact(fn, LOCAL)
    this.undoManager.captureTimeout = 0
  }

  private nextZ() {
    let z = 0
    for (const c of COLLECTIONS) for (const item of this.snap[c].values()) z = Math.max(z, item.z)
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
  for (const [k, v] of Object.entries(values)) {
    if (k === 'categories') (v as string[]).forEach((id, i) => map.set(CATEGORY_KEY + id, i))
    else if (v !== undefined) map.set(k, v)
  }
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
  if (!item) return void into.delete(id)
  const out: Record<string, unknown> = { id }
  const categories: [string, number][] = []
  item.forEach((v, k) => {
    if (k.startsWith(CATEGORY_KEY)) categories.push([k.slice(CATEGORY_KEY.length), v as number])
    else out[k] = v
  })
  if (from.doc?.getMap('nodes') === from) {
    out.categories = categories.sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)).map(([c]) => c)
  }
  into.set(id, out as T)
}
