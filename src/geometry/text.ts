import type { Box, NodeData } from '../model/types'

/** One font size for all nodes, as the specification asks. */
export const FONT_SIZE = 17
export const LINE_HEIGHT = 23
export const FONT_FAMILY = "'Inter Variable', Inter, system-ui, sans-serif"

const MAX_TEXT_WIDTH = 230
export const IMAGE_PADDING = 5

type Measure = (text: string) => number

let ctx: CanvasRenderingContext2D | null | undefined
const widths = new Map<string, number>()

function measure(italic: boolean): Measure {
  return (text) => {
    const key = (italic ? 'i' : 'n') + text
    let w = widths.get(key)
    if (w === undefined) {
      if (ctx === undefined) ctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
      if (ctx) {
        ctx.font = `${italic ? 'italic ' : ''}400 ${FONT_SIZE}px ${FONT_FAMILY}`
        w = ctx.measureText(text).width
      } else w = text.length * FONT_SIZE * 0.55
      if (widths.size > 20000) widths.clear()
      widths.set(key, w)
    }
    return w
  }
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

export interface NodeLayout { box: Box; lines: string[] }

let cache = new WeakMap<NodeData, NodeLayout>()

/** Call when web fonts finish loading: every text width may have changed. */
export function resetTextLayout() {
  cache = new WeakMap()
  widths.clear()
}

/** Size is derived from content, never stored, so all users always agree on it. */
export function layoutNode(node: NodeData): NodeLayout {
  const known = cache.get(node)
  if (known) return known
  let w: number, h: number, r = 0
  let lines: string[] = []
  if (node.type === 'image') {
    w = (node.w ?? 160) + IMAGE_PADDING * 2
    h = (node.h ?? 100) + IMAGE_PADDING * 2
  } else {
    const thought = node.type === 'thought'
    const width = measure(thought)
    lines = wrap(node.text, MAX_TEXT_WIDTH, width)
    const textWidth = Math.max(0, ...lines.map(width))
    w = Math.max(thought ? 130 : 120, Math.ceil(textWidth) + (thought ? 56 : 40))
    h = lines.length * LINE_HEIGHT + (thought ? 34 : 32)
    if (thought) r = Math.min(100, h / 2)
  }
  const layout = { box: { x: node.x - w / 2, y: node.y - h / 2, w, h, r }, lines }
  cache.set(node, layout)
  return layout
}
