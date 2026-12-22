import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { autoPins } from '../geometry/links'
import { marksOf, tabPoint, tabsAcross, tabsWidth } from '../geometry/marks'
import { exampleName, itemName, webAddress } from './examples'
import { highlight, NO_FILTERS } from './filters'
import { MapDoc } from './mapDoc'
import { floatingIslands } from './queries'
import { searchNodes } from './search'
import type { Endpoint } from './types'

const n = (id: string): Endpoint => ({ kind: 'node', id })

function example() {
  const map = new MapDoc()
  const [a, b, c] = ['Table', 'Students', 'Love'].map((text, i) => map.addNode({ type: 'rectangle', x: i * 300, y: 0, text }))
  const link = map.addLink(n(a), n(b))!
  const analysis = map.addPanel('analysis', { name: 'Tables', color: 'blue' })
  const ideation = map.addPanel('ideation', { name: 'Questions', color: 'purple' })
  return { map, a, b, c, link, analysis, ideation, snap: () => map.getSnapshot() }
}

describe('analysis', () => {
  it('gives each example the next free letter in its panel', () => {
    const { map, analysis } = example()
    const first = map.addExample(analysis), second = map.addExample(analysis)
    map.updateExample(second, { symbol: '★' })
    map.addExample(analysis)
    map.remove([first])
    map.addExample(analysis)
    expect(map.examplesIn(analysis).map((e) => e.symbol)).toEqual(['★', 'B', 'A'])
    const other = map.addPanel('analysis', { name: 'Other', color: 'teal' })
    map.addExample(other)
    expect(map.examplesIn(other)[0].symbol).toBe('A')
  })
  it('names an example after its first file until it is named', () => {
    const { map, analysis, snap } = example()
    const e = map.addExample(analysis)
    const name = () => exampleName(snap(), snap().examples.get(e)!)
    expect(name()).toBe('Example A')
    map.addFile(e, { name: 'santa claus.puzzle.jpg', assetId: 'x', mime: 'image/jpeg' })
    expect(name()).toBe('santa claus.puzzle')
    map.updateExample(e, { name: 'Santa' })
    expect(name()).toBe('Santa')
  })
  it('removes markers and files with an example, and restores them on undo', () => {
    const { map, a, b, analysis, snap } = example()
    const e = map.addExample(analysis)
    map.addFile(e, { name: 'x', url: 'https://example.com' })
    map.place(e, [n(a), n(b)])
    map.remove([e])
    expect([snap().placements.size, snap().files.size]).toEqual([0, 0])
    map.undo()
    expect([snap().placements.size, snap().files.size]).toEqual([2, 1])
    map.remove([analysis])
    expect([snap().examples.size, snap().placements.size]).toEqual([0, 0])
  })
  it('is found by search and filter, and is not a link', () => {
    const { map, c, analysis, snap } = example()
    const e = map.addExample(analysis)
    map.updateExample(e, { name: 'Rope' })
    map.place(e, [n(c)])
    expect(searchNodes(snap(), 'rope')).toEqual([c])
    expect([...highlight(snap(), { ...NO_FILTERS, example: e })!.nodes]).toEqual([c])
    expect(floatingIslands(snap()).map((x) => x.id)).toEqual([c])
  })
  it('accepts only real web addresses', () => {
    expect(webAddress('example.com/a')).toBe('https://example.com/a')
    expect(webAddress('http://example.com')).toBe('http://example.com/')
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc', 'two words', 'nothing', '']) expect(webAddress(bad)).toBeNull()
  })
})

describe('ideation', () => {
  it('numbers markers after the highest, and leaves gaps', () => {
    const { map, ideation } = example()
    const [, two] = [1, 2, 3].map(() => map.addMarker(ideation))
    map.remove([two])
    expect(map.markersIn(ideation).map((m) => m.number)).toEqual([1, 3])
    map.addMarker(ideation)
    expect(map.markersIn(ideation).map((m) => m.number)).toEqual([1, 3, 4])
  })
  it('starts a marker with an empty proposition, and undoes both at once', () => {
    const { map, ideation, snap } = example()
    map.addMarker(ideation)
    expect(snap().propositions.size).toBe(1)
    map.undo()
    expect([snap().markers.size, snap().propositions.size]).toEqual([0, 0])
  })
  it('lists items in the order placed, and lets them be reordered', () => {
    const { map, a, b, c, link, ideation, snap } = example()
    const m = map.addMarker(ideation)
    map.place(m, [n(c)]); map.place(m, [n(a), n(c)]); map.place(m, [{ kind: 'link', id: link, t: 0.5 }]); map.place(m, [n(b)])
    const names = () => map.placementsOf(m).map((p) => itemName(snap(), p.on))
    expect(names()).toEqual(['Love', 'Table', 'Table → Students', 'Students'])
    map.reorderPlacement(`${m}@${b}`, `${m}@${c}`)
    map.reorderPlacement(`${m}@${c}`, null)
    expect(names()).toEqual(['Students', 'Table', 'Table → Students', 'Love'])
    map.setText(a, 'Desk', false)
    expect(names()[1]).toBe('Desk')
    map.remove([a])
    expect(names()).toEqual(['Students', 'Love'])
  })
  it('reorders groups without renumbering', () => {
    const { map, ideation } = example()
    const ids = [1, 2, 3].map(() => map.addMarker(ideation))
    map.moveMarker(ids[2], ids[0])
    map.moveMarker(ids[0], null)
    expect(map.markersIn(ideation).map((m) => m.number)).toEqual([3, 2, 1])
  })
  it('moves a marker between items in place, without doubling', () => {
    const { map, a, b, c, ideation } = example()
    const m = map.addMarker(ideation)
    map.place(m, [n(a), n(b)])
    map.movePlacement(`${m}@${a}`, n(c))
    expect(map.placementsOf(m).map((p) => p.on.id)).toEqual([c, b])
    map.movePlacement(`${m}@${c}`, n(b))
    expect(map.placementsOf(m).map((p) => p.on.id)).toEqual([b])
  })
  it('does not double when two people place the same marker at once', () => {
    const { map, a, ideation } = example()
    const m = map.addMarker(ideation)
    const two = new MapDoc()
    Y.applyUpdate(two.doc, Y.encodeStateAsUpdate(map.doc))
    map.place(m, [n(a)]); two.place(m, [n(a)])
    Y.applyUpdate(map.doc, Y.encodeStateAsUpdate(two.doc))
    expect(map.placementsOf(m)).toHaveLength(1)
  })
})

describe('marker tabs', () => {
  const box = { x: 0, y: 0, w: 120, h: 60, r: 0 }
  it('stacks markers that do not fit side by side', () => {
    const across = tabsAcross(box)
    expect(across).toBe(3)
    expect(tabPoint(box, across, 'top')).toEqual({ x: tabPoint(box, 0, 'top').x, y: tabPoint(box, 0, 'top').y - 26 })
    expect(tabPoint(box, 0, 'bottom').y).toBeGreaterThan(60)
  })
  it('keeps link ends clear of the tabs', () => {
    const wide = { ...box, w: 200, tabsTop: tabsWidth({ ...box, w: 200 }, 2) }
    const below = autoPins({ ...box, w: 200, y: -300 }, wide)[1]
    expect(below.side).toBe('top')
    expect(below.t * 200).toBeGreaterThan(wide.tabsTop)
  })
  it('puts analysis below, ideation above, and leaves out hidden ones', () => {
    const { map, a, analysis, ideation, snap } = example()
    const e = map.addExample(analysis), m = map.addMarker(ideation)
    map.place(e, [n(a)]); map.place(m, [n(a)])
    const marks = marksOf(snap()).get(a)!
    expect([marks.top.map((x) => x.symbol), marks.bottom.map((x) => x.symbol)]).toEqual([['1'], ['A']])
    expect(marksOf(snap(), new Set([m])).get(a)!.top).toEqual([])
  })
})
