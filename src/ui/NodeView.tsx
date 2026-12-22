import { memo, useEffect, useState } from 'react'
import { FONT_SIZE, IMAGE_PADDING, LINE_HEIGHT, layoutNode } from '../geometry/text'
import { assetUrl, cachedAssetUrl } from '../model/storage'
import type { NodeData } from '../model/types'

function NodeImage({ assetId, w, h }: { assetId: string; w: number; h: number }) {
  const [url, setUrl] = useState(() => cachedAssetUrl(assetId))
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    let live = true
    void assetUrl(assetId).then((u) => { if (live) { setUrl(u); setMissing(!u) } })
    return () => { live = false }
  }, [assetId])
  if (url) return <image href={url} x={IMAGE_PADDING} y={IMAGE_PADDING} width={w} height={h} />
  return (
    <>
      <rect x={IMAGE_PADDING} y={IMAGE_PADDING} width={w} height={h} className="image-empty" />
      {missing && <text x={IMAGE_PADDING + w / 2} y={IMAGE_PADDING + h / 2} className="image-missing">Image missing</text>}
    </>
  )
}

interface Props { node: NodeData; dx: number; dy: number; selected: boolean; target: boolean; editing: boolean; epoch: number }

export const NodeView = memo(function NodeView({ node, dx, dy, selected, target, editing }: Props) {
  const { box, lines } = layoutNode(node)
  const { w, h, r } = box
  return (
    <g className={`node ${node.type}`} transform={`translate(${box.x + dx} ${box.y + dy})`} data-node={node.id}>
      {node.type === 'thought' && (
        <>
          <rect x={-3} y={-1} width={w + 6} height={h + 8} rx={r + 4} className="soft-1" />
          <rect x={-1} y={1} width={w + 2} height={h + 3} rx={r + 2} className="soft-2" />
        </>
      )}
      <rect width={w} height={h} rx={r} className="frame" />
      {node.type === 'image' && <NodeImage assetId={node.assetId ?? ''} w={w - IMAGE_PADDING * 2} h={h - IMAGE_PADDING * 2} />}
      {!editing && lines.map((line, i) => (
        <text key={i} x={w / 2} y={h / 2 + (i - (lines.length - 1) / 2) * LINE_HEIGHT + FONT_SIZE * 0.35}>{line}</text>
      ))}
      {(selected || target) && (
        <rect x={-4} y={-4} width={w + 8} height={h + 8} rx={r ? r + 4 : 2} className={target ? 'outline target' : 'outline'} />
      )}
    </g>
  )
})
