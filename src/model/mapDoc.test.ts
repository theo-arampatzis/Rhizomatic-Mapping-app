import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { testMap } from '../dev/testMap'
import { curvePoint } from '../geometry/links'
import { routeAll, routeDragged } from '../geometry/routing'
import { nodeFill } from '../geometry/text'
import { MapDoc } from './mapDoc'
import { LIGHT } from './palette'
import { searchNodes } from './search'

const n = (id: string) => ({ kind: 'node' as const, id })

function pair() {
  const map = new MapDoc()
  const a = map.addNode({ type: 'rectangle', x: 0, y: 0, text: 'Table' })
  const b = map.addNode({ type: 'thought', x: 400, y: 0, text: 'Love' })
  const l = map.addLink(n(a), n(b), { side: 'top', t: 0.2 })!
  return { map, a, b, l }
}

describe('MapDoc', () => {
  it('deletes attached links with a node, and restores both in one undo', () => {
    const { map, a } = pair()
    map.remove([a])
    expect(map.getSnapshot().links.size).toBe(0)
    map.undo()
    expect(map.getSnapshot().nodes.size).toBe(2)
    expect(map.getSnapshot().links.size).toBe(1)
  })

  it('re-anchors links when a node moves, and undo restores the anchor', () => {
    const { map, a, l } = pair()
    map.moveNodes([a], 50, 10)
    expect(map.getSnapshot().nodes.get(a)).toMatchObject({ x: 50, y: 10 })
    expect(map.getSnapshot().links.get(l)!.fromPin).toBeUndefined()
    map.undo()
    expect(map.getSnapshot().nodes.get(a)).toMatchObject({ x: 0, y: 0 })
    expect(map.getSnapshot().links.get(l)!.fromPin).toEqual({ side: 'top', t: 0.2 })
  })

  it('undoes a whole typing session at once, and nothing before it', () => {
    const { map, a, b } = pair()
    map.moveNodes([b], 5, 5)
    map.setText(a, 'T', false)
    map.setText(a, 'Ta', true)
    map.setText(a, 'Tab', true)
    map.undo()
    expect(map.getSnapshot().nodes.get(a)!.text).toBe('Table')
    expect(map.getSnapshot().nodes.get(b)!.x).toBe(405)
    map.redo()
    expect(map.getSnapshot().nodes.get(a)!.text).toBe('Tab')
  })

  it('refuses a link from a node to itself', () => {
    const { map, a } = pair()
    expect(map.addLink(n(a), n(a))).toBeNull()
  })

  it('keeps unchanged items identical, so the screen redraws only what changed', () => {
    const { map, a, b } = pair()
    const before = map.getSnapshot().nodes.get(b)
    map.setText(a, 'Chair', false)
    expect(map.getSnapshot().nodes.get(b)).toBe(before)
  })

  it('syncs between two users, and each undoes only their own actions', () => {
    const one = new MapDoc(), two = new MapDoc()
    one.doc.on('update', (u, origin) => origin !== 'net' && Y.applyUpdate(two.doc, u, 'net'))
    two.doc.on('update', (u, origin) => origin !== 'net' && Y.applyUpdate(one.doc, u, 'net'))
    const a = one.addNode({ type: 'rectangle', x: 0, y: 0, text: 'one' })
    const b = two.addNode({ type: 'rectangle', x: 0, y: 0, text: 'two' })
    one.undo()
    expect(two.getSnapshot().nodes.has(a)).toBe(false)
    expect(one.getSnapshot().nodes.has(b)).toBe(true)
    expect(one.canUndo).toBe(false)
    expect(two.canUndo).toBe(true)
  })

  it('reopens a saved map unchanged', () => {
    const { map } = pair()
    const copy = new Y.Doc()
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(map.doc))
    expect(new MapDoc(copy).getSnapshot()).toEqual(map.getSnapshot())
  })

  it('loads the 600-node test map', () => {
    const map = new MapDoc()
    map.load('Test', testMap())
    expect(map.getSnapshot().nodes.size).toBe(600)
    expect(map.canUndo).toBe(false)
  })
})

describe('categories', () => {
  it('fills a node automatically only while it has exactly one category', () => {
    const { map, a } = pair()
    const people = map.addCategory({ name: 'People', color: 'pink' })
    const places = map.addCategory({ name: 'Places', color: 'sand' })
    const fill = () => nodeFill(map.getSnapshot().nodes.get(a)!, map.getSnapshot().categories)
    expect(fill()).toBeNull()
    map.setCategory([a], people, true)
    expect(fill()).toBe(LIGHT.pink)
    map.setCategory([a], places, true)
    expect(map.getSnapshot().nodes.get(a)!.categories).toEqual([people, places])
    expect(fill()).toBeNull()
    map.setFill([a], places)
    expect(fill()).toBe(LIGHT.sand)
    map.updateCategory(places, { color: 'red' })
    expect(fill()).toBe(LIGHT.red)
    map.deleteCategory(places)
    expect(map.getSnapshot().nodes.get(a)!.categories).toEqual([people])
    expect(fill()).toBe(LIGHT.pink)
    map.undo()
    expect(fill()).toBe(LIGHT.red)
    expect(map.getSnapshot().categories.size).toBe(2)
  })

  it('keeps both when two people add different categories at once', () => {
    const one = new MapDoc()
    const a = one.addNode({ type: 'rectangle', x: 0, y: 0 })
    const c1 = one.addCategory({ name: '1', color: 'red' }), c2 = one.addCategory({ name: '2', color: 'blue' })
    const two = new MapDoc()
    Y.applyUpdate(two.doc, Y.encodeStateAsUpdate(one.doc))
    one.setCategory([a], c1, true)
    two.setCategory([a], c2, true)
    Y.applyUpdate(two.doc, Y.encodeStateAsUpdate(one.doc))
    Y.applyUpdate(one.doc, Y.encodeStateAsUpdate(two.doc))
    expect(one.getSnapshot().nodes.get(a)!.categories.length).toBe(2)
    expect(one.getSnapshot().nodes.get(a)).toEqual(two.getSnapshot().nodes.get(a))
  })
})

describe('links and stickers', () => {
  it('leaves links untyped when their type is deleted', () => {
    const { map, l } = pair()
    const type = map.addLinkType({ meaning: 'leads to', color: 'black', width: 2, style: 'solid', arrows: 'forward' })
    map.setLinkType(l, type)
    map.deleteLinkType(type)
    expect(map.getSnapshot().links.get(l)!.typeId).toBeUndefined()
    map.undo()
    expect(map.getSnapshot().links.get(l)!.typeId).toBe(type)
  })

  it('routes a link-to-link, moves it with its target, and deletes it with its target', () => {
    const { map, a, b, l } = pair()
    const c = map.addNode({ type: 'rectangle', x: 200, y: 300, text: 'Comment' })
    const comment = map.addLink(n(c), { kind: 'link', id: l, t: 0.5 })!
    const end = () => routeAll(map.getSnapshot()).get(comment)!.b
    const before = end()
    expect(before).toEqual(curvePoint(routeAll(map.getSnapshot()).get(l)!, 0.5))
    const dragged = routeDragged(map.getSnapshot(), { ids: new Set([b]), dx: 0, dy: -200 }).get(comment)!.b
    map.moveNodes([b], 0, -200)
    expect(end()).not.toEqual(before)
    expect(end()).toEqual(dragged)
    map.remove([a])
    expect(map.getSnapshot().links.size).toBe(0)
    expect(map.getSnapshot().nodes.has(c)).toBe(true)
  })

  it('refuses to attach a link to itself or in a loop', () => {
    const { map, l } = pair()
    const c = map.addNode({ type: 'rectangle', x: 200, y: 300 })
    const comment = map.addLink(n(c), { kind: 'link', id: l, t: 0.5 })!
    map.reattach(l, 'to', { kind: 'link', id: comment, t: 0.5 })
    map.reattach(l, 'to', { kind: 'link', id: l, t: 0.5 })
    expect(map.getSnapshot().links.get(l)!.to.kind).toBe('node')
  })

  it('deletes stickers with what they sit on', () => {
    const { map, a, l } = pair()
    map.addSticker('star', n(a))
    const q = map.addSticker('question', { kind: 'link', id: l, t: 0.4 })
    map.setQuestion(q, 'Really?', true)
    map.remove([a])
    expect(map.getSnapshot().stickers.size).toBe(0)
    map.undo()
    expect(map.getSnapshot().stickers.get(q)!.text).toBe('Really?')
  })
})

describe('search', () => {
  it('finds text and category names, ignoring case and accents', () => {
    const { map, a, b } = pair()
    const g = map.addNode({ type: 'rectangle', x: 0, y: 500, text: 'Τραπέζι φίλος' })
    const people = map.addCategory({ name: 'People', color: 'pink' })
    map.setCategory([b], people, true)
    expect(searchNodes(map.getSnapshot(), 'TABLE')).toEqual([a])
    expect(searchNodes(map.getSnapshot(), 'τραπεζι ΦΙΛΟΣ')).toEqual([g])
    expect(searchNodes(map.getSnapshot(), 'peop')).toEqual([b])
    expect(searchNodes(map.getSnapshot(), ' ')).toEqual([])
  })
})
