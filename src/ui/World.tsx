import { memo, useEffect, useMemo, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { curvePath, routeLink, routeToPoint, type Curve } from '../geometry/links'
import { layoutNode } from '../geometry/text'
import type { Snapshot } from '../model/mapDoc'
import type { Box, LinkData, NodeData } from '../model/types'
import { NodeView } from './NodeView'
import { useUi } from './store'

const LinkView = memo(function LinkView({ id, path, selected }: { id: string; path: string; selected: boolean }) {
  return (
    <g data-link={id} className={selected ? 'link selected' : 'link'}>
      <path d={path} className="link-hit" />
      {selected && <path d={path} className="link-halo" />}
      <path d={path} className="link-line" />
    </g>
  )
})

/** Which of several links between the same two nodes each one is, centred on 0. */
function computeLanes(links: LinkData[]) {
  const groups = new Map<string, string[]>()
  for (const l of links) {
    const key = l.from.id < l.to.id ? `${l.from.id} ${l.to.id}` : `${l.to.id} ${l.from.id}`
    const g = groups.get(key)
    if (g) g.push(l.id)
    else groups.set(key, [l.id])
  }
  const lanes = new Map<string, number>()
  for (const g of groups.values()) if (g.length > 1) g.forEach((id, i) => lanes.set(id, i - (g.length - 1) / 2))
  return lanes
}

const byZ = (a: { z: number; id: string }, b: { z: number; id: string }) => a.z - b.z || (a.id < b.id ? -1 : 1)
export const sorted = <T extends { z: number; id: string }>(items: ReadonlyMap<string, T>) => [...items.values()].sort(byZ)

/** Curves of all links in a map, for hit-testing outside React. */
export function currentCurves(snap: Snapshot): Map<string, Curve> {
  const links = sorted(snap.links)
  const lanes = computeLanes(links)
  const out = new Map<string, Curve>()
  for (const l of links) {
    const a = snap.nodes.get(l.from.id), b = snap.nodes.get(l.to.id)
    if (a && b) out.set(l.id, routeLink(layoutNode(a).box, layoutNode(b).box, l.fromPin, l.toPin, lanes.get(l.id)))
  }
  return out
}

export function World({ snap }: { snap: Snapshot }) {
  const root = useRef<SVGGElement>(null)
  // Pan and zoom change one attribute directly, without re-rendering any node.
  useEffect(() => {
    const apply = () => {
      const { tx, ty, zoom } = useUi.getState().view
      root.current?.setAttribute('transform', `translate(${tx} ${ty}) scale(${zoom})`)
    }
    apply()
    return useUi.subscribe((s, prev) => { if (s.view !== prev.view) apply() })
  }, [])

  const { selection, drag, draft, marquee, editingId, epoch } = useUi(useShallow((s) => ({
    selection: s.selection, drag: s.drag, draft: s.linkDraft, marquee: s.marquee,
    editingId: s.editing?.id, epoch: s.fontEpoch,
  })))

  const nodes = useMemo(() => sorted(snap.nodes), [snap.nodes])
  const links = useMemo(() => sorted(snap.links), [snap.links])
  const lanes = useMemo(() => computeLanes(links), [links])
  const paths = useMemo(() => {
    const out = new Map<string, string>()
    for (const [id, c] of currentCurves(snap)) out.set(id, curvePath(c))
    return out
  }, [snap.nodes, snap.links, epoch])

  const boxOf = (n: NodeData): Box => {
    const { box } = layoutNode(n)
    return drag?.ids.has(n.id) ? { ...box, x: box.x + drag.dx, y: box.y + drag.dy } : box
  }

  const pathOf = (l: LinkData) => {
    if (drag && (drag.ids.has(l.from.id) || drag.ids.has(l.to.id))) {
      const a = snap.nodes.get(l.from.id), b = snap.nodes.get(l.to.id)
      return a && b && curvePath(routeLink(boxOf(a), boxOf(b), undefined, undefined, lanes.get(l.id)))
    }
    return paths.get(l.id)
  }

  const fixed = draft && snap.nodes.get(draft.fixedId)
  const over = draft?.overId ? snap.nodes.get(draft.overId) : undefined
  return (
    <g ref={root}>
      {links.map((l) => {
        const path = l.id !== draft?.relink?.linkId && pathOf(l)
        return path && <LinkView key={l.id} id={l.id} path={path} selected={selection.has(l.id)} />
      })}
      {nodes.map((n) => {
        const moving = drag?.ids.has(n.id)
        return (
          <NodeView key={n.id} node={n} dx={moving ? drag!.dx : 0} dy={moving ? drag!.dy : 0} epoch={epoch}
            selected={selection.has(n.id)} target={n === over} editing={n.id === editingId} />
        )
      })}
      {draft && fixed && (
        <path className="link-draft" d={curvePath(routeToPoint(layoutNode(fixed).box, draft.to, draft.fixedPin))} />
      )}
      {marquee && <rect className="marquee" x={marquee.x} y={marquee.y} width={marquee.w} height={marquee.h} />}
    </g>
  )
}
