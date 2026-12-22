import { useEffect, useLayoutEffect, useRef } from 'react'
import { attachAt, boxOf, markPoint, nodeAt, routeAll } from '../geometry/routing'
import { nodeFill } from '../geometry/text'
import { curvePoint } from '../geometry/links'
import { exampleName, fileKind, filesOf, itemName } from '../model/examples'
import type { MapDoc, Snapshot } from '../model/mapDoc'
import { DARK, LIGHT } from '../model/palette'
import type { Endpoint, Example, Marker, Panel, PanelKind, Placement, Point, Proposition } from '../model/types'
import { dragOut } from './dragOut'
import { EyeIcon, MarkSvg, PanelIcon } from './marks'
import { ExampleForm, freeColors, MarkerForm, PanelForm } from './panelForms'
import { jumpTo, setUi, toggleHidden, toggleOwner, togglePanel, ui, useUi, visiblePanels } from './store'
import { useAsset } from './useAsset'
import { useSort } from './useSort'

const topOf = (e: React.MouseEvent) => e.currentTarget.getBoundingClientRect().top

/** What a marker of this kind would attach to at `p`. Analysis markers go on nodes only. */
export function markTarget(map: MapDoc, kind: PanelKind, p: Point): Endpoint | null {
  const snap = map.getSnapshot(), { zoom } = ui().view
  if (kind === 'ideation') return attachAt(snap, p, zoom)?.on ?? null
  const node = nodeAt(snap, p, 8 / zoom)
  return node ? { kind: 'node', id: node.id } : null
}

/** Drag a marker out of its panel. Dropping on a selected node marks the whole selection. */
const dragMark = (map: MapDoc, panel: Panel, ownerId: string, symbol: string) => (e: React.PointerEvent) => dragOut(
  e, { kind: 'mark', mark: { kind: panel.kind, symbol, color: DARK[panel.color] } },
  (p) => markTarget(map, panel.kind, p)?.id ?? null,
  (p) => {
    const on = markTarget(map, panel.kind, p)
    if (!on) return
    const { selection } = ui(), { nodes } = map.getSnapshot()
    map.place(ownerId, on.kind === 'node' && selection.has(on.id)
      ? [...selection].filter((id) => nodes.has(id)).map((id) => ({ kind: 'node' as const, id })) : [on])
  },
)

function Eye({ id, name }: { id: string; name: string }) {
  const off = useUi((s) => s.hidden.has(id))
  return (
    <button className="eye" aria-pressed={off} aria-label={`${off ? 'Show' : 'Hide'} the markers of ${name}`}
      title={off ? 'Show on the map (only you see this)' : 'Hide on the map (only for you)'} onClick={() => toggleHidden(id)}><EyeIcon off={off} /></button>
  )
}

export function Thumbnail({ assetId, alt }: { assetId?: string; alt: string }) {
  const url = useAsset(assetId)
  return url ? <img src={url} alt={alt} draggable={false} /> : <span className="no-image" title={url === false ? 'This image isn’t in this browser' : undefined} />
}

function ExampleRow({ map, snap, panel, example }: { map: MapDoc; snap: Snapshot; panel: Panel; example: Example }) {
  const active = useUi((s) => s.filters.example === example.id)
  const hidden = useUi((s) => s.hidden.has(example.id))
  const files = filesOf(snap, example.id)
  const image = files.find((f) => fileKind(f) === 'image')
  const name = exampleName(snap, example)
  const view = () => setUi({ viewer: { exampleId: example.id, fileId: (image ?? files[0]).id }, popup: null })
  return (
    <div className={`example${active ? ' on' : ''}${hidden ? ' off' : ''}`}>
      {image && <button className="thumb" aria-label={`Open ${name}`} onClick={view}><Thumbnail assetId={image.assetId} alt="" /></button>}
      <span className="mark-handle" title="Drag onto items on the map" onPointerDown={dragMark(map, panel, example.id, example.symbol)}>
        <MarkSvg kind="analysis" symbol={example.symbol} color={DARK[panel.color]} />
      </span>
      <span className="what">
        <button className="name" aria-pressed={active} title="Highlight its items" onClick={() => toggleOwner('example', example.id)}>{name}</button>
        {files.length > (image ? 1 : 0) && <button className="more" onClick={view}>{files.length === 1 ? 'Open file' : `${files.length} files`}</button>}
      </span>
      <button className="edit" aria-label={`Edit ${name}`} onClick={(e) => setUi({ popup: { kind: 'example', id: example.id, top: topOf(e) } })}>Edit</button>
      <Eye id={example.id} name={name} />
    </div>
  )
}

function Item({ map, snap, placement, onSort, className }: { map: MapDoc; snap: Snapshot; placement: Placement; onSort: (e: React.PointerEvent) => void; className: string }) {
  const { on } = placement
  const name = itemName(snap, on)
  const node = on.kind === 'node' ? snap.nodes.get(on.id) : undefined
  if (name === null) return null
  const fill = node ? nodeFill(node, snap.categories) : null
  const stripes = node?.categories.map((c) => snap.categories.get(c)).filter((c) => c && LIGHT[c.color] !== fill) ?? []
  const jump = () => {
    const curve = on.kind === 'link' ? routeAll(snap).get(on.id) : undefined
    const p = node ?? (curve && on.kind === 'link' ? curvePoint(curve, on.t) : null)
    if (p) jumpTo(p)
    setUi({ selection: new Set([on.id]) })
  }
  return (
    <span className={`item${on.kind === 'link' ? ' is-link' : ''}${node?.type === 'thought' ? ' is-thought' : ''}${className}`} data-sort={placement.id} onPointerDown={onSort} style={{ background: fill ?? '#fff' }}>
      <button className="item-name" title={`${name}\nClick to go there, drag to reorder`} onClick={jump}>
        {node?.type === 'image' ? <Thumbnail assetId={node.assetId} alt={name} /> : name}
      </button>
      {stripes.length > 0 && <span className="stripes">{stripes.map((c) => <i key={c!.id} style={{ background: LIGHT[c!.color] }} />)}</span>}
      <button className="take-off" aria-label={`Take ${name} out of this group`} title="Take out of this group" onPointerDown={(e) => e.stopPropagation()} onClick={() => map.remove([placement.id])}>×</button>
    </span>
  )
}

function PropositionField({ map, proposition, alone }: { map: MapDoc; proposition: Proposition; alone: boolean }) {
  const area = useRef<HTMLTextAreaElement>(null)
  const merge = useRef(false)
  useLayoutEffect(() => {
    const el = area.current!
    const fit = () => { el.style.height = '0'; el.style.height = `${el.scrollHeight}px` }
    fit()
    const width = new ResizeObserver(fit)
    width.observe(el.parentElement!)
    return () => width.disconnect()
  }, [proposition.text])
  return (
    <div className={proposition.text ? 'proposition' : 'proposition blank'}>
      <textarea ref={area} rows={1} aria-label="Proposition" data-proposition={proposition.id} placeholder="Write a proposition…" maxLength={2000} value={proposition.text}
        onChange={(e) => { map.setProposition(proposition.id, e.target.value, merge.current); merge.current = true }}
        onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.blur() }}
        onBlur={() => {
          merge.current = false
          // An alternative left empty was not wanted after all.
          if (!alone && !proposition.text.trim()) map.remove([proposition.id])
        }} />
      {proposition.text && <button aria-label="Delete this proposition" title="Delete" onClick={() => map.remove([proposition.id])}>×</button>}
    </div>
  )
}

function Group({ map, snap, panel, marker, className, onSort }: {
  map: MapDoc; snap: Snapshot; panel: Panel; marker: Marker; className: string; onSort: (e: React.PointerEvent) => void
}) {
  const active = useUi((s) => s.filters.marker === marker.id)
  const hidden = useUi((s) => s.hidden.has(marker.id))
  const items = useSort('flow', (id, before) => map.reorderPlacement(id, before))
  const placements = map.placementsOf(marker.id)
  const propositions = [...snap.propositions.values()].filter((p) => p.markerId === marker.id).sort((a, b) => a.z - b.z)
  const add = () => {
    const id = map.addProposition(marker.id)
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-proposition="${id}"]`)?.focus())
  }
  return (
    <div className={`group${active ? ' on' : ''}${hidden ? ' off' : ''}${className}`} data-sort={marker.id}>
      <div className="group-head">
        <span className="grip" title="Drag to reorder" onPointerDown={onSort}><svg viewBox="0 0 8 14" aria-hidden>{[2, 7, 12].flatMap((y) => [1.5, 6.5].map((x) => <circle key={`${x} ${y}`} cx={x} cy={y} r="1.2" />))}</svg></span>
        <button className="mark-handle" aria-pressed={active} aria-label={`Highlight the items of ${marker.number}`} title="Click to highlight its items, or drag it onto an item or link"
          onPointerDown={dragMark(map, panel, marker.id, String(marker.number))} onClick={() => toggleOwner('marker', marker.id)}>
          <MarkSvg kind="ideation" symbol={String(marker.number)} color={DARK[panel.color]} />
        </button>
        <div className={`items${items.atEnd ? ' insert-end' : ''}`} ref={items.container}>
          {placements.map((p) => <Item key={p.id} map={map} snap={snap} placement={p} onSort={items.start(p.id)} className={items.classOf(p.id)} />)}
          {!placements.length && <span className="hint">Drag {marker.number} onto items on the map</span>}
        </div>
        <button className="edit" aria-label={`Edit marker ${marker.number}`} onClick={(e) => setUi({ popup: { kind: 'marker', id: marker.id, top: topOf(e) } })}>Edit</button>
        <Eye id={marker.id} name={`marker ${marker.number}`} />
      </div>
      {propositions.map((p) => <PropositionField key={p.id} map={map} proposition={p} alone={propositions.length === 1} />)}
      <div className="group-actions">
        <button onClick={add}>+ Proposition</button>
        <button disabled title="Planned for a later phase">Suggest wording <small>later</small></button>
      </div>
    </div>
  )
}

function PanelCard({ map, snap, panel, open }: { map: MapDoc; snap: Snapshot; panel: Panel; open: boolean }) {
  const groups = useSort('column', (id, before) => map.moveMarker(id, before))
  const body = useRef<HTMLDivElement>(null)
  const settings = (e: React.MouseEvent) => setUi({ popup: { kind: 'panel', panelKind: panel.kind, id: panel.id, top: topOf(e) } })
  const examples = panel.kind === 'analysis' ? map.examplesIn(panel.id) : []
  const markers = panel.kind === 'ideation' ? map.markersIn(panel.id) : []
  return (
    <section className={open ? 'card open' : 'card'} aria-label={`${panel.kind === 'analysis' ? 'Analysis' : 'Ideation'}: ${panel.name}`}>
      <header style={{ background: DARK[panel.color] }}>
        <button className="card-title" aria-expanded={open} onClick={() => togglePanel(map, panel.id)}>
          <PanelIcon kind={panel.kind} /><small>{panel.kind === 'analysis' ? 'ANALYSIS' : 'IDEATION'}</small><b title={panel.name}>{panel.name}</b>
        </button>
        <button aria-label={`Color and name of ${panel.name}`} title="Color and name" onClick={settings}>
          <svg viewBox="0 0 20 20" aria-hidden><path d="M10 3a7 7 0 1 0 0 14c1.2 0 1.7-.8 1.4-1.7-.4-1.2.3-2.2 1.5-2.2H15a2.2 2.2 0 0 0 2-2.3C16.8 6.2 13.8 3 10 3Z" /><circle cx="6.5" cy="9.5" r=".7" /><circle cx="9.2" cy="6.4" r=".7" /><circle cx="13" cy="7.5" r=".7" /></svg>
        </button>
        <button aria-label={open ? `Minimize ${panel.name}` : `Open ${panel.name}`} title={open ? 'Minimize' : 'Open'} onClick={() => togglePanel(map, panel.id)}>
          <svg viewBox="0 0 20 20" aria-hidden><path d={open ? 'm5.5 12 4.5-4.5 4.5 4.5' : 'm5.5 8 4.5 4.500L14.5 8'} /></svg>
        </button>
      </header>
      {open && (
        <div className="card-body" ref={body}>
          {panel.kind === 'analysis' ? (
            <>
              <button className="add" onClick={(e) => { const top = topOf(e); setUi({ popup: { kind: 'example', id: map.addExample(panel.id), top } }) }}>+ Example</button>
              {!examples.length && <p>Add existing works, then drag their letters onto the items that characterize them.</p>}
              {examples.map((e) => <ExampleRow key={e.id} map={map} snap={snap} panel={panel} example={e} />)}
            </>
          ) : (
            <>
              <button className="add" onClick={() => { map.addMarker(panel.id); requestAnimationFrame(() => body.current?.scrollTo({ top: 1e6, behavior: 'smooth' })) }}>+ Marker</button>
              {!markers.length && <p>Add a numbered marker, drag it onto items that aren’t connected, and write what they suggest together.</p>}
              <div ref={groups.container} className={groups.atEnd ? 'groups insert-end' : 'groups'}>
                {markers.map((m) => <Group key={m.id} map={map} snap={snap} panel={panel} marker={m} className={groups.classOf(m.id)} onSort={groups.start(m.id)} />)}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  )
}

export function RightColumn({ map, snap }: { map: MapDoc; snap: Snapshot }) {
  const popup = useUi((s) => s.popup)
  const chosen = useUi((s) => s.openPanels)
  const panels = [...snap.panels.values()].sort((a, b) => a.z - b.z)
  const open = visiblePanels(snap, chosen)
  const create = (panelKind: PanelKind) => {
    const full = !freeColors(snap, panelKind).length
    const name = panelKind === 'analysis' ? 'Analysis' : 'Ideation'
    return (
      <button className="create" disabled={full} title={full ? `A map can have five ${name} panels, one for each color` : undefined}
        onClick={(e) => setUi({ popup: { kind: 'panel', panelKind, top: topOf(e) + 40 } })}>+ {name} panel</button>
    )
  }
  const form = popup?.kind === 'panel' ? <PanelForm map={map} snap={snap} kind={popup.panelKind} id={popup.id} />
    : popup?.kind === 'example' ? <ExampleForm map={map} snap={snap} id={popup.id} />
    : popup?.kind === 'marker' ? <MarkerForm map={map} snap={snap} id={popup.id} /> : null
  return (
    <aside className="right" aria-label="Panels">
      <div className="creates">{create('analysis')}{create('ideation')}</div>
      <div className="cards">
        {panels.map((p) => <PanelCard key={p.id} map={map} snap={snap} panel={p} open={open.includes(p.id)} />)}
      </div>
      {form && popup && 'top' in popup && (
        <SideWindow key={`${popup.kind} ${'id' in popup ? popup.id : ''}`} top={popup.top}>{form}</SideWindow>
      )}
    </aside>
  )
}

/** A form beside the right column, kept on screen as it grows. */
function SideWindow({ top, children }: { top: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current!
    const fit = () => { el.style.top = `${Math.max(66, Math.min(top - 8, innerHeight - el.offsetHeight - 10))}px` }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    return () => observer.disconnect()
  }, [top])
  return <div ref={ref} className="panel beside-right" data-popup style={{ top }}>{children}</div>
}

/** The card shown when an Analysis marker is clicked on the map. */
export function ExampleCard({ map, snap, placementId }: { map: MapDoc; snap: Snapshot; placementId: string }) {
  const placement = snap.placements.get(placementId)
  const example = placement && snap.examples.get(placement.ownerId)
  const panel = example && snap.panels.get(example.panelId)
  if (!example || !panel) return null
  const files = filesOf(snap, example.id), image = files.find((f) => fileKind(f) === 'image')
  const count = map.placementsOf(example.id).length
  const open = files.length ? () => setUi({ viewer: { exampleId: example.id, fileId: (image ?? files[0]).id }, popup: null }) : undefined
  return (
    <>
      {image && <button className="thumb" aria-label="Open the image" onClick={open}><Thumbnail assetId={image.assetId} alt="" /></button>}
      <div>
        <small>Analysis · {panel.name}</small>
        <strong>{exampleName(snap, example)}</strong>
        <span>On {count} {count === 1 ? 'item' : 'items'}</span>
        {!image && open && <button className="more" onClick={open}>Open {files.length === 1 ? 'file' : `${files.length} files`}</button>}
      </div>
    </>
  )
}

/** Where the example card should appear: beside its marker. */
export function cardPoint(snap: Snapshot, placementId: string, hidden: ReadonlySet<string>): Point | null {
  const placement = snap.placements.get(placementId)
  const node = placement && snap.nodes.get(placement.on.id)
  const p = markPoint(snap, routeAll(snap), placementId, hidden)
  return p && node ? { x: p.x, y: Math.max(p.y, boxOf(snap, node).y) } : p
}
