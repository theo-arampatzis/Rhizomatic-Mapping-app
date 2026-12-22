/** Shared vocabulary. Terms follow the glossary in the product specification. */
import type { ColorName, LinkColor } from './palette'

export type NodeType = 'rectangle' | 'thought' | 'image'
export type Side = 'left' | 'right' | 'top' | 'bottom'

export interface Point { x: number; y: number }

/** An axis-aligned box. `r` is the corner radius (0 for rectangles and images). */
export interface Box { x: number; y: number; w: number; h: number; r: number }

/** A fixed attachment point: a side, and how far along it (0 to 1). */
export interface Pin { side: Side; t: number }

export interface NodeData {
  id: string
  type: NodeType
  /** Centre of the node, so it grows evenly while its text changes. */
  x: number
  y: number
  /** Stacking order. */
  z: number
  text: string
  /** Images only: key in the asset store, and display size. */
  assetId?: string
  w?: number
  h?: number
  /** Category ids, in the order they were added. */
  categories: string[]
  /** A chosen background: a category id, or 'white'. Absent = automatic. */
  fill?: string
}

export interface Category { id: string; name: string; color: ColorName; z: number }

export type LineStyle = 'solid' | 'dashed' | 'dotted'
/** Which ends have arrowheads, relative to the direction the link was drawn. */
export type Arrows = 'none' | 'forward' | 'backward' | 'both'

export interface LinkType {
  id: string
  meaning: string
  color: LinkColor
  width: number
  style: LineStyle
  arrows: Arrows
  z: number
}

/** What a link end or sticker is attached to. `t` is the position along a link (0 to 1). */
export type Endpoint = { kind: 'node'; id: string } | { kind: 'link'; id: string; t: number }

export interface LinkData {
  id: string
  from: Endpoint
  /** Only this end may be attached to another link (a "link-to-link"). */
  to: Endpoint
  /** Absent = anchor automatically at the closest point on the border. */
  fromPin?: Pin
  toPin?: Pin
  /** Absent = untyped: plain gray, without arrowheads. */
  typeId?: string
  /** Swaps the type's arrowheads. */
  reversed?: boolean
  label?: string
  z: number
}

/** A question mark or star. Not a node: it is never linked or counted as one. */
export interface Sticker {
  id: string
  kind: 'question' | 'star'
  on: Endpoint
  /** Where it sits on a node's border. */
  pin?: Pin
  z: number
  /** Question marks only. */
  text?: string
  checked?: boolean
  /** The note stays open when people click elsewhere. */
  keepOpen?: boolean
}
