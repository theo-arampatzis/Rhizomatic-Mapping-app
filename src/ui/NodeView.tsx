import { memo, useEffect, useState } from 'react'
import { CHIP_FONT_SIZE, CHIP_HEIGHT, FONT_SIZE, IMAGE_PADDING, LINE_HEIGHT, layoutNode, nodeFill } from '../geometry/text'
import { assetUrl, cachedAssetUrl } from '../model/storage'
import type { Category, NodeData } from '../model/types'

function NodeImage({ assetId, x, w, h }: { assetId: string; x: number; w: number; h: number }) {
  const [url, setUrl] = useState(() => cachedAssetUrl(assetId))
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    let live = true
    void assetUrl(assetId).then((u) => { if (live) { setUrl(u); setMissing(!u) } })
    return () => { live = false }
  }, [assetId])
  if (url) return <image href={url} x={x} y={IMAGE_PADDING} width={w} height={h} />
  return (
    <>
      <rect x={x} y={IMAGE_PADDING} width={w} height={h} className="image-empty" />
      {missing && <text x={x + w / 2} y={IMAGE_PADDING + h / 2} className="image-missing">Image missing</text>}
    </>
  )
}

interface Props {
  node: NodeData
  categories: ReadonlyMap<string, Category>
  dx: number; dy: number
  selected: boolean; target: boolean; editing: boolean; dim: boolean
  epoch: number
}

export const NodeView = memo(function NodeView({ node, categories, dx, dy, selected, target, editing, dim }: Props) {
  const { box, lines, textTop, chips } = layoutNode(node, categories)
  const { w, h, r } = box
  const imageWidth = node.w ?? 160
  return (
    <g className={`node ${node.type}${dim ? ' dim' : ''}`} transform={`translate(${box.x + dx} ${box.y + dy})`} data-node={node.id}>
      {node.type === 'thought' && (
        <>
          <rect x={-3} y={-1} width={w + 6} height={h + 8} rx={r + 4} className="soft-1" />
          <rect x={-1} y={1} width={w + 2} height={h + 3} rx={r + 2} className="soft-2" />
        </>
      )}
      <rect width={w} height={h} rx={r} className="frame" fill={nodeFill(node, categories) ?? '#fff'} />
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
      {(selected || target) && (
        <rect x={-4} y={-4} width={w + 8} height={h + 8} rx={r ? r + 4 : 2} className={target ? 'outline target' : 'outline'} />
      )}
    </g>
  )
})
