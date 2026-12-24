import { memo, useEffect, useMemo, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { curveBetween, curvePath, curvePoint, routeToPoint, shapeLink, type Curve } from '../geometry/links'
import { linkMarkPoints, marksOf } from '../geometry/marks'
import { boxOf, routeAll, routeDragged, sorted, stickerPoint } from '../geometry/routing'
import { textWidth } from '../geometry/text'
import { currentHighlight } from '../model/filters'
import type { Snapshot } from '../model/mapDoc'
import { LINK_COLORS } from '../model/palette'
import type { LinkData, LinkType, Sticker } from '../model/types'
import { arrowEnds, strokeProps, UNTYPED } from './linkStyle'
import { MarkView, NodeView } from './NodeView'
import { StickerIcon } from './stickers'
import { useUi, type LinkDraft } from './store'

const LABEL_SIZE = 14

interface LinkProps { link: LinkData; type?: LinkType; curve: Curve; selected: boolean; target: boolean; dim: boolean; epoch: number }

const LinkView = memo(function LinkView({ link, type, curve, selected, target, dim }: LinkProps) {
  const look = type ?? UNTYPED
  const label = link.label?.trim()
  const labelWidth = label ? textWidth(label, LABEL_SIZE, true) : 0
  const { path, lines, heads, middle } = shapeLink(curve, arrowEnds(look, link), look.width, label ? { w: labelWidth + 14, h: 22 } : null)
  const color = LINK_COLORS[look.color]
  return (
    <g data-link={link.id} className={dim ? 'link dim' : 'link'}>
      <path d={path} className="link-hit" />
      {(selected || target) && <path d={path} className="link-halo" />}
      <path d={lines} className="link-line" {...strokeProps(look)} />
      {heads && <path d={heads} className="link-heads" fill={color} stroke={color} />}
      {label && (
        <g transform={`translate(${middle.x} ${middle.y})`}>
          <rect x={-labelWidth / 2 - 7} y={-11} width={labelWidth + 14} height={22} className="link-label-hit" />
          <text y={LABEL_SIZE * 0.35} className="link-label">{label}</text>
        </g>
      )}
    </g>
  )
})

const StickerView = memo(function StickerView({ sticker, x, y, selected, dim }: { sticker: Sticker; x: number; y: number; selected: boolean; dim: boolean }) {
  return (
    <g data-sticker={sticker.id} className={`sticker${sticker.checked ? ' checked' : ''}${dim ? ' dim' : ''}`} transform={`translate(${x} ${y})`}>
      {selected && <circle r={16} className="sticker-ring" />}
      <g className="mark"><StickerIcon kind={sticker.kind} /></g>
      {sticker.checked && <path d="M3 6 6.5 9.5 12.5 2.5" className="tick" />}
    </g>
  )
})

export function draftCurve(snap: Snapshot, draft: LinkDraft): Curve | null {
  if (draft.fixed.kind === 'link') {
    const c = routeAll(snap).get(draft.fixed.id)
    return c ? curveBetween(curvePoint(c, draft.fixed.t), { x: 0, y: 0 }, draft.to, null) : null
  }
  const node = snap.nodes.get(draft.fixed.id)
  return node ? routeToPoint(boxOf(snap, node), draft.to, draft.fixedPin) : null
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

  const { drawing, chosenLink, selection, drag, draft, marquee, editingId, epoch, dropTarget, movingSticker, filters, hidden, movingMark } = useUi(useShallow((s) => ({
    drawing: s.drawing, chosenLink: s.popup?.kind === 'link' ? s.popup.id : null, selection: s.selection, drag: s.drag, draft: s.linkDraft, marquee: s.marquee, dropTarget: s.dropTarget,
    editingId: s.editing?.id, epoch: s.fontEpoch, movingSticker: s.movingSticker, filters: s.filters, hidden: s.hidden, movingMark: s.movingMark,
  })))

  const nodes = useMemo(() => sorted(snap.nodes), [snap.nodes])
  const links = useMemo(() => sorted(snap.links), [snap.links])
  const stickers = useMemo(() => sorted(snap.stickers), [snap.stickers])
  const curves = drag ? routeDragged(snap, drag) : routeAll(snap)
  const marks = marksOf(snap, hidden)
  const selectedMark = [...selection].find((id) => snap.placements.has(id))
  const markedOn = selectedMark && snap.placements.get(selectedMark)!.on.id
  const lit = currentHighlight(snap, filters)
  const draftPath = draft && draftCurve(snap, draft)

  return (
    <g ref={root} className={movingMark ? 'moving-mark' : undefined}>
      {movingMark && <style>{`[data-mark="${CSS.escape(movingMark)}"] { opacity: .25 }`}</style>}
      {links.map((l) => {
        const curve = curves.get(l.id)
        return curve && l.id !== draft?.relink?.linkId && (
          <LinkView key={l.id} link={l} type={l.typeId ? snap.linkTypes.get(l.typeId) : undefined} curve={curve} epoch={epoch}
            selected={selection.has(l.id) && l.id !== chosenLink} target={dropTarget === l.id} dim={!!lit && !lit.links.has(l.id)} />
        )
      })}
      {nodes.map((n) => {
        const moving = drag?.ids.has(n.id)
        return (
          <NodeView key={n.id} node={n} marks={marks.get(n.id)} selectedMark={markedOn === n.id ? selectedMark : undefined} categories={snap.categories} dx={moving ? drag!.dx : 0} dy={moving ? drag!.dy : 0} epoch={epoch}
            selected={selection.has(n.id)} target={dropTarget === n.id} editing={n.id === editingId} dim={!!lit && !lit.nodes.has(n.id)} />
        )
      })}
      {stickers.map((s) => {
        const p = movingSticker?.id === s.id ? movingSticker.to : stickerPoint(snap, curves, s, drag)
        return p && <StickerView key={s.id} sticker={s} x={p.x} y={p.y} selected={selection.has(s.id)}
          dim={!!lit && !lit[s.on.kind === 'node' ? 'nodes' : 'links'].has(s.on.id)} />
      })}
      {links.map((l) => {
        const own = marks.get(l.id)?.top, curve = own && curves.get(l.id)
        return own && curve && (
          <g key={l.id} className={lit && !lit.links.has(l.id) ? 'link dim' : 'link'}>
            {linkMarkPoints(curve, own).map((p, i) => (
              <g key={own[i].id}><circle cx={p.x} cy={p.y} r={14} className="link-mark-base" /><MarkView mark={own[i]} x={p.x} y={p.y} selected={own[i].id === selectedMark} /></g>
            ))}
          </g>
        )
      })}
      {draftPath && <path className="link-draft" d={curvePath(draftPath)} />}
      {drawing && <rect className="drawing" x={drawing.box.x} y={drawing.box.y} width={drawing.box.w} height={drawing.box.h}
        rx={drawing.type === 'thought' ? Math.min(100, drawing.box.h / 2, drawing.box.w / 2) : 0} />}
      {marquee && <rect className="marquee" x={marquee.x} y={marquee.y} width={marquee.w} height={marquee.h} />}
    </g>
  )
}
