import { useLayoutEffect, useRef, useState } from 'react'
import { attachAt, boxOf, markPoint, nodeAt, routeAll } from '../geometry/routing'
import { nodeFill } from '../geometry/text'
import { curvePoint } from '../geometry/links'
import { exampleName, filesOf, itemName, webAddress } from '../model/examples'
import { panelsInOrder, type MapDoc, type Snapshot } from '../model/mapDoc'
import { DARK, LIGHT, TINT } from '../model/palette'
import type { Endpoint, Example, ExampleFile, Marker, NodeData, Panel, PanelKind, Placement, Point, Proposition } from '../model/types'
import { dragOut, swallowClick } from './dragOut'
import { DockIcon, FloatIcon, LinkIcon, TrashIcon } from './icons'
import { EyeIcon, MarkSvg, PanelIcon } from './marks'
import { EraseForm, ExampleForm, freeColors, MarkerForm, PanelForm } from './panelForms'
import { dockPanel, jumpTo, setFloating, setUi, toggleHidden, toggleOwner, togglePanel, ui, useUi, visiblePanels, type Beside, type Floating } from './store'
import { useAsset, usePictures } from './useAsset'
import { useSort } from './useSort'

/** Forms open next to the panel they belong to, wherever it is. */
function besideOf(e: React.MouseEvent): Beside {
  const { left, right } = (e.currentTarget.closest('.card') ?? e.currentTarget.closest('.right') ?? e.currentTarget).getBoundingClientRect()
  return { top: e.currentTarget.getBoundingClientRect().top, left, right }
}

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

/** An uploaded image, or a link that leads to one. */
function Picture({ file }: { file: ExampleFile }) {
  const address = file.url && webAddress(file.url)
  return address ? <img src={address} alt="" draggable={false} referrerPolicy="no-referrer" /> : <Thumbnail assetId={file.assetId} alt="" />
}

/** An image node in a list, showing the same part of the picture as on the map. */
function NodePicture({ node, alt }: { node: NodeData; alt: string }) {
  const url = useAsset(node.assetId)
  const { crop, w = 160, h = 100 } = node
  if (!url || !crop) return <Thumbnail assetId={node.assetId} alt={alt} />
  return (
    <svg className="cropped" role="img" aria-label={alt} viewBox={`${(crop.x * w) / crop.w} ${(crop.y * h) / crop.h} ${w} ${h}`} preserveAspectRatio="xMidYMid slice" style={{ aspectRatio: `${w} / ${h}` }}>
      <image href={url} width={w / crop.w} height={h / crop.h} preserveAspectRatio="none" />
    </svg>
  )
}

/** The page an example links to, when that is all it has besides its name. */
const onlyLink = (files: ExampleFile[], pictures: ReadonlySet<string>) =>
  (files.length === 1 && files[0].url && !pictures.has(files[0].id) ? webAddress(files[0].url) : null)
const ViewLink = ({ address }: { address: string }) => (
  <a className="more" href={address} target="_blank" rel="noopener noreferrer" title={address}>View link <LinkIcon /></a>
)

function ExampleRow({ map, snap, panel, example }: { map: MapDoc; snap: Snapshot; panel: Panel; example: Example }) {
  const active = useUi((s) => s.filters.example === example.id)
  const hidden = useUi((s) => s.hidden.has(example.id))
  const files = filesOf(snap, example.id)
  const { pictures } = usePictures(files)
  const image = files.find((f) => pictures.has(f.id))
  const name = exampleName(snap, example)
  const link = onlyLink(files, pictures)
  const view = () => setUi({ viewer: { exampleId: example.id, fileId: (image ?? files[0]).id }, popup: null })
  return (
    <div className={`example${active ? ' on' : ''}${hidden ? ' off' : ''}`}>
      {image && <button className="thumb" aria-label={`Open ${name}`} onClick={view}><Picture file={image} /></button>}
      <span className="mark-handle" title="Drag onto items on the map" onPointerDown={dragMark(map, panel, example.id, example.symbol)}>
        <MarkSvg kind="analysis" symbol={example.symbol} color={DARK[panel.color]} />
      </span>
      <span className="what">
        <button className="name" aria-pressed={active} title="Highlight its items" onClick={() => toggleOwner('example', example.id)}>{name}</button>
        {link ? <ViewLink address={link} /> : files.length > (image ? 1 : 0) && <button className="more" onClick={view}>{files.length > 1 ? `${files.length} files` : 'Open file'}</button>}
      </span>
      <button className="edit" aria-label={`Edit ${name}`} onClick={(e) => setUi({ popup: { kind: 'example', id: example.id, beside: besideOf(e) } })}>Edit</button>
      <Eye id={example.id} name={name} />
    </div>
  )
}

function Item({ map, snap, placement, onSort, className }: { map: MapDoc; snap: Snapshot; placement: Placement; onSort: (ghost: { name: string; color: string }) => (e: React.PointerEvent) => void; className: string }) {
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
    <span className={`item${on.kind === 'link' ? ' is-link' : ''}${node?.type === 'thought' ? ' is-thought' : ''}${className}`} data-sort={placement.id} onPointerDown={onSort({ name, color: fill ?? '#fff' })} style={{ background: fill ?? '#fff' }}>
      <button className="item-name" title={`${name}\nClick to go there, drag to reorder`} onClick={jump}>
        {node?.type === 'image' ? <NodePicture node={node} alt={name} /> : name}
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
      <textarea ref={area} rows={1} aria-label="Idea" data-proposition={proposition.id} placeholder="Write your new idea…" maxLength={2000} value={proposition.text}
        onChange={(e) => { map.setProposition(proposition.id, e.target.value, merge.current); merge.current = true }}
        title="Enter saves. Shift + Enter starts a new line."
        onKeyDown={(e) => {
          if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing)) { e.preventDefault(); e.currentTarget.blur() }
        }}
        onBlur={() => {
          merge.current = false
          // An alternative left empty was not wanted after all.
          if (!alone && !proposition.text.trim()) map.remove([proposition.id])
        }} />
      {proposition.text && <button aria-label="Delete this idea" title="Delete" onClick={() => map.remove([proposition.id])}>×</button>}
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
        {placements.length ? <span className="space" /> : <span className="hint">Drag {marker.number} onto items</span>}
        <button className="edit" aria-label={`Edit marker ${marker.number}`} onClick={(e) => setUi({ popup: { kind: 'marker', id: marker.id, beside: besideOf(e) } })}>Edit</button>
        <Eye id={marker.id} name={`marker ${marker.number}`} />
      </div>
      {placements.length > 0 && (
        <div className={`items${items.atEnd ? ' insert-end' : ''}`} ref={items.container}>
          {placements.map((p) => <Item key={p.id} map={map} snap={snap} placement={p} onSort={(ghost) => items.start(p.id, ghost)} className={items.classOf(p.id)} />)}
        </div>
      )}
      {propositions.map((p) => <PropositionField key={p.id} map={map} proposition={p} alone={propositions.length === 1} />)}
      <div className="group-actions">
        <button onClick={add}>+ Idea</button>
        <button disabled title="Planned for a later phase">Suggest an idea <small>later</small></button>
      </div>
    </div>
  )
}

function PanelCard({ map, snap, panel, open, floating, className = '', onGrab }: {
  map: MapDoc; snap: Snapshot; panel: Panel; open: boolean; floating?: Floating; className?: string
  /** Dragging the header reorders a panel, takes it out of the column, or puts it back. */
  onGrab: (e: React.PointerEvent) => void
}) {
  const groups = useSort('column', (id, before) => map.moveMarker(id, before))
  const body = useRef<HTMLDivElement>(null)
  const examples = panel.kind === 'analysis' ? map.examplesIn(panel.id) : []
  const markers = panel.kind === 'ideation' ? map.markersIn(panel.id) : []
  const [renaming, setRenaming] = useState(false)
  const clicks = useRef<ReturnType<typeof setTimeout>>(undefined)
  const toggle = () => (floating ? setFloating(panel.id, { minimized: open }) : togglePanel(map, panel.id))
  const float = (e: React.MouseEvent) => {
    const r = e.currentTarget.closest('.card')!.getBoundingClientRect()
    setFloating(panel.id, { x: Math.max(8, Math.round(r.left - 340)), y: Math.round(r.top), minimized: !open })
    setUi({ popup: null })
  }
  return (
    <section className={`card${open ? ' open' : ''}${floating ? ' floats' : ''}${className}`} aria-label={`${panel.kind === 'analysis' ? 'Analysis' : 'Ideation'}: ${panel.name}`}
      data-sort={floating ? undefined : panel.id} style={floating && { '--x': `${floating.x}px`, '--y': `${floating.y}px`, zIndex: floating.z } as React.CSSProperties}
      onPointerDownCapture={floating && (() => { if (Object.values(ui().floating).some((f) => f.z > floating.z)) setFloating(panel.id, {}) })}>
      <header style={{ background: DARK[panel.color] }} onPointerDown={(e) => { if (!(e.target as Element).closest('.card-tool')) onGrab(e) }}>
        {renaming ? (
          <div className="card-title" onPointerDown={(e) => e.stopPropagation()}>
            <PanelIcon kind={panel.kind} />
            <input autoFocus aria-label="Panel name" defaultValue={panel.name} maxLength={50} onFocus={(e) => e.target.select()}
              onKeyDown={(e) => {
                if (e.key === 'Escape') e.currentTarget.value = panel.name
                if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
              }}
              onBlur={(e) => {
                const name = e.target.value.trim().replace(/\s+/g, ' ')
                if (name) map.updatePanel(panel.id, { name })
                setRenaming(false)
              }} />
          </div>
        ) : (
          <button className="card-title" aria-expanded={open} title={`${panel.name}\n$Drag to move, double-click to rename`}
            onClick={(e) => {
              // Wait for a possible second click, which means renaming.
              clearTimeout(clicks.current)
              if (e.detail < 2) clicks.current = setTimeout(toggle, e.detail ? 230 : 0)
            }}
            onDoubleClick={() => setRenaming(true)}>
            <PanelIcon kind={panel.kind} /><span><small>{panel.kind === 'analysis' ? 'ANALYSIS' : 'IDEATION'}</small><b>{panel.name}</b></span>
          </button>
        )}
        <button className="card-tool" aria-label={`Color and name of ${panel.name}`} title="Color and name" onClick={(e) => setUi({ popup: { kind: 'panel', panelKind: panel.kind, id: panel.id, beside: besideOf(e) } })}>
          <svg viewBox="0 0 20 20" aria-hidden><path d="M10 3a7 7 0 1 0 0 14c1.2 0 1.7-.8 1.4-1.7-.4-1.2.3-2.2 1.5-2.2H15a2.2 2.2 0 0 0 2-2.3C16.8 6.2 13.8 3 10 3Z" /><circle cx="6.5" cy="9.5" r=".7" /><circle cx="9.2" cy="6.4" r=".7" /><circle cx="13" cy="7.5" r=".7" /></svg>
        </button>
        {floating
          ? <button className="card-tool" aria-label={`Put ${panel.name} back in the column`} title="Put back in the column" onClick={() => dockPanel(map, panel.id)}><DockIcon /></button>
          : <button className="card-tool" aria-label={`Float ${panel.name}`} title="Float over the map" onClick={float}><FloatIcon /></button>}
        <button className="card-tool" aria-label={`Delete ${panel.name}`} title="Delete this panel" onClick={(e) => setUi({ popup: { kind: 'erase', id: panel.id, beside: besideOf(e) } })}><TrashIcon /></button>
        <button className="card-tool" aria-label={open ? `Minimize ${panel.name}` : `Open ${panel.name}`} title={open ? 'Minimize' : 'Open'} onClick={toggle}>
          <svg viewBox="0 0 20 20" aria-hidden><path d={open ? 'm5.5 12 4.5-4.5 4.5 4.5' : 'm5.5 8 4.5 4.5L14.5 8'} /></svg>
        </button>
      </header>
      {open && (
        <div className="card-body" ref={body} style={{ background: TINT[panel.color] }}>
          {panel.kind === 'analysis' ? (
            <>
              <button className="add" onClick={(e) => { const beside = besideOf(e); setUi({ popup: { kind: 'example', id: map.addExample(panel.id), beside } }) }}>+ Example</button>
              {!examples.length && <p>Add existing works, then drag their letters onto the items that characterize them.</p>}
              {examples.length > 0 && <div className="examples">{examples.map((e) => <ExampleRow key={e.id} map={map} snap={snap} panel={panel} example={e} />)}</div>}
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

/** The right column, panels floating over the map, and the forms that belong to them. */
export function Panels({ map, snap }: { map: MapDoc; snap: Snapshot }) {
  const popup = useUi((s) => s.popup)
  const chosen = useUi((s) => s.openPanels)
  const floating = useUi((s) => s.floating)
  const paneOpen = useUi((s) => s.paneOpen)
  const [drop, setDrop] = useState<{ id: string; before: string | null } | null>(null)
  const panels = panelsInOrder(snap)
  const docked = panels.filter((p) => !floating[p.id])
  const open = visiblePanels(snap, chosen)

  const create = (panelKind: PanelKind) => {
    const full = !freeColors(snap, panelKind).length
    const name = panelKind === 'analysis' ? 'Analysis' : 'Ideation'
    return (
      <button className="create" disabled={full} title={full ? `A map can have five ${name} panels, one for each color` : undefined}
        onClick={(e) => { const beside = besideOf(e); setUi({ popup: { kind: 'panel', panelKind, beside: { ...beside, top: beside.top + 40 } } }) }}>+ {name} panel</button>
    )
  }
  /**
   * Drag a panel by its header. Inside the right column it changes place; outside
   * it floats and follows the pointer; brought back, it docks where it is dropped.
   */
  const grab = (id: string) => (down: React.PointerEvent) => {
    if (down.button !== 0) return
    const card = down.currentTarget.closest('.card')!, r = card.getBoundingClientRect()
    const grip = { x: Math.min(300, down.clientX - r.left), y: down.clientY - r.top }
    const minimized = !card.classList.contains('open')
    let moved = false
    /** The panel it would go before, null for the end, undefined outside the column. */
    let before: string | null | undefined
    const onMove = (e: PointerEvent) => {
      if (!moved && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 5) return
      moved = true
      const column = document.querySelector('.right')?.getBoundingClientRect()
      const inside = !!column && e.clientX >= column.left
      if (inside) {
        const others = [...document.querySelectorAll<HTMLElement>('.cards > [data-sort]')].filter((el) => el.dataset.sort !== id)
        before = others.find((el) => { const b = el.getBoundingClientRect(); return e.clientY < b.top + b.height / 2 })?.dataset.sort ?? null
        setDrop({ id, before })
      } else {
        before = undefined
        setDrop(null)
      }
      const floats = !!ui().floating[id]
      if (!inside || floats) {
        setFloating(id, { x: Math.round(Math.max(0, e.clientX - grip.x)), y: Math.round(Math.max(0, e.clientY - grip.y)), ...(floats ? {} : { minimized }) })
      }
    }
    const finish = (e: PointerEvent) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      setDrop(null)
      if (!moved) return
      swallowClick()
      if (e.type !== 'pointerup' || before === undefined) return
      const snapNow = map.getSnapshot(), { floating: now } = ui()
      const column = panelsInOrder(snapNow).filter((p) => !now[p.id] || p.id === id).map((p) => p.id)
      if (now[id]) dockPanel(map, id)
      if ((column[column.indexOf(id) + 1] ?? null) !== before) map.movePanel(id, before)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
  }
  const form = popup?.kind === 'panel' ? <PanelForm map={map} snap={snap} kind={popup.panelKind} id={popup.id} />
    : popup?.kind === 'erase' ? <EraseForm map={map} snap={snap} id={popup.id} />
    : popup?.kind === 'example' ? <ExampleForm map={map} snap={snap} id={popup.id} />
    : popup?.kind === 'marker' ? <MarkerForm map={map} snap={snap} id={popup.id} /> : null
  return (
    <>
      {paneOpen && (
        <aside className="right" aria-label="Panels">
          <div className="creates">{create('analysis')}{create('ideation')}</div>
          <div className={`cards${drop && drop.before === null ? ' insert-end' : ''}`}>
            {docked.map((p) => <PanelCard key={p.id} map={map} snap={snap} panel={p} open={open.includes(p.id)} className={`${drop?.id === p.id ? ' sorting' : ''}${drop?.before === p.id ? ' insert-before' : ''}`} onGrab={grab(p.id)} />)}
          </div>
        </aside>
      )}
      <div className="float-layer">
        {panels.map((p) => floating[p.id] && <PanelCard key={p.id} map={map} snap={snap} panel={p} open={!floating[p.id].minimized} floating={floating[p.id]} onGrab={grab(p.id)} />)}
      </div>
      {form && popup && 'beside' in popup && (
        <SideWindow key={`${popup.kind} ${'id' in popup ? popup.id : ''}`} beside={popup.beside}>{form}</SideWindow>
      )}
    </>
  )
}

/** A form beside its panel, kept on screen as it grows. */
function SideWindow({ beside, children }: { beside: Beside; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    const fit = () => {
      const left = beside.left - el.offsetWidth - 8
      el.style.left = `${left >= 8 ? left : Math.min(beside.right + 8, innerWidth - el.offsetWidth - 8)}px`
      el.style.top = `${Math.max(56, Math.min(beside.top - 8, innerHeight - el.offsetHeight - 10))}px`
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    return () => observer.disconnect()
  }, [beside])
  return <div ref={ref} className="panel beside-right" data-popup>{children}</div>
}

/** The card shown when an Analysis marker is clicked on the map. */
export function ExampleCard({ map, snap, placementId }: { map: MapDoc; snap: Snapshot; placementId: string }) {
  const placement = snap.placements.get(placementId)
  const example = placement && snap.examples.get(placement.ownerId)
  const panel = example && snap.panels.get(example.panelId)
  const files = example ? filesOf(snap, example.id) : []
  const { pictures } = usePictures(files)
  if (!example || !panel) return null
  const image = files.find((f) => pictures.has(f.id))
  const count = map.placementsOf(example.id).length
  const link = onlyLink(files, pictures)
  const open = files.length ? () => setUi({ viewer: { exampleId: example.id, fileId: (image ?? files[0]).id }, popup: null }) : undefined
  return (
    <>
      {image && <button className="thumb" aria-label="Open the image" onClick={open}><Picture file={image} /></button>}
      <div>
        <small>Analysis · {panel.name}</small>
        <strong>{exampleName(snap, example)}</strong>
        <span>On {count} {count === 1 ? 'item' : 'items'}</span>
        {link ? <ViewLink address={link} /> : !image && open && <button className="more" onClick={open}>Open {files.length > 1 ? `${files.length} files` : 'file'}</button>}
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
