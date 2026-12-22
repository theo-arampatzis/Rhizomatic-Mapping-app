import { LIGHT } from '../model/palette'
import type { Box, Category, NodeData } from '../model/types'

/** One font size for all nodes, as the specification asks. */
export const FONT_SIZE = 17
export const LINE_HEIGHT = 23
export const FONT_FAMILY = "'Inter Variable', Inter, system-ui, sans-serif"

const MAX_TEXT_WIDTH = 230
export const CHIP_FONT_SIZE = 12.5
export const CHIP_HEIGHT = 19
const CHIP_GAP = 4
export const IMAGE_PADDING = 5

type Measure = (text: string) => number
type Categories = ReadonlyMap<string, Category>

let ctx: CanvasRenderingContext2D | null | undefined
const widths = new Map<string, number>()

export function textWidth(text: string, size: number, italic: boolean): number {
  const font = `${italic ? 'italic ' : ''}400 ${size}px ${FONT_FAMILY}`
  const key = font + text
  let w = widths.get(key)
  if (w === undefined) {
    if (ctx === undefined) ctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
    if (ctx) {
      ctx.font = font
      w = ctx.measureText(text).width
    } else w = text.length * size * 0.55
    if (widths.size > 20000) widths.clear()
    widths.set(key, w)
  }
  return w
}

/** Break text into lines that fit `max`. Words longer than a line are split. */
export function wrap(text: string, max: number, width: Measure): string[] {
  const out: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (let word of paragraph.split(' ')) {
      const joined = line ? `${line} ${word}` : word
      if (width(joined) <= max) { line = joined; continue }
      if (line) out.push(line)
      while (width(word) > max) {
        const chars = Array.from(word)
        let n = chars.length - 1
        while (n > 1 && width(chars.slice(0, n).join('')) > max) n--
        if (n < 1) break
        out.push(chars.slice(0, n).join(''))
        word = chars.slice(n).join('')
      }
      line = word
    }
    out.push(line)
  }
  return out
}

/** A category band: a chip inside the node's frame, positioned from the frame's corner. */
export interface Chip { id: string; name: string; color: string; x: number; y: number; w: number }

export interface NodeLayout { box: Box; lines: string[]; textTop: number; chips: Chip[] }

let cache = new WeakMap<NodeData, { categories: Categories; layout: NodeLayout }>()

/** Call when web fonts finish loading: every text width may have changed. */
export function resetTextLayout() {
  cache = new WeakMap()
  widths.clear()
}

function shorten(text: string, max: number, width: Measure) {
  if (width(text) <= max) return text
  const chars = Array.from(text)
  while (chars.length > 1 && width(`${chars.join('')}…`) > max) chars.pop()
  return `${chars.join('')}…`
}

/** Chips side by side, starting a new row when they would make the node too wide. */
function chipRows(node: NodeData, categories: Categories, max: number) {
  const width: Measure = (t) => textWidth(t, CHIP_FONT_SIZE, true)
  const rows: { chips: Chip[]; w: number }[] = []
  for (const id of node.categories) {
    const category = categories.get(id)
    if (!category) continue
    const name = shorten(category.name, 190, width)
    const w = Math.ceil(width(name)) + 12
    let row = rows.at(-1)
    if (!row || row.w + CHIP_GAP + w > max) rows.push((row = { chips: [], w: -CHIP_GAP }))
    row.chips.push({ id, name, color: LIGHT[category.color], x: row.w + CHIP_GAP, y: (rows.length - 1) * (CHIP_HEIGHT + CHIP_GAP), w })
    row.w += CHIP_GAP + w
  }
  return rows
}

/** Size is derived from content, never stored, so all users always agree on it. */
export function layoutNode(node: NodeData, categories: Categories): NodeLayout {
  const known = cache.get(node)
  if (known?.categories === categories) return known.layout
  const image = node.type === 'image', thought = node.type === 'thought'
  const width: Measure = (t) => textWidth(t, FONT_SIZE, thought)
  const lines = image ? [] : wrap(node.text, MAX_TEXT_WIDTH, width)
  const contentWidth = image ? node.w ?? 160 : Math.ceil(Math.max(0, ...lines.map(width)))
  const rows = chipRows(node, categories, Math.max(contentWidth, MAX_TEXT_WIDTH))
  const rowsHeight = rows.length * (CHIP_HEIGHT + CHIP_GAP) - CHIP_GAP
  const rowsWidth = Math.max(0, ...rows.map((r) => r.w))

  let w: number, h: number, r = 0, textTop = 0, chipTop: number
  if (image) {
    chipTop = IMAGE_PADDING + (node.h ?? 100) + 7
    w = Math.max(contentWidth, rowsWidth + 6) + IMAGE_PADDING * 2
    h = rows.length ? chipTop + rowsHeight + 7 : (node.h ?? 100) + IMAGE_PADDING * 2
  } else {
    const pad = rows.length ? (thought ? 15 : 12) : thought ? 17 : 16
    textTop = pad
    chipTop = pad + lines.length * LINE_HEIGHT + 5
    h = rows.length ? chipTop + rowsHeight + (thought ? 15 : 11) : chipTop - 5 + pad
    let side = rows.length ? 16 : 20
    if (thought) {
      r = Math.min(100, h / 2)
      // Content near the top and bottom must clear the rounded ends.
      side = Math.max(28, r - Math.sqrt(r * r - (r - pad) ** 2) + 10)
    }
    w = Math.max(thought ? 130 : 120, Math.max(contentWidth, rowsWidth) + side * 2)
  }
  const chips = rows.flatMap((row) => row.chips.map((c) => ({ ...c, x: c.x + (w - row.w) / 2, y: c.y + chipTop })))
  const layout = { box: { x: node.x - w / 2, y: node.y - h / 2, w, h, r }, lines, textTop, chips }
  cache.set(node, { categories, layout })
  return layout
}

/** A node's background: the user's choice, or else the color of its only category. */
export function nodeFill(node: NodeData, categories: Categories): string | null {
  if (node.fill === 'white') return null
  const chosen = node.fill && categories.get(node.fill)
  if (chosen) return LIGHT[chosen.color]
  const own = node.categories.filter((id) => categories.has(id))
  return own.length === 1 ? LIGHT[categories.get(own[0])!.color] : null
}
