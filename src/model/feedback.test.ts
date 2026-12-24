import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { boxOf, routeAll } from '../geometry/routing'
import { cropTo, layoutNode, pictureArea, resizeTo } from '../geometry/text'
import { pictureAddress } from './examples'
import { highlight, NO_FILTERS, UNTYPED_ID } from './filters'
import { MapDoc, panelsInOrder } from './mapDoc'
import { DARK, LIGHT, PANEL_COLORS, TINT } from './palette'
import type { Endpoint } from './types'

const n = (id: string): Endpoint => ({ kind: 'node', id })
function start() {
  const map = new MapDoc()
  const a = map.addNode({ type: 'rectangle', x: 0, y: 0, text: 'Table' }), b = map.addNode({ type: 'thought', x: 400, y: 0, text: 'Love' })
  return { map, a, b, node: (id: string) => map.getSnapshot().nodes.get(id)!, snap: () => map.getSnapshot() }
}

describe('copying', () => {
  it('copies nodes with the link between them, in one undo step', () => {
    const { map, a, b, snap } = start()
    const l = map.addLink(n(a), n(b))!
    map.setLinkLabel(l, 'why', false)
    const c = map.addCategory({ name: 'X', color: 'clay' })
    map.setCategory([a], c, true)
    const ids = map.pasteItems(map.copyItems(new Set([a, b])), 20, 30)
    expect(ids).toHaveLength(3)
    expect(snap().nodes.get(ids[0])).toMatchObject({ x: 20, y: 30, text: 'Table', categories: [c] })
    expect(snap().links.get(ids[2])).toMatchObject({ from: n(ids[0]), to: n(ids[1]), label: 'why' })
    map.undo()
    expect([snap().nodes.size, snap().links.size]).toEqual([2, 1])
  })
  it('copies a link alone beside its original, even with exact anchors', () => {
    const { map, a, b, snap } = start()
    const l = map.addLink(n(a), n(b), { side: 'top', t: 0.5 }, { side: 'top', t: 0.5 })!
    const [copy] = map.pasteItems(map.copyItems(new Set([l])), 20, 20)
    expect(snap().links.get(copy)).toMatchObject({ from: n(a), to: n(b) })
    expect(routeAll(snap()).get(copy)).not.toEqual(routeAll(snap()).get(l))
  })
  it('pastes into another map without what that map lacks', () => {
    const { map, a, b } = start()
    const c = map.addCategory({ name: 'X', color: 'clay' })
    map.setCategory([a], c, true); map.setFill([b], c)
    const l = map.addLink(n(a), n(b))!
    const other = new MapDoc()
    other.pasteItems(map.copyItems(new Set([a, l])), 0, 0)
    expect([...other.getSnapshot().nodes.values()][0].categories).toEqual([])
    expect(other.getSnapshot().links.size).toBe(0)
  })
})

describe('sizes', () => {
  it('keeps the opposite corner still, and never hides text', () => {
    const { map, a, node, snap } = start()
    const before = boxOf(snap(), node(a))
    map.resizeNode(a, resizeTo(node(a), snap().categories, 'nw', { x: before.x - 100, y: before.y - 60 }), false)
    const after = boxOf(snap(), node(a))
    expect(after).toMatchObject({ w: before.w + 100, h: before.h + 60 })
    expect(after.x + after.w).toBeCloseTo(before.x + before.w)
    map.setText(a, 'many words that need several lines in a narrow box', false)
    map.resizeNode(a, resizeTo(node(a), snap().categories, 'se', { x: after.x + 10, y: after.y + 10 }), false)
    const layout = layoutNode(node(a), snap().categories)
    expect(layout.textTop + layout.lines.length * layout.lineHeight).toBeLessThan(layout.box.h)
    expect(layout.box.x).toBeCloseTo(after.x)
    expect(layout.lines.length).toBeGreaterThan(5)
  })
  it('keeps text inside a large round thought', () => {
    const { b, node, snap } = start()
    const { box, lines, side } = layoutNode({ ...node(b), text: 'word '.repeat(60).trim(), w: 320, h: 260 }, snap().categories)
    expect(lines.length).toBeGreaterThan(5)
    expect(side).toBeGreaterThan(28)
    expect(box.r).toBe(100)
  })
  it('grows with the font', () => {
    const { map, a, node, snap } = start()
    const small = boxOf(snap(), node(a))
    map.setFontSizes(new Map([[a, 48]]))
    expect(boxOf(snap(), node(a)).h).toBeGreaterThan(small.h)
  })
  it('crops a picture in place, keeps proportions when resizing, and can restore it', () => {
    const map = new MapDoc()
    const id = map.addNode({ type: 'image', assetId: 'x', x: 0, y: 0, w: 200, h: 100 })
    const node = () => map.getSnapshot().nodes.get(id)!, cats = map.getSnapshot().categories
    const full = pictureArea(node(), cats).full
    map.cropImage(id, cropTo(node(), cats, { x: 0.25, y: 0, w: 0.5, h: 1 }))
    expect(node()).toMatchObject({ w: 100, h: 100, crop: { x: 0.25 } })
    expect(pictureArea(node(), cats).full).toEqual(full)
    map.setText(id, 'A caption', false)
    const { box } = layoutNode(node(), cats)
    map.resizeNode(id, resizeTo(node(), cats, 'se', { x: box.x + box.w * 3, y: box.y }), false)
    expect(node().w).toBe(node().h)
    map.cropImage(id, cropTo(node(), cats, { x: 0, y: 0, w: 1, h: 1 }))
    expect(node().crop).toBeUndefined()
    expect(node().w! / node().h!).toBeCloseTo(2)
  })
})

describe('colors', () => {
  it('has a header and tint for every panel color, and 14 category colors', () => {
    const all = [...PANEL_COLORS.analysis, ...PANEL_COLORS.ideation]
    expect(new Set(all.map((c) => DARK[c])).size).toBe(10)
    expect(new Set(all.map((c) => TINT[c])).size).toBe(10)
    expect(new Set(Object.values(LIGHT)).size).toBe(14)
  })
  it('gives panels from earlier maps distinct new colors of the right kind', () => {
    const old = { analysis: ['blue', 'teal', 'green', 'lime', 'yellow'], ideation: ['purple', 'pink', 'red', 'orange', 'sand'] }
    const doc = new Y.Doc()
    for (const [kind, colors] of Object.entries(old)) colors.forEach((color, i) => doc.getMap('panels').set(kind + i, new Y.Map(Object.entries({ kind, name: color, color, z: i }))))
    const panels = [...new MapDoc(doc).getSnapshot().panels.values()]
    for (const kind of ['analysis', 'ideation'] as const) {
      expect(new Set(panels.filter((p) => p.kind === kind).map((p) => p.color))).toEqual(new Set(PANEL_COLORS[kind]))
    }
  })
})

it('reorders panels of both kinds together', () => {
  const map = new MapDoc()
  const ids = [map.addPanel('analysis', { name: '1', color: 'coral' }), map.addPanel('analysis', { name: '2', color: 'teal' }), map.addPanel('ideation', { name: '3', color: 'plum' })]
  map.movePanel(ids[2], ids[1])
  const names = () => panelsInOrder(map.getSnapshot()).map((p) => p.name).join('')
  expect(names()).toBe('132')
  map.movePanel(ids[0], null)
  expect(names()).toBe('321')
})

it('filters items without a category', () => {
  const { map, a, b, snap } = start()
  map.setCategory([a], map.addCategory({ name: 'X', color: 'moss' }), true)
  expect([...highlight(snap(), { ...NO_FILTERS, categories: [UNTYPED_ID] })!.nodes]).toEqual([b])
})

it('finds the picture inside a Google Images address', () => {
  expect(pictureAddress('https://www.google.com/imgres?imgurl=https%3A%2F%2Fexample.com%2Fa.jpg&tbnid=x')).toBe('https://example.com/a.jpg')
  expect(pictureAddress('https://example.com/imgres?imgurl=x')).toBe('https://example.com/imgres?imgurl=x')
})
