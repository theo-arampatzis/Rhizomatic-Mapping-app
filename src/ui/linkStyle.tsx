import { shapeLink, type Curve } from '../geometry/links'
import { LINK_COLORS } from '../model/palette'
import type { LinkData, LinkType } from '../model/types'

export type LinkLook = Pick<LinkType, 'color' | 'width' | 'style' | 'arrows'>
export const UNTYPED: LinkLook = { color: 'gray', width: 1.5, style: 'solid', arrows: 'none' }

export function strokeProps({ color, width, style }: LinkLook) {
  return {
    stroke: LINK_COLORS[color], strokeWidth: width,
    strokeDasharray: style === 'dashed' ? `${width * 2 + 3} ${width * 1.5 + 3}` : style === 'dotted' ? `0.1 ${width * 2 + 2}` : undefined,
    strokeLinecap: style === 'dashed' ? ('butt' as const) : ('round' as const),
  }
}

export function arrowEnds(look: LinkLook, link?: Pick<LinkData, 'reversed'>) {
  const forward = look.arrows === 'forward' || look.arrows === 'both'
  const backward = look.arrows === 'backward' || look.arrows === 'both'
  return link?.reversed ? { start: forward, end: backward } : { start: backward, end: forward }
}

const SAMPLE: Curve = { a: { x: 2, y: 8 }, c1: { x: 14, y: 8 }, c2: { x: 28, y: 8 }, b: { x: 40, y: 8 } }

export function LinkSample({ look }: { look: LinkLook }) {
  const shape = shapeLink(SAMPLE, arrowEnds(look), look.width, null)
  const color = LINK_COLORS[look.color]
  return (
    <svg className="sample" viewBox="0 0 42 16" aria-hidden>
      <path d={shape.lines} fill="none" {...strokeProps(look)} />
      {shape.heads && <path d={shape.heads} fill={color} stroke={color} strokeWidth={1.6} strokeLinejoin="round" />}
    </svg>
  )
}
