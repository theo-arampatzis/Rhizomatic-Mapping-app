import { describe, expect, it } from 'vitest'
import { tabOutline } from '../geometry/marks'
import { layoutNode, linkedParts } from '../geometry/text'
import { highlight, NO_FILTERS } from './filters'
import { MapDoc } from './mapDoc'
import { leastConnected, mostMapped } from './queries'
import type { Endpoint } from './types'

const n = (id: string): Endpoint => ({ kind: 'node', id })

describe('web addresses in text', () => {
  it('stay clickable when split over lines, and leave punctuation out', () => {
    const text = 'See https://example.com/a-long-page, or www.test.org.'
    const parts = linkedParts(text, ['See https://exam', 'ple.com/a-long-', 'page, or', 'www.test.org.'])
    expect(parts.get(0)).toEqual([{ text: 'See ' }, { text: 'https://exam', href: 'https://example.com/a-long-page' }])
    expect(parts.get(1)).toEqual([{ text: 'ple.com/a-long-', href: 'https://example.com/a-long-page' }])
    expect(parts.get(2)).toEqual([{ text: 'page', href: 'https://example.com/a-long-page' }, { text: ', or' }])
    expect(parts.get(3)).toEqual([{ text: 'www.test.org', href: 'https://www.test.org/' }, { text: '.' }])
  })
  it('ignores ordinary text and unsafe addresses', () => {
    expect(linkedParts('a.b javascript:alert(1) https://', ['a.b javascript:alert(1) https://']).size).toBe(0)
  })
  it('always rebuilds the exact lines', () => {
    const map = new MapDoc()
    const id = map.addNode({ type: 'rectangle', x: 0, y: 0, w: 120, text: 'one  two https://example.com/one/two/three/four-five-six?x=1 end\n\nhttps://a.example/b' })
    const { lines, linked } = layoutNode(map.getSnapshot().nodes.get(id)!, map.getSnapshot().categories)
    expect(linked.size).toBeGreaterThan(3)
    for (const [i, parts] of linked) expect(parts.map((p) => p.text).join('')).toBe(lines[i])
  })
})

it('formats text, and lets a thought be upright', () => {
  const map = new MapDoc()
  const a = map.addNode({ type: 'thought', x: 0, y: 0, text: 'x' })
  map.setFormat([a], 'bold', true); map.setFormat([a], 'italic', false)
  expect(map.getSnapshot().nodes.get(a)).toMatchObject({ bold: true, italic: false })
  map.undo()
  expect(map.getSnapshot().nodes.get(a)!.italic).toBeUndefined()
})

it('gives one link its own thickness until another type is chosen', () => {
  const map = new MapDoc()
  const [a, b] = [0, 1].map((x) => map.addNode({ type: 'rectangle', x, y: 0 }))
  const l = map.addLink(n(a), n(b))!
  map.setLinkWidth(l, 4)
  expect(map.getSnapshot().links.get(l)!.width).toBe(4)
  map.setLinkType(l, map.addLinkType({ meaning: 'x', color: 'red', width: 1.5, style: 'solid', arrows: 'none' }))
  expect(map.getSnapshot().links.get(l)!.width).toBeUndefined()
})

describe('new queries', () => {
  it('lists the least connected nodes first, with ties at the tenth', () => {
    const map = new MapDoc()
    const ids = Array.from({ length: 14 }, (_, x) => map.addNode({ type: 'rectangle', x, y: 0 }))
    for (let i = 1; i < 14; i++) map.addLink(n(ids[0]), n(ids[i]))
    map.addLink(n(ids[1]), n(ids[2]))
    const alone = map.addNode({ type: 'rectangle', x: 0, y: 50 })
    const rows = leastConnected(map.getSnapshot())
    expect(rows[0].node.id).toBe(alone)
    expect(rows).toHaveLength(12)
    expect(rows.some((r) => r.node.id === ids[0])).toBe(false)
  })
  it('ranks categories by size and highlights the largest', () => {
    const map = new MapDoc()
    const ids = [0, 1, 2].map((x) => map.addNode({ type: 'rectangle', x, y: 0 }))
    const [small, big] = [map.addCategory({ name: 's', color: 'red' }), map.addCategory({ name: 'b', color: 'blue' })]
    expect(mostMapped(map.getSnapshot()).some((r) => r.top)).toBe(false)
    map.setCategory([ids[0]], small, true); map.setCategory([ids[1], ids[2]], big, true)
    expect(mostMapped(map.getSnapshot()).map((r) => [r.category.name, r.count, r.top])).toEqual([['b', 2, true], ['s', 1, false]])
    expect([...highlight(map.getSnapshot(), { ...NO_FILTERS, query: { kind: 'mostMapped' } })!.nodes]).toEqual([ids[1], ids[2]])
  })
})

it('draws one outline around all markers, stepping only for a partly filled row', () => {
  const box = { x: 0, y: 0, w: 160, h: 60, r: 0 }
  const curves = (count: number, side: 'top' | 'bottom') => tabOutline(box, count, side).path.match(/a/g)!.length
  expect([curves(1, 'top'), curves(4, 'top'), curves(5, 'top'), curves(8, 'bottom'), curves(7, 'bottom')]).toEqual([2, 2, 4, 2, 4])
})
