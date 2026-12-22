import { memo } from 'react'
import { tabPaths, tabPoint, TAB_WIDTH, type Mark, type Marks } from '../geometry/marks'
import { CHIP_FONT_SIZE, CHIP_HEIGHT, FONT_SIZE, IMAGE_PADDING, LINE_HEIGHT, layoutNode, nodeFill } from '../geometry/text'
import type { Category, NodeData } from '../model/types'
import { MarkIcon } from './marks'
import { useAsset } from './useAsset'

function NodeImage({ assetId, x, w, h }: { assetId: string; x: number; w: number; h: number }) {
  const url = useAsset(assetId)
  if (url) return <image href={url} x={x} y={IMAGE_PADDING} width={w} height={h} />
  return (
    <>
      <rect x={x} y={IMAGE_PADDING} width={w} height={h} className="image-empty" />
      {url === false && <text x={x + w / 2} y={IMAGE_PADDING + h / 2} className="image-missing">Image missing</text>}
    </>
  )
}

export function MarkView({ mark, x, y, selected }: { mark: Mark; x: number; y: number; selected: boolean }) {
  return (
    <g data-mark={mark.id} className="mark-on-map" transform={`translate(${x} ${y})`}>
      <circle r={13} className="mark-hit" />
      {selected && (mark.kind === 'ideation' ? <circle r={14} className="mark-ring" /> : <rect x={-13.5} y={-13.5} width={27} height={27} rx={7} className="mark-ring" />)}
      <MarkIcon kind={mark.kind} symbol={mark.symbol} color={mark.color} />
    </g>
  )
}

interface Props {
  marks?: Marks
  /** The selected marker, if it is on this node. */
  selectedMark?: string
  node: NodeData
  categories: ReadonlyMap<string, Category>
  dx: number; dy: number
  selected: boolean; target: boolean; editing: boolean; dim: boolean
  epoch: number
}

export const NodeView = memo(function NodeView({ marks, selectedMark, node, categories, dx, dy, selected, target, editing, dim }: Props) {
  const { box, lines, textTop, chips } = layoutNode(node, categories)
  const { w, h, r } = box
  const imageWidth = node.w ?? 160
  const fill = nodeFill(node, categories) ?? '#fff'
  const sides = marks ? (['top', 'bottom'] as const).filter((s) => marks[s].length) : []
  return (
    <g className={`node ${node.type}${dim ? ' dim' : ''}`} transform={`translate(${box.x + dx} ${box.y + dy})`} data-node={node.id}>
      {node.type === 'thought' && (
        <>
          <rect x={-3} y={-1} width={w + 6} height={h + 8} rx={r + 4} className="soft-1" />
          <rect x={-1} y={1} width={w + 2} height={h + 3} rx={r + 2} className="soft-2" />
        </>
      )}
      {sides.map((side) => tabPaths(box, marks![side].length, side).map((t) => (
        <path key={side + t.x} d={t.path} className="tab" fill={fill} />
      )))}
      <rect width={w} height={h} rx={r} className="frame" fill={fill} />
      {/* Open the frame where a tab joins it, so both read as one shape. */}
      {!r && sides.map((side) => tabPaths(box, marks![side].length, side).map((t) => (
        <rect key={side + t.x} x={t.x + 0.5} y={side === 'top' ? -1 : h - 1} width={TAB_WIDTH - 1} height={2} fill={fill} />
      )))}
      {node.type === 'image' && <NodeImage assetId={node.assetId ?? ''} x={(w - imageWidth) / 2} w={imageWidth} h={node.h ?? 100} />}
      {!editing && lines.map((line, i) => (
        <text key={i} x={w / 2} y={textTop + (i + 0.5) * LINE_HEIGHT + FONT_SIZE * 0.35}>{line}</text>
      ))}
      {chips.map((c) => (
        <g key={c.id} transform={`translate(${c.x} ${c.y})`} className="chip">
          <rect width={c.w} height={CHIP_HEIGHT} fill={c.color} />
          <text x={c.w / 2} y={CHIP_HEIGHT / 2 + CHIP_FONT_SIZE * 0.35}>{c.name}</text>
        </g>
      ))}
      {sides.map((side) => marks![side].map((m, i) => {
        const p = tabPoint(box, i, side)
        return <MarkView key={m.id} mark={m} x={p.x} y={p.y} selected={m.id === selectedMark} />
      }))}
      {(selected || target) && (
        <rect x={-4} y={-4} width={w + 8} height={h + 8} rx={r ? r + 4 : 2} className={target ? 'outline target' : 'outline'} />
      )}
    </g>
  )
})
