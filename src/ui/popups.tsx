import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { curvePoint } from '../geometry/links'
import { routeAll, stickerPoint } from '../geometry/routing'
import { LIGHT } from '../model/palette'
import type { MapDoc, Snapshot } from '../model/mapDoc'
import type { Point, Sticker } from '../model/types'
import { LinkTypeForm, WIDTHS } from './forms'
import { cardPoint, ExampleCard } from './Panels'
import { arrowEnds, LinkSample, lookOf, UNTYPED } from './linkStyle'
import { CheckIcon, TrashIcon } from './icons'
import { setUi, useUi, type Popup } from './store'

/** A click outside the open window, or Escape, closes it. */
export function useDismissPopup() {
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (useUi.getState().popup && !(e.target as Element).closest?.('[data-popup]')) setUi({ popup: null })
    }
    window.addEventListener('pointerdown', down, true)
    return () => window.removeEventListener('pointerdown', down, true)
  }, [])
}

/** A box next to a point on the map, kept inside the visible board. */
function Floating({ at, gap = 18, className, children, popup = true }: { at: Point; gap?: number; className: string; children: ReactNode; popup?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const size = useUi((s) => s.size)
  useLayoutEffect(() => {
    const el = ref.current!
    const w = el.offsetWidth, h = el.offsetHeight
    // Follow the anchor off screen rather than sticking to the edge without it.
    const visible = at.x > -20 && at.y > -20 && at.x < size.w + 20 && at.y < size.h + 20
    let x = at.x + gap, y = at.y - 14
    if (visible) {
      if (x + w > size.w - 8) x = at.x - gap - w
      x = Math.max(8, x)
      y = Math.max(8, Math.min(y, size.h - h - 8))
    }
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
  })
  return <div ref={ref} className={`floating ${className}`} data-ui data-popup={popup || undefined}>{children}</div>
}

function LinkDialog({ map, snap, popup, toScreen }: { map: MapDoc; snap: Snapshot; popup: Extract<Popup, { kind: 'link' }>; toScreen: (p: Point) => Point }) {
  const [creating, setCreating] = useState(false)
  const merge = useRef(false)
  const link = snap.links.get(popup.id)
  const curve = routeAll(snap).get(popup.id)
  if (!link || !curve) return null
  const type = link.typeId ? snap.linkTypes.get(link.typeId) : undefined
  const ends = arrowEnds(type ?? UNTYPED)
  const choose = (typeId: string | null) => { map.setLinkType(link.id, typeId); setUi({ popup: null }) }
  return (
    <Floating at={toScreen(curvePoint(curve, 0.5))} className="link-dialog">
      {creating ? (
        <LinkTypeForm map={map} snap={snap} onDone={(id) => { if (id) choose(id) }} />
      ) : (
        <>
          <div className="list" data-scroll>
            {[...snap.linkTypes.values()].sort((a, b) => a.z - b.z).map((t) => (
              <button key={t.id} className={t === type ? 'on' : ''} onClick={() => choose(t.id)}><LinkSample look={t} /> {t.meaning}</button>
            ))}
            <button className={type ? '' : 'on'} onClick={() => choose(null)}><LinkSample look={UNTYPED} /> untyped</button>
          </div>
          <button className="new" onClick={() => setCreating(true)}>New type…</button>
          <input aria-label="Link label" placeholder="Label on the line" maxLength={60} autoFocus={popup.editLabel} value={link.label ?? ''}
            onChange={(e) => { map.setLinkLabel(link.id, e.target.value, merge.current); merge.current = true }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setUi({ popup: null }) }} />
          <div className="choices" role="radiogroup" aria-label="Thickness of this link">
            {WIDTHS.map(([width, name]) => (
              <button key={width} role="radio" aria-checked={lookOf(link, type).width === width} aria-label={name} title={`${name}, for this link only`}
                onClick={() => map.setLinkWidth(link.id, width === (type ?? UNTYPED).width ? undefined : width)}>
                <LinkSample look={{ ...(type ?? UNTYPED), arrows: 'none', width }} />
              </button>
            ))}
          </div>
          <div className="actions">
            {ends.start !== ends.end && <button className="quiet" onClick={() => map.reverseLink(link.id)}>Reverse arrow</button>}
            <button className="quiet danger" onClick={() => { map.remove([link.id]); setUi({ popup: null, selection: new Set() }) }}>Delete</button>
          </div>
        </>
      )}
    </Floating>
  )
}

function Note({ map, sticker, at, focus }: { map: MapDoc; sticker: Sticker; at: Point; focus: boolean }) {
  const merge = useRef(!sticker.text)
  const area = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = area.current!
    el.style.height = '0'
    el.style.height = `${el.scrollHeight}px`
  }, [sticker.text])
  useEffect(() => { if (focus && !sticker.text) area.current?.focus() }, [focus])
  return (
    <Floating at={at} className="note">
      <textarea ref={area} aria-label="Question" placeholder="Write a question…" maxLength={500} rows={1} value={sticker.text ?? ''}
        onChange={(e) => { map.setQuestion(sticker.id, e.target.value, merge.current); merge.current = true }}
        onBlur={() => { merge.current = false }}
        title="Enter saves. Shift + Enter starts a new line."
        onKeyDown={(e) => {
          if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing)) { e.preventDefault(); e.currentTarget.blur(); setUi({ popup: null }) }
        }} />
      <div className="note-actions">
        <button className="answered" aria-label={sticker.checked ? 'Reopen' : 'Mark answered'} title={sticker.checked ? 'Answered. Click to reopen.' : 'Mark as answered'} aria-pressed={!!sticker.checked}
          onClick={() => map.setChecked(sticker.id, !sticker.checked)}>answered <CheckIcon /></button>
        <button aria-label="Delete" title="Delete" onClick={() => { map.remove([sticker.id]); setUi({ popup: null, selection: new Set() }) }}><TrashIcon /></button>
      </div>
    </Floating>
  )
}

function NodeMenu({ map, snap, at }: { map: MapDoc; snap: Snapshot; at: Point }) {
  const selection = useUi((s) => s.selection)
  const nodes = [...selection].map((id) => snap.nodes.get(id)).filter((n) => !!n)
  if (!nodes.length) return null
  const ids = nodes.map((n) => n.id)
  const single = nodes.length === 1 ? nodes[0] : null
  return (
    <Floating at={at} gap={2} className="node-menu">
      <div className="list" data-scroll>
        {[...snap.categories.values()].sort((a, b) => a.z - b.z).map((c) => {
          const count = nodes.filter((n) => n.categories.includes(c.id)).length
          const state = count === 0 ? 'false' : count === nodes.length ? 'true' : 'mixed'
          return (
            <button key={c.id} role="menuitemcheckbox" aria-checked={state} onClick={() => map.setCategory(ids, c.id, state !== 'true')}>
              <b>{state === 'true' ? '✓' : state === 'mixed' ? '–' : ''}</b>
              <span className="category" style={{ background: LIGHT[c.color] }}>{c.name}</span>
            </button>
          )
        })}
      </div>
      <button onClick={() => setUi({ popup: { kind: 'category', top: 230, applyTo: ids } })}><b>+</b>New category…</button>
      <hr />
      {single && <button onClick={() => setUi({ popup: null, editing: { id: single.id, isNew: false } })}><b />{single.type === 'image' && !single.text ? 'Add text' : 'Edit text'}</button>}
      <button className="danger" onClick={() => { map.remove(selection); setUi({ popup: null, selection: new Set() }) }}><b />Delete</button>
    </Floating>
  )
}

/** Windows attached to things on the map. */
export function MapPopups({ map, snap }: { map: MapDoc; snap: Snapshot }) {
  const { popup, view, drag, movingSticker, hidden } = useUi()
  const card = popup?.kind === 'card' ? cardPoint(snap, popup.placementId, hidden) : null
  const toScreen = (p: Point) => ({ x: view.tx + p.x * view.zoom, y: view.ty + p.y * view.zoom })
  const curves = routeAll(snap)
  const notes = [...snap.stickers.values()].filter((s) =>
    s.kind === 'question' && s.id !== movingSticker?.id && popup?.kind === 'note' && popup.id === s.id)
  return (
    <>
      {notes.map((s) => {
        const p = stickerPoint(snap, curves, s, drag)
        return p && <Note key={s.id} map={map} sticker={s} at={toScreen(p)} focus={popup?.kind === 'note' && popup.id === s.id} />
      })}
      {popup?.kind === 'link' && <LinkDialog key={popup.id} map={map} snap={snap} popup={popup} toScreen={toScreen} />}
      {popup?.kind === 'card' && card && <Floating at={toScreen(card)} className="example-card"><ExampleCard map={map} snap={snap} placementId={popup.placementId} /></Floating>}
      {popup?.kind === 'menu' && <NodeMenu map={map} snap={snap} at={popup.at} />}
    </>
  )
}
