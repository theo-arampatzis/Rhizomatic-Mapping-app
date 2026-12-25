import { useMemo } from 'react'
import { UNTYPED_ID } from '../model/filters'
import { nodeAt, routeAll, stickerPoint } from '../geometry/routing'
import type { MapDoc, Snapshot } from '../model/mapDoc'
import { LIGHT } from '../model/palette'
import type { Category, Sticker } from '../model/types'
import { dragOut } from './dragOut'
import { CategoryForm, LinkTypeForm } from './forms'
import { LinkSample, UNTYPED } from './linkStyle'
import { StickerIcon } from './stickers'
import { jumpTo, setUi, toggleFilter, ui, useUi } from './store'

const byZ = (a: { z: number }, b: { z: number }) => a.z - b.z
const topOf = (e: React.MouseEvent) => e.currentTarget.getBoundingClientRect().top

export function Legend({ map, snap }: { map: MapDoc; snap: Snapshot }) {
  const popup = useUi((s) => s.popup)
  const filters = useUi((s) => s.filters)
  const counts = useMemo(() => {
    const out = new Map<string, number>()
    for (const n of snap.nodes.values()) for (const c of n.categories.length ? n.categories : [UNTYPED_ID]) out.set(c, (out.get(c) ?? 0) + 1)
    return out
  }, [snap.nodes])
  const categories = [...snap.categories.values()].sort(byZ)
  const linkTypes = [...snap.linkTypes.values()].sort(byZ)

  /** Dropping on a selected node applies to the whole selection. */
  const dragCategory = (c: Category) => (e: React.PointerEvent) => dragOut(
    e, { kind: 'category', name: c.name, color: LIGHT[c.color] },
    (p) => nodeAt(map.getSnapshot(), p, 8 / ui().view.zoom)?.id ?? null,
    (p) => {
      const node = nodeAt(map.getSnapshot(), p, 8 / ui().view.zoom)
      if (node) map.setCategory(ui().selection.has(node.id) ? ui().selection : [node.id], c.id, true)
    },
  )

  return (
    <div className="legend">
      <section>
        <h2>Categories <button aria-label="Add a category" title="Add a category" onClick={(e) => setUi({ popup: { kind: 'category', top: topOf(e) } })}>+</button></h2>
        {!categories.length && <p>Add categories such as people or places, then drag them onto items.</p>}
        {categories.map((c) => (
          <div key={c.id} className="row">
            <button className="category" style={{ background: LIGHT[c.color] }} aria-pressed={filters.categories.includes(c.id)}
              title="Click to highlight its items, or drag it onto an item" onPointerDown={dragCategory(c)} onClick={() => toggleFilter('categories', c.id)}>{c.name}</button>
            <button className="edit" aria-label={`Edit ${c.name}`} onClick={(e) => setUi({ popup: { kind: 'category', id: c.id, top: topOf(e) } })}>Edit</button>
            <span className="count">{counts.get(c.id) ?? 0}</span>
          </div>
        ))}
        <div className="row">
          <button className="category untyped" aria-pressed={filters.categories.includes(UNTYPED_ID)} title="Highlight items without a category"
            onClick={() => toggleFilter('categories', UNTYPED_ID)}>untyped</button>
          <span className="count">{counts.get(UNTYPED_ID) ?? 0}</span>
        </div>
      </section>
      <section>
        <h2>Link types <button aria-label="Add a link type" title="Add a link type" onClick={(e) => setUi({ popup: { kind: 'linkType', top: topOf(e) } })}>+</button></h2>
        {linkTypes.map((t) => (
          <div key={t.id} className="row type">
            <button className="pick" aria-pressed={filters.linkTypes.includes(t.id)} title={`Highlight “${t.meaning}” links`}
              onClick={() => toggleFilter('linkTypes', t.id)}><LinkSample look={t} /><span>{t.meaning}</span></button>
            <button className="edit" aria-label={`Edit ${t.meaning}`} onClick={(e) => setUi({ popup: { kind: 'linkType', id: t.id, top: topOf(e) } })}>Edit</button>
          </div>
        ))}
        <div className="row type">
          <button className="pick" aria-pressed={filters.linkTypes.includes(UNTYPED_ID)} title="Highlight links without a type"
            onClick={() => toggleFilter('linkTypes', UNTYPED_ID)}><LinkSample look={UNTYPED} /><span>untyped</span></button>
        </div>
      </section>
      {(popup?.kind === 'category' || popup?.kind === 'linkType') && (
        <div key={`${popup.kind} ${popup.id}`} className="panel" data-popup style={{ top: Math.max(66, Math.min(popup.top - 8, innerHeight - (popup.kind === 'category' ? 210 : 400))) }}>
          {popup.kind === 'category'
            ? <CategoryForm map={map} snap={snap} id={popup.id} applyTo={popup.applyTo} />
            : <LinkTypeForm map={map} snap={snap} id={popup.id} onDone={() => setUi({ popup: null })} />}
        </div>
      )}
    </div>
  )
}

export function Questions({ snap }: { snap: Snapshot }) {
  const open = useUi((s) => s.popup?.kind === 'questions')
  const questions = [...snap.stickers.values()].filter((s) => s.kind === 'question').sort(byZ)
  const unchecked = questions.filter((q) => !q.checked), checked = questions.filter((q) => q.checked)
  const jump = (q: Sticker) => {
    const p = stickerPoint(snap, routeAll(snap), q)
    if (p) jumpTo(p)
    setUi({ selection: new Set([q.id]), popup: { kind: 'note', id: q.id } })
  }
  const row = (q: Sticker) => <button key={q.id} onClick={() => jump(q)}>{q.text?.trim() || <em>Nothing written yet</em>}</button>
  return (
    <div className="questions" data-popup>
      {open && (
        <div className="panel">
          {!questions.length && <p>No questions yet. Drag the question mark onto an item or a link to add one.</p>}
          {unchecked.length > 0 && <h3>Open</h3>}{unchecked.map(row)}
          {checked.length > 0 && <h3>Answered</h3>}<div className="done">{checked.map(row)}</div>
        </div>
      )}
      <button className="questions-button" aria-expanded={open} onClick={() => setUi({ popup: open ? null : { kind: 'questions' } })}>
        <svg viewBox="-12 -13 24 26" aria-hidden><StickerIcon kind="question" /></svg>
        <b>Questions</b> <span>{unchecked.length} open</span>
      </button>
    </div>
  )
}
