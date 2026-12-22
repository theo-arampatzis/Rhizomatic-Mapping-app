import { describe, expect, it } from 'vitest'
import { testMap } from '../dev/testMap'
import { highlight, NO_FILTERS, UNTYPED_ID, type Filters } from './filters'
import { MapDoc } from './mapDoc'
import { countLinks, describeLinks, floatingIslands, halfIslands, leastMapped, mostConnected } from './queries'
import type { Arrows, Endpoint } from './types'

const n = (id: string): Endpoint => ({ kind: 'node', id })

/** a → b → c, a – d (untyped), e comments on a → b, f is alone. */
function example() {
  const map = new MapDoc()
  const id: Record<string, string> = {}
  for (const name of 'abcdef') id[name] = map.addNode({ type: 'rectangle', x: name.charCodeAt(0) * 200, y: 0, text: name })
  const type = (arrows: Arrows) => map.addLinkType({ meaning: arrows, color: 'black', width: 1.5, style: 'solid', arrows })
  const leads = type('forward')
  const link = (from: string, to: Endpoint, typeId?: string) => {
    const l = map.addLink(n(id[from]), to)!
    if (typeId) map.setLinkType(l, typeId)
    return l
  }
  const ab = link('a', n(id.b), leads), bc = link('b', n(id.c), leads), ad = link('a', n(id.d))
  const comment = link('e', { kind: 'link', id: ab, t: 0.5 })
  const people = map.addCategory({ name: 'People', color: 'pink' }), places = map.addCategory({ name: 'Places', color: 'sand' })
  map.setCategory([id.a, id.b], people, true)
  map.setCategory([id.c, id.f], places, true)
  map.addSticker('star', n(id.f))
  const show = (f: Partial<Filters>) => {
    const h = highlight(map.getSnapshot(), { ...NO_FILTERS, ...f })
    if (!h) return null
    const names = [...h.nodes].map((x) => map.getSnapshot().nodes.get(x)!.text).sort().join('')
    const links = Object.entries({ ab, bc, ad, comment }).filter(([, l]) => h.links.has(l)).map(([k]) => k)
    return [names, ...links]
  }
  return { map, id, type, link, leads, people, places, ab, show }
}

describe('filters', () => {
  it('adds up categories, and shows links between the nodes that stay', () => {
    const { show, people, places } = example()
    expect(show({})).toBeNull()
    expect(show({ categories: [people] })).toEqual(['ab', 'ab'])
    expect(show({ categories: [people, places] })).toEqual(['abcf', 'ab', 'bc'])
  })
  it('shows links of a type with the nodes they connect', () => {
    const { show, leads } = example()
    expect(show({ linkTypes: [leads] })).toEqual(['abc', 'ab', 'bc'])
    expect(show({ linkTypes: [UNTYPED_ID] })).toEqual(['ade', 'ad', 'comment'])
  })
  it('shows a node with its direct neighbours only', () => {
    const { show, id } = example()
    expect(show({ node: id.a })).toEqual(['abd', 'ab', 'ad'])
    expect(show({ node: id.f })).toEqual(['f'])
    expect(show({ node: id.e })).toEqual(['e', 'ab', 'comment'])
  })
  it('narrows when kinds are combined', () => {
    const { show, id, people, places, leads } = example()
    expect(show({ categories: [people], node: id.b })).toEqual(['ab', 'ab'])
    expect(show({ categories: [places], linkTypes: [leads] })).toEqual(['c'])
    expect(show({ categories: [places], query: { kind: 'floatingIslands' } })).toEqual(['f'])
  })
  it('ignores filters whose category, type or node was deleted', () => {
    const { map, show, id, people, leads } = example()
    map.deleteCategory(people); map.deleteLinkType(leads); map.remove([id.a])
    expect(show({ categories: [people], linkTypes: [leads], node: id.a })).toBeNull()
  })
})

describe('queries', () => {
  it('never counts link-to-links or stickers', () => {
    const { map } = example()
    expect(floatingIslands(map.getSnapshot()).map((x) => x.text)).toEqual(['e', 'f'])
    expect(halfIslands(map.getSnapshot()).map((x) => x.text)).toEqual(['c', 'd'])
  })
  it('breaks links down by direction, following reversed and two-way arrows', () => {
    const { map, id, type, link, ab } = example()
    const of = (x: string) => describeLinks(countLinks(map.getSnapshot()).get(id[x])!)
    expect(of('a')).toBe('2 links (1 out, 1 undirected)')
    expect(of('b')).toBe('2 links (1 in, 1 out)')
    map.reverseLink(ab)
    expect(of('a')).toBe('2 links (1 in, 1 undirected)')
    link('f', n(id.a), type('both')); link('f', n(id.a), type('backward'))
    expect(of('f')).toBe('2 links (1 in, 1 two-way)')
    expect(of('d')).toBe('1 link (1 undirected)')
  })
  it('lists ten most connected nodes plus ties at tenth place', () => {
    const map = new MapDoc()
    const hub = map.addNode({ type: 'rectangle', x: 0, y: 0, text: 'hub' })
    for (let i = 0; i < 14; i++) map.addLink(n(hub), n(map.addNode({ type: 'rectangle', x: i, y: 9 })))
    map.addNode({ type: 'rectangle', x: 0, y: 99 })
    const result = mostConnected(map.getSnapshot())
    expect(result).toHaveLength(15)
    expect(result[0].count.total).toBe(14)
    expect(mostConnected(new MapDoc().getSnapshot())).toEqual([])
  })
  it('marks categories under a quarter of the average', () => {
    const map = new MapDoc()
    const nodes = Array.from({ length: 12 }, (_, i) => map.addNode({ type: 'rectangle', x: i, y: 0 }))
    const [big, exact, none] = ['big', 'exact', 'none'].map((name) => map.addCategory({ name, color: 'red' }))
    map.setCategory(nodes.slice(0, 11), big, true)
    map.setCategory(nodes.slice(11), exact, true) // average 4, a quarter is exactly 1
    expect(leastMapped(map.getSnapshot()).map((r) => [r.category.id, r.count, r.low])).toEqual([[none, 0, true], [exact, 1, false], [big, 11, false]])
  })
  it('answers well within 300 ms on the 600-node map', () => {
    const map = new MapDoc()
    map.load('Test', testMap())
    const start = performance.now()
    for (const kind of ['mostConnected', 'floatingIslands', 'halfIslands', 'leastMapped'] as const) {
      highlight(map.getSnapshot(), { ...NO_FILTERS, categories: ['c0', 'c1'], linkTypes: ['y0'], node: 't5', query: { kind } })
    }
    expect((performance.now() - start) / 4).toBeLessThan(100)
  })
})
