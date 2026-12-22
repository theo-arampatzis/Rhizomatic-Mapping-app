import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { testMap } from '../dev/testMap'
import { MapDoc } from './mapDoc'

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
    const { nodes, links } = testMap()
    map.load('Test', nodes, links)
    expect(map.getSnapshot().nodes.size).toBe(600)
    expect(map.canUndo).toBe(false)
  })
})
