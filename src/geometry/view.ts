import type { Box, Point } from '../model/types'

/** screen = world * zoom + (tx, ty) */
export interface View { tx: number; ty: number; zoom: number }

export const MIN_ZOOM = 0.08
export const MAX_ZOOM = 4

export const toWorld = (v: View, p: Point): Point => ({ x: (p.x - v.tx) / v.zoom, y: (p.y - v.ty) / v.zoom })

/** Zoom while keeping the world point under `at` (screen coordinates) still. */
export function zoomAt(v: View, at: Point, zoom: number): View {
  const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
  const w = toWorld(v, at)
  return { zoom: z, tx: at.x - w.x * z, ty: at.y - w.y * z }
}

export function boundsOf(boxes: Iterable<Box>): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const b of boxes) {
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y)
    x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h)
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0, r: 0 }
}

export function fitView(bounds: Box, width: number, height: number, padding = 60, maxZoom = 1): View {
  const zoom = Math.min(
    maxZoom,
    Math.max(MIN_ZOOM, Math.min((width - padding * 2) / bounds.w, (height - padding * 2) / bounds.h)),
  )
  return {
    zoom,
    tx: width / 2 - (bounds.x + bounds.w / 2) * zoom,
    ty: height / 2 - (bounds.y + bounds.h / 2) * zoom,
  }
}
