/** Shared vocabulary. Terms follow the glossary in the product specification. */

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
}

/**
 * What a link end is attached to. Phase 1 only creates `node` ends; `link` is
 * reserved for link-to-link (phase 2) so saved maps will not need migrating.
 */
export interface Endpoint { kind: 'node' | 'link'; id: string }

export interface LinkData {
  id: string
  from: Endpoint
  to: Endpoint
  /** Absent = anchor automatically at the closest point on the border. */
  fromPin?: Pin
  toPin?: Pin
  z: number
}
