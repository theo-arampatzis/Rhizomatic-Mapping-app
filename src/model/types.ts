/** Shared vocabulary. Terms follow the glossary in the product specification. */
import type { ColorName, LinkColor, PanelColor } from './palette'

export type NodeType = 'rectangle' | 'thought' | 'image'
export type Side = 'left' | 'right' | 'top' | 'bottom'

export interface Point { x: number; y: number }

/**
 * An axis-aligned box. `r` is the corner radius (0 for rectangles and images).
 * `tabsTop` and `tabsBottom` are the widths, from the left, taken up by marker tabs.
 */
export interface Box { x: number; y: number; w: number; h: number; r: number; tabsTop?: number; tabsBottom?: number }

/** A fixed attachment point: a side, and how far along it (0 to 1). */
export interface Pin { side: Side; t: number }

/** The visible part of a picture, as fractions of its full width and height. */
export interface Crop { x: number; y: number; w: number; h: number }

export interface NodeData {
  id: string
  type: NodeType
  /** Centre of the node, so it grows evenly while its text changes. */
  x: number
  y: number
  /** Stacking order. */
  z: number
  text: string
  /**
   * Images: the size the picture is shown at, after cropping.
   * Rectangles and thoughts: a size chosen by hand, which still grows to fit the text. Absent = automatic.
   */
  w?: number
  h?: number
  /** Absent = the standard size. */
  fontSize?: number
  /** Formatting of the whole text. `italic` absent = as usual for the type: thoughts are italic. */
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strike?: boolean
  /** Images only: key in the asset store, and the visible part. */
  assetId?: string
  crop?: Crop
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
  /** A thickness for this link only. Absent = its type's. */
  width?: number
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
}

export type PanelKind = 'analysis' | 'ideation'

/** `order` is set once a panel has been moved; until then panels follow `z`. */
export interface Panel { id: string; kind: PanelKind; name: string; color: PanelColor; order?: number; z: number }

/** One existing work in an Analysis panel. Its marker is a single letter or symbol. */
export interface Example { id: string; panelId: string; symbol: string; name: string; z: number }

/** A file or web link belonging to an example. */
export interface ExampleFile {
  id: string
  exampleId: string
  name: string
  /** Uploaded files: key in the asset store, and MIME type. */
  assetId?: string
  mime?: string
  /** Web links. */
  url?: string
  z: number
}

/** A numbered marker in an Ideation panel. */
export interface Marker { id: string; panelId: string; number: number; order: number; z: number }

export interface Proposition { id: string; markerId: string; text: string; z: number }

/** An example or marker put on a node, or a marker put on a link. */
export interface Placement {
  id: string
  /** The example or marker. */
  ownerId: string
  on: Endpoint
  /** Position in the Ideation panel's list. */
  order: number
  z: number
}
