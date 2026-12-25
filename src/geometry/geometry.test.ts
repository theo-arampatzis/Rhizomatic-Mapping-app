import { describe, expect, it } from 'vitest'
import type { Box } from '../model/types'
import { autoPins, curvePoint, nearestOnCurve, nearestPin, pinForDrop, pinPoint, routeLink, shapeLink, slice } from './links'
import { wrap } from './text'
import { fitView, toWorld, zoomAt } from './view'

const box = (x: number, y: number, w = 150, h = 60, r = 0): Box => ({ x, y, w, h, r })
const inside = (b: Box, p: { x: number; y: number }) =>
  p.x > b.x + 0.01 && p.x < b.x + b.w - 0.01 && p.y > b.y + 0.01 && p.y < b.y + b.h - 0.01

describe('link routing', () => {
  it('never crosses its own nodes, wherever they are', () => {
    let seed = 1
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    let checked = 0
    for (let i = 0; i < 4000; i++) {
      const a = box(0, 0, 80 + rnd() * 200, 40 + rnd() * 150)
      const b = box(rnd() * 1200 - 600, rnd() * 1200 - 600, 80 + rnd() * 200, 40 + rnd() * 150)
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) continue
      const c = routeLink(a, b, undefined, undefined, Math.floor(rnd() * 5) - 2)
      for (let t = 0; t <= 1; t += 0.02) {
        const p = curvePoint(c, t)
        expect(inside(a, p) || inside(b, p)).toBe(false)
      }
      checked++
    }
    expect(checked).toBeGreaterThan(3000)
  })

  it('uses the facing sides', () => {
    expect(autoPins(box(0, 0), box(400, 20)).map((p) => p.side)).toEqual(['right', 'left'])
    expect(autoPins(box(0, 0), box(10, -300)).map((p) => p.side)).toEqual(['top', 'bottom'])
  })

  it('separates links between the same nodes', () => {
    const [a1] = autoPins(box(0, 0), box(400, 0), -0.5)
    const [a2] = autoPins(box(0, 0), box(400, 0), 0.5)
    expect(a1.t).not.toBe(a2.t)
  })

  it('keeps the exact drop point near a border, but not deep inside', () => {
    expect(pinForDrop(box(0, 0), { x: 40, y: 3 }, 12)).toEqual({ side: 'top', t: 40 / 150 })
    expect(pinForDrop(box(0, 0), { x: 75, y: 30 }, 12)).toBeUndefined()
  })

  it('puts anchors on the rounded outline of a thought', () => {
    const pill = box(0, 0, 200, 60, 30)
    for (const p of [{ x: 4, y: 10 }, { x: 196, y: 55 }, { x: 100, y: 2 }]) {
      const q = pinPoint(pill, nearestPin(pill, p))
      const cx = Math.min(170, Math.max(30, q.x))
      expect(Math.hypot(q.x - cx, q.y - 30)).toBeCloseTo(30, 5)
    }
  })
})

describe('link drawing', () => {
  const curve = routeLink(box(0, 0), box(500, 200))
  it('slices and measures along a curve', () => {
    const part = slice(curve, 0.2, 0.7)
    expect(part.a.x).toBeCloseTo(curvePoint(curve, 0.2).x)
    expect(part.b.y).toBeCloseTo(curvePoint(curve, 0.7).y)
    expect(nearestOnCurve(curve, curvePoint(curve, 0.3)).t).toBeCloseTo(0.3, 1)
  })
  it('breaks the line behind a label and adds only the requested arrowheads', () => {
    const none = { start: false, end: false }
    expect(shapeLink(curve, none, 2, null).lines.match(/M/g)).toHaveLength(1)
    expect(shapeLink(curve, none, 2, { w: 60, h: 20 }).lines.match(/M/g)).toHaveLength(2)
    expect(shapeLink(curve, none, 2, null).heads).toBe('')
    expect(shapeLink(curve, { start: true, end: true }, 2, null).heads.match(/L/g)).toHaveLength(6)
  })
})

describe('text', () => {
  const width = (s: string) => s.length * 10
  it('wraps words, keeps line breaks and splits long words', () => {
    expect(wrap('one two three', 80, width)).toEqual(['one two', 'three'])
    expect(wrap('a\n\nb', 80, width)).toEqual(['a', '', 'b'])
    expect(wrap('abcdefghij', 40, width)).toEqual(['abcd', 'efgh', 'ij'])
  })
})

describe('view', () => {
  it('zooms around the pointer', () => {
    const v = { tx: 30, ty: -20, zoom: 1 }
    const at = { x: 200, y: 100 }
    const after = toWorld(zoomAt(v, at, 2.5), at)
    expect(after.x).toBeCloseTo(170)
    expect(after.y).toBeCloseTo(120)
  })
  it('fits and centres', () => {
    const v = fitView(box(0, 0, 2000, 1000), 1000, 800, 0)
    expect(v.zoom).toBe(0.5)
    expect(toWorld(v, { x: 500, y: 400 })).toEqual({ x: 1000, y: 500 })
  })
})
