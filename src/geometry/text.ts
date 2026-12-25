import { webAddress } from '../model/address'
import { LIGHT } from '../model/palette'
import type { Box, Category, Crop, NodeData, Point } from '../model/types'

/** The standard text size, and the steps the user can choose from. */
export const FONT_SIZE = 17
export const FONT_SIZES = [11, 13, 15, 17, 20, 24, 30, 38, 48, 64]
const lineHeight = (size: number) => Math.round(size * 1.35)
export const FONT_FAMILY = "'Inter Variable', Inter, system-ui, sans-serif"

const MAX_TEXT_WIDTH = 230
export const CHIP_FONT_SIZE = 12.5
export const CHIP_HEIGHT = 19
const CHIP_GAP = 4
export const IMAGE_PADDING = 5
export const MIN_SIZE = { w: 60, h: 36 }

type Measure = (text: string) => number
type Categories = ReadonlyMap<string, Category>

let ctx: CanvasRenderingContext2D | null | undefined
const widths = new Map<string, number>()

export function textWidth(text: string, size: number, italic: boolean, bold = false): number {
  const font = `${italic ? 'italic ' : ''}${bold ? 700 : 400} ${size}px ${FONT_FAMILY}`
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

export interface TextPart { text: string; href?: string }

/** Find web addresses, also where wrapping has split one over several lines. */
export function linkedParts(text: string, lines: string[]): Map<number, TextPart[]> {
  const out = new Map<number, TextPart[]>()
  const found = [...text.matchAll(/(?:https?:\/\/|www\.)[^\s<>"]+/gi)].flatMap((m) => {
    // Punctuation after an address belongs to the sentence.
    const address = m[0].replace(/[.,;:!?'’”)\]]+$/, '')
    const href = webAddress(address)
    return href ? [{ start: m.index, end: m.index + address.length, href }] : []
  })
  if (!found.length) return out
  let at = 0
  lines.forEach((line, i) => {
    const start = Math.max(at, text.indexOf(line, at)), end = start + line.length
    at = end
    const parts: TextPart[] = []
    let done = start
    for (const f of found) {
      const from = Math.max(f.start, start), to = Math.min(f.end, end)
      if (from >= to) continue
      if (from > done) parts.push({ text: text.slice(done, from) })
      parts.push({ text: text.slice(from, to), href: f.href })
      done = to
    }
    if (!parts.length) return
    if (done < end) parts.push({ text: text.slice(done, end) })
    out.set(i, parts)
  })
  return out
}

export const isItalic = (n: NodeData) => n.italic ?? n.type === 'thought'

export interface NodeLayout {
  box: Box
  lines: string[]
  /** For lines containing a web address: their parts, with where each leads. */
  linked: Map<number, TextPart[]>
  fontSize: number
  lineHeight: number
  /** Where the text starts, from the box's top, and the space kept free on each side of it. */
  textTop: number
  side: number
  chips: Chip[]
}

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
    const name = shorten(category.name, Math.max(24, Math.min(190, max - 12)), width)
    const w = Math.ceil(width(name)) + 12
    let row = rows.at(-1)
    if (!row || row.w + CHIP_GAP + w > max) rows.push((row = { chips: [], w: -CHIP_GAP }))
    row.chips.push({ id, name, color: LIGHT[category.color], x: row.w + CHIP_GAP, y: (rows.length - 1) * (CHIP_HEIGHT + CHIP_GAP), w })
    row.w += CHIP_GAP + w
  }
  return rows
}

/** Size is worked out from content and any size chosen by hand, so all users always agree on it. */
export function layoutNode(node: NodeData, categories: Categories): NodeLayout {
  const known = cache.get(node)
  if (known?.categories === categories) return known.layout
  const layout = node.type === 'image' ? layoutImage(node, categories) : layoutText(node, categories)
  cache.set(node, { categories, layout })
  return layout
}

function finish(node: NodeData, w: number, h: number, r: number, rows: ReturnType<typeof chipRows>, chipTop: number) {
  return {
    box: { x: node.x - w / 2, y: node.y - h / 2, w, h, r },
    chips: rows.flatMap((row) => row.chips.map((c) => ({ ...c, x: c.x + (w - row.w) / 2, y: c.y + chipTop }))),
  }
}
const heightOf = (rows: unknown[]) => rows.length * (CHIP_HEIGHT + CHIP_GAP) - CHIP_GAP
const widest = (values: number[]) => Math.ceil(Math.max(0, ...values))

/** From top to bottom: picture, text, categories. */
function layoutImage(node: NodeData, categories: Categories): NodeLayout {
  const fontSize = node.fontSize ?? FONT_SIZE, line = lineHeight(fontSize)
  const width: Measure = (t) => textWidth(t, fontSize, isItalic(node), node.bold)
  const imageW = node.w ?? 160, imageH = node.h ?? 100
  const room = Math.max(120, imageW - 4)
  const lines = node.text ? wrap(node.text, room, width) : []
  const rows = chipRows(node, categories, Math.max(imageW, MAX_TEXT_WIDTH))
  const textTop = IMAGE_PADDING + imageH + 6
  const contentEnd = lines.length ? textTop + lines.length * line : IMAGE_PADDING + imageH
  const chipTop = contentEnd + (lines.length ? 5 : 7)
  const w = Math.max(imageW, widest(lines.map(width)) + 8, widest(rows.map((r) => r.w)) + 6) + IMAGE_PADDING * 2
  const h = rows.length ? chipTop + heightOf(rows) + 7 : contentEnd + (lines.length ? 7 : IMAGE_PADDING)
  return { ...finish(node, w, h, 0, rows, chipTop), lines, linked: linkedParts(node.text, lines), fontSize, lineHeight: line, textTop, side: (w - room) / 2 }
}

function layoutText(node: NodeData, categories: Categories): NodeLayout {
  const thought = node.type === 'thought'
  const fontSize = node.fontSize ?? FONT_SIZE, line = lineHeight(fontSize)
  const width: Measure = (t) => textWidth(t, fontSize, isItalic(node), node.bold)
  const tagged = node.categories.some((c) => categories.has(c))
  const pad = tagged ? (thought ? 15 : 12) : thought ? 17 : 16
  const base = thought ? 28 : tagged ? 16 : 20
  const roundEnds = (h: number) => {
    const r = thought ? Math.min(100, h / 2) : 0
    // Content near the top and bottom must clear a thought's rounded ends.
    return { r, side: thought ? Math.max(base, r - Math.sqrt(Math.max(0, r * r - (r - pad) ** 2)) + 10) : base }
  }

  let side = base, r = 0, room = 0, h = 0, contentH = 0, chipTop = 0
  let lines: string[] = [], rows: ReturnType<typeof chipRows> = []
  // With a width set by hand, rounder ends leave less room, which can add lines: settle in a few rounds.
  for (let round = 0; round < (node.w && thought ? 3 : 1); round++) {
    room = node.w ? Math.max(24, node.w - side * 2) : MAX_TEXT_WIDTH * Math.max(1, fontSize / FONT_SIZE)
    lines = wrap(node.text, room, width)
    rows = chipRows(node, categories, node.w ? room : Math.max(widest(lines.map(width)), MAX_TEXT_WIDTH))
    chipTop = pad + lines.length * line + 5
    contentH = rows.length ? chipTop + heightOf(rows) + (thought ? 15 : 11) : chipTop - 5 + pad
    h = Math.max(contentH, node.h ?? 0)
    ;({ r, side } = roundEnds(h))
  }
  const content = Math.max(widest(lines.map(width)), widest(rows.map((row) => row.w)))
  const w = node.w ? Math.max(node.w, content + 16) : Math.max(thought ? 130 : 120, content + side * 2)
  const spare = (h - contentH) / 2
  return { ...finish(node, w, h, r, rows, chipTop + spare), lines, linked: linkedParts(node.text, lines), fontSize, lineHeight: line, textTop: pad + spare, side: node.w ? (w - room) / 2 : side }
}

export type Corner = 'nw' | 'ne' | 'sw' | 'se'

/**
 * The size and centre a node gets when a corner is dragged to a point. The
 * opposite corner stays where it is. Pictures keep their proportions, and
 * nothing gets smaller than its text.
 */
export function resizeTo(node: NodeData, categories: Categories, corner: Corner, to: Point) {
  const { box } = layoutNode(node, categories)
  const right = corner[1] === 'e' ? 1 : -1, down = corner[0] === 's' ? 1 : -1
  const fixed = { x: right > 0 ? box.x : box.x + box.w, y: down > 0 ? box.y : box.y + box.h }
  let w = Math.round(Math.max(MIN_SIZE.w, (to.x - fixed.x) * right)), h = Math.round(Math.max(MIN_SIZE.h, (to.y - fixed.y) * down))
  if (node.type === 'image') {
    const imageW = node.w ?? 160, imageH = node.h ?? 100
    const wanted = Math.max((w - IMAGE_PADDING * 2) / imageW, (h - (box.h - imageH)) / imageH)
    const k = Math.min(2400 / Math.max(imageW, imageH), Math.max(24 / Math.min(imageW, imageH), wanted))
    w = Math.round(imageW * k)
    h = Math.round(imageH * k)
  }
  const next = layoutNode({ ...node, w, h }, categories).box
  return { w, h, x: fixed.x + (right * next.w) / 2, y: fixed.y + (down * next.h) / 2 }
}

/** Where a picture's visible part and its full extent lie on the map. */
export function pictureArea(node: NodeData, categories: Categories) {
  const { box } = layoutNode(node, categories)
  const w = node.w ?? 160, h = node.h ?? 100, crop = node.crop ?? { x: 0, y: 0, w: 1, h: 1 }
  const x = box.x + (box.w - w) / 2, y = box.y + IMAGE_PADDING
  const full = { w: w / crop.w, h: h / crop.h }
  return { crop, full: { ...full, x: x - crop.x * full.w, y: y - crop.y * full.h } }
}

/** Crop a picture without moving what stays visible. */
export function cropTo(node: NodeData, categories: Categories, crop: Crop) {
  const { full } = pictureArea(node, categories)
  const w = Math.max(1, full.w * crop.w), h = Math.max(1, full.h * crop.h)
  const whole = crop.w > 0.999 && crop.h > 0.999
  const next = layoutNode({ ...node, w, h }, categories).box
  return {
    w, h, crop: whole ? undefined : crop,
    x: full.x + crop.x * full.w + w / 2, y: full.y + crop.y * full.h - IMAGE_PADDING + next.h / 2,
  }
}

/** A node's background: the user's choice, or else the color of its only category. */
export function nodeFill(node: NodeData, categories: Categories): string | null {
  if (node.fill === 'white') return null
  const chosen = node.fill && categories.get(node.fill)
  if (chosen) return LIGHT[chosen.color]
  const own = node.categories.filter((id) => categories.has(id))
  return own.length === 1 ? LIGHT[categories.get(own[0])!.color] : null
}
