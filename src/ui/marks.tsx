import type { PanelKind } from '../model/types'

/** The marker alone, centred on 0,0: a circle for Ideation, a rounded square for Analysis. */
export function MarkIcon({ kind, symbol, color }: { kind: PanelKind; symbol: string; color: string }) {
  return (
    <g className="mark-icon">
      {kind === 'ideation' ? <circle r={11.5} fill={color} /> : <rect x={-11} y={-11} width={22} height={22} rx={5} fill={color} />}
      <text y={4.7} style={symbol.length > 2 ? { fontSize: 10 } : undefined}>{symbol}</text>
    </g>
  )
}

export const MarkSvg = (props: { kind: PanelKind; symbol: string; color: string }) => (
  <svg className="mark-svg" viewBox="-12 -12 24 24" aria-hidden><MarkIcon {...props} /></svg>
)

export const PanelIcon = ({ kind }: { kind: PanelKind }) => (
  <svg viewBox="0 0 20 20" aria-hidden>
    {kind === 'analysis'
      ? <path d="M13 13l4 4M8.7 14a5.3 5.3 0 1 0 0-10.6 5.3 5.3 0 0 0 0 10.6Z" />
      : <path d="M7.6 14.4c0-1.6-2.4-2.6-2.4-5.6a4.8 4.8 0 0 1 9.6 0c0 3-2.4 4-2.4 5.6ZM8.2 17.2h3.6" />}
  </svg>
)

export const EyeIcon = ({ off }: { off: boolean }) => (
  <svg viewBox="0 0 20 20" aria-hidden>
    <path d="M2 10s3-5.2 8-5.2 8 5.2 8 5.2-3 5.2-8 5.2S2 10 2 10Z" /><circle cx="10" cy="10" r="2.3" />
    {off && <path d="M3.5 3.5l13 13" />}
  </svg>
)
