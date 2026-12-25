import * as Y from 'yjs'
import { EARLIER_PANEL_COLORS } from './palette'
import type {
  Category, Crop, Endpoint, Example, ExampleFile, LinkData, LinkType, Marker, NodeData, NodeType, Panel, PanelKind, Pin, Placement, Proposition, Sticker,
} from './types'

export const SCHEMA_VERSION = 1

export interface Snapshot {
  name: string
  /** An emoji, or empty for the standard icon. */
  icon: string
  nodes: ReadonlyMap<string, NodeData>
  links: ReadonlyMap<string, LinkData>
  categories: ReadonlyMap<string, Category>
  linkTypes: ReadonlyMap<string, LinkType>
  stickers: ReadonlyMap<string, Sticker>
  panels: ReadonlyMap<string, Panel>
  examples: ReadonlyMap<string, Example>
  files: ReadonlyMap<string, ExampleFile>
  markers: ReadonlyMap<string, Marker>
  propositions: ReadonlyMap<string, Proposition>
  placements: ReadonlyMap<string, Placement>
}

type Collection = Exclude<keyof Snapshot, 'name' | 'icon'>
const COLLECTIONS: Collection[] = [
  'nodes', 'links', 'categories', 'linkTypes', 'stickers', 'panels', 'examples', 'files', 'markers', 'propositions', 'placements',
]

const SYMBOLS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz123456789'

/**
 * A node's categories are separate keys rather than one list, so that two people
 * adding different categories at the same moment both succeed.
 */
const CATEGORY_KEY = 'category:'

/** Copied items, as they were when copied. */
export interface Clip { nodes: NodeData[]; links: LinkData[] }

export const panelsInOrder = (snap: Snapshot) =>
  [...snap.panels.values()].sort((a, b) => (a.order ?? a.z) - (b.order ?? b.z) || (a.id < b.id ? -1 : 1))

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
  private snap = { name: '', icon: '', ...Object.fromEntries(COLLECTIONS.map((c) => [c, new Map()])) } as unknown as Snapshot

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
    this.snap = { ...this.snap, ...this.readMeta() }
    this.meta.observe(() => this.publish(this.readMeta()))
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

  setIcon(icon: string) { this.doc.transact(() => this.meta.set('icon', icon), LOCAL) }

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

  setLinkType(id: string, typeId: string | null) { this.patch('links', id, { typeId: typeId ?? undefined, width: undefined }) }
  setLinkWidth(id: string, width: number | undefined) { this.patch('links', id, { width }) }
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

  /** Set a node's size, and its centre with it. `merge` joins the steps of one drag into one undo step. */
  resizeNode(id: string, to: { x: number; y: number; w?: number; h?: number }, merge: boolean) { this.patch('nodes', id, { w: undefined, h: undefined, ...to }, merge) }

  cropImage(id: string, to: { x: number; y: number; w: number; h: number; crop?: Crop }) { this.patch('nodes', id, { crop: undefined, ...to }) }

  setFormat(ids: string[], key: 'bold' | 'italic' | 'underline' | 'strike', on: boolean) {
    this.act(() => { for (const id of ids) this.data.nodes.get(id)?.set(key, on) })
  }

  setFontSizes(sizes: ReadonlyMap<string, number>) {
    this.act(() => { for (const [id, size] of sizes) this.data.nodes.get(id)?.set('fontSize', size) })
  }

  /** What copying these items takes along: also the links between copied nodes. */
  copyItems(ids: ReadonlySet<string>): Clip {
    const nodes = [...this.snap.nodes.values()].filter((n) => ids.has(n.id))
    const inside = new Set(nodes.map((n) => n.id))
    const links = [...this.snap.links.values()].filter((l) => ids.has(l.id) || (inside.has(l.from.id) && inside.has(l.to.id)))
    return { nodes, links }
  }

  /**
   * Add copies, moved by (dx, dy). Copied links join the copied nodes, or the
   * original ones where a node was not copied. Returns the new items' ids.
   */
  pasteItems(clip: Clip, dx: number, dy: number): string[] {
    const s = this.snap
    const ids = new Map([...clip.nodes, ...clip.links].map((item) => [item.id, newId()]))
    let z = this.nextZ()
    const nodes = clip.nodes.map((n) => {
      const categories = n.categories.filter((c) => s.categories.has(c))
      const fill = n.fill === 'white' || (n.fill && s.categories.has(n.fill)) ? n.fill : undefined
      return { ...n, id: ids.get(n.id)!, x: n.x + dx, y: n.y + dy, categories, fill, z: z++ }
    })
    const copied = new Set(clip.links.map((l) => l.id))
    const end = (e: Endpoint): Endpoint | null => {
      const id = ids.get(e.id) ?? ((e.kind === 'node' ? s.nodes : s.links).has(e.id) ? e.id : null)
      if (!id) return null
      // A copy beside its original on the same link moves along a little, to stay visible.
      return e.kind === 'link' ? { kind: 'link', id, t: copied.has(e.id) ? e.t : e.t > 0.5 ? e.t - 0.12 : e.t + 0.12 } : { kind: 'node', id }
    }
    const links = clip.links.flatMap((l) => {
      const from = end(l.from), to = end(l.to)
      if (!from || !to) return []
      // Between the same two nodes, exact anchors would hide the copy behind the original.
      const parallel = from.id === l.from.id && to.id === l.to.id
      return [{
        ...l, id: ids.get(l.id)!, from, to, z: z++, typeId: l.typeId && s.linkTypes.has(l.typeId) ? l.typeId : undefined,
        fromPin: parallel ? undefined : l.fromPin, toPin: parallel ? undefined : l.toPin,
      }]
    })
    if (!nodes.length && !links.length) return []
    this.act(() => {
      for (const { id, ...rest } of nodes) this.data.nodes.set(id, toYMap(rest))
      for (const { id, ...rest } of links) this.data.links.set(id, toYMap(rest))
    })
    return [...nodes, ...links].map((i) => i.id)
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

  // Panels

  addPanel(kind: PanelKind, init: { name: string; color: Panel['color'] }): string { return this.add('panels', { kind, ...init }) }
  updatePanel(id: string, change: Partial<Pick<Panel, 'name' | 'color'>>) { this.patch('panels', id, change) }

  /** Move a panel before another one, or to the end. Everyone sees the same order. */
  movePanel(id: string, beforeId: string | null) {
    this.reorder('panels', panelsInOrder(this.snap).map((p) => ({ id: p.id, order: p.order ?? p.z })), id, beforeId)
  }

  /** A new example gets the next free letter. */
  addExample(panelId: string): string {
    const used = new Set(this.examplesIn(panelId).map((e) => e.symbol))
    return this.add('examples', { panelId, name: '', symbol: Array.from(SYMBOLS).find((c) => !used.has(c)) ?? '•' })
  }
  updateExample(id: string, change: Partial<Pick<Example, 'name' | 'symbol'>>, merge = false) { this.patch('examples', id, change, merge) }
  renameFile(id: string, name: string) { this.patch('files', id, { name }) }
  addFile(exampleId: string, init: Pick<ExampleFile, 'name' | 'assetId' | 'mime' | 'url'>): string { return this.add('files', { exampleId, ...init }) }

  /** A new marker gets the number after the highest. Gaps left by deleted markers stay. */
  addMarker(panelId: string): string {
    const id = newId(), z = this.nextZ()
    const others = this.markersIn(panelId)
    this.act(() => {
      this.data.markers.set(id, toYMap({
        panelId, z, number: Math.max(0, ...others.map((m) => m.number)) + 1, order: Math.max(0, ...others.map((m) => m.order)) + 1,
      }))
      this.data.propositions.set(newId(), toYMap({ markerId: id, text: '', z }))
    })
    return id
  }
  setMarkerNumber(id: string, number: number) { this.patch('markers', id, { number }) }

  /** Move a marker's group before another one, or to the end. */
  moveMarker(id: string, beforeId: string | null) {
    const marker = this.snap.markers.get(id)
    if (marker) this.reorder('markers', this.markersIn(marker.panelId), id, beforeId)
  }

  addProposition(markerId: string): string { return this.add('propositions', { markerId, text: '' }) }
  setProposition(id: string, text: string, merge: boolean) { this.patch('propositions', id, { text }, merge) }

  /** Put an example or marker on one or more items. Each item carries it at most once. */
  place(ownerId: string, targets: Endpoint[]) {
    const fresh = targets.filter((on) => !this.snap.placements.has(placementId(ownerId, on)))
    if (!fresh.length) return
    let order = Math.max(0, ...this.placementsOf(ownerId).map((p) => p.order))
    const z = this.nextZ()
    this.act(() => {
      for (const on of fresh) this.data.placements.set(placementId(ownerId, on), toYMap({ ownerId, on, order: ++order, z }))
    })
  }

  /** Move a marker already on the map to another item, keeping its place in the list. */
  movePlacement(id: string, on: Endpoint) {
    const p = this.snap.placements.get(id)
    if (!p) return
    const next = placementId(p.ownerId, on)
    this.act(() => {
      this.data.placements.delete(id)
      if (next === id || !this.snap.placements.has(next)) this.data.placements.set(next, toYMap({ ownerId: p.ownerId, on, order: p.order, z: p.z }))
    })
  }

  reorderPlacement(id: string, beforeId: string | null) {
    const p = this.snap.placements.get(id)
    if (p) this.reorder('placements', this.placementsOf(p.ownerId), id, beforeId)
  }

  examplesIn = (panelId: string) => [...this.snap.examples.values()].filter((e) => e.panelId === panelId).sort((a, b) => a.z - b.z)
  markersIn = (panelId: string) => [...this.snap.markers.values()].filter((m) => m.panelId === panelId).sort((a, b) => a.order - b.order || a.z - b.z)
  placementsOf = (ownerId: string) => [...this.snap.placements.values()].filter((p) => p.ownerId === ownerId).sort((a, b) => a.order - b.order || a.z - b.z)

  private reorder(collection: 'markers' | 'placements' | 'panels', items: { id: string; order: number }[], id: string, beforeId: string | null) {
    if (id === beforeId) return
    const rest = items.filter((i) => i.id !== id)
    const at = beforeId ? rest.findIndex((i) => i.id === beforeId) : rest.length
    if (at < 0) return
    const before = rest[at - 1]?.order, after = rest[at]?.order
    const order = before === undefined ? (after ?? 1) - 1 : after === undefined ? before + 1 : (before + after) / 2
    this.patch(collection, id, { order })
  }

  /** Delete items, together with everything attached to them or inside them. */
  remove(ids: Iterable<string>) {
    const doomed = new Set(ids)
    if (!doomed.size) return
    const s = this.snap
    const parts: [ReadonlyMap<string, { id: string }>, (item: any) => string[]][] = [
      [s.links, (l: LinkData) => [l.from.id, l.to.id]],
      [s.examples, (e: Example) => [e.panelId]],
      [s.markers, (m: Marker) => [m.panelId]],
      [s.files, (f: ExampleFile) => [f.exampleId]],
      [s.propositions, (p: Proposition) => [p.markerId]],
      [s.stickers, (x: Sticker) => [x.on.id]],
      [s.placements, (p: Placement) => [p.ownerId, p.on.id]],
    ]
    for (let size = 0; size !== doomed.size; ) {
      size = doomed.size
      for (const [items, needs] of parts) {
        for (const item of items.values()) if (needs(item).some((id) => doomed.has(id))) doomed.add(item.id)
      }
    }
    this.act(() => {
      for (const id of doomed) for (const c of COLLECTIONS) if (this.data[c].has(id)) this.data[c].delete(id)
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

  private readMeta = () => ({ name: String(this.meta.get('name') ?? ''), icon: String(this.meta.get('icon') ?? '') })

  private publish(part: Partial<Snapshot>) {
    this.snap = { ...this.snap, ...part }
    this.emit()
  }

  private emit() { for (const fn of this.listeners) fn() }
}

/** Fixed by what it connects, so two people doing the same thing don't create it twice. */
const placementId = (ownerId: string, on: Endpoint) => `${ownerId}@${on.id}`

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
  if (from.doc?.getMap('panels') === from) out.color = EARLIER_PANEL_COLORS[out.color as string] ?? out.color
  into.set(id, out as T)
}
