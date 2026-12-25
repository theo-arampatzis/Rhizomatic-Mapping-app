import { useState } from 'react'
import type { MapDoc, Snapshot } from '../model/mapDoc'
import { COLOR_NAMES, LIGHT, LINK_COLORS, LINK_COLOR_NAMES, type ColorName } from '../model/palette'
import type { Arrows, LineStyle, LinkType } from '../model/types'
import { LinkSample } from './linkStyle'
import { notify, setUi } from './store'

/** Colors to choose from. Ones already used elsewhere show a dot and can't be chosen. */
export function Swatches<T extends string>({ names, colors, value, used, onChange }: {
  names: readonly T[]; colors: Record<T, string>; value: T | null; used?: ReadonlySet<T>; onChange: (c: T) => void
}) {
  return (
    <div className="swatches" role="radiogroup" aria-label="Color">
      {names.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={c === value} aria-label={c} disabled={used?.has(c)}
          title={used?.has(c) ? `${c} (already used)` : c} style={{ background: colors[c] }} onClick={() => onChange(c)}>
          {used?.has(c) && <i />}
        </button>
      ))}
    </div>
  )
}

/** Escape closes the form. Enter saves it, also right after choosing a color or style. */
export const formKeys = (e: React.KeyboardEvent<HTMLFormElement>) => {
  if (e.key === 'Escape') { e.stopPropagation(); setUi({ popup: null }) }
  else if (e.key === 'Enter' && (e.target as Element).getAttribute('role') === 'radio') { e.preventDefault(); e.currentTarget.requestSubmit() }
}

export function CategoryForm({ map, snap, id, applyTo }: { map: MapDoc; snap: Snapshot; id?: string; applyTo?: string[] }) {
  const existing = id ? snap.categories.get(id) : undefined
  const others = [...snap.categories.values()].filter((c) => c.id !== id)
  // In maps from before colors were exclusive, a category may keep the color it shares.
  const used = new Set(others.map((c) => c.color).filter((c) => c !== existing?.color))
  const [name, setName] = useState(existing?.name ?? '')
  const [color, setColor] = useState<ColorName | null>(existing?.color ?? COLOR_NAMES.find((c) => !used.has(c)) ?? null)
  const clean = name.trim().replace(/\s+/g, ' ')
  const duplicate = others.some((c) => c.name.toLowerCase() === clean.toLowerCase())

  return (
    <form onKeyDown={formKeys} onSubmit={(e) => {
      e.preventDefault()
      if (!clean || duplicate || !color) return
      if (existing) map.updateCategory(existing.id, { name: clean, color })
      else {
        const created = map.addCategory({ name: clean, color })
        if (applyTo) map.setCategory(applyTo, created, true)
      }
      setUi({ popup: null })
    }}>
      <input autoFocus aria-label="Category name" placeholder="Category name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
      <Swatches names={COLOR_NAMES} colors={LIGHT} value={color} used={used} onChange={setColor} />
      {!color && <p className="problem">All {COLOR_NAMES.length} colors are in use. Delete a category to free one.</p>}
      {duplicate && <p className="problem">There’s already a category with this name.</p>}
      <div className="actions">
        {existing && (
          <button type="button" className="quiet danger" onClick={() => {
            const count = [...snap.nodes.values()].filter((n) => n.categories.includes(existing.id)).length
            map.deleteCategory(existing.id)
            setUi({ popup: null })
            notify(`Deleted “${existing.name}”${count ? ` and removed it from ${count} ${count === 1 ? 'item' : 'items'}` : ''}. You can undo this.`)
          }}>Delete</button>
        )}
        <button type="submit" className="primary" disabled={!clean || duplicate || !color}>{existing ? 'Save' : 'Add category'}</button>
      </div>
    </form>
  )
}

export const WIDTHS: [number, string][] = [[1.5, 'Thin'], [2.5, 'Medium'], [4, 'Thick']]
const STYLES: [LineStyle, string][] = [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']]
const ARROWS: [Arrows, string][] = [['none', 'No arrowheads'], ['forward', 'Arrowhead at the end'], ['backward', 'Arrowhead at the start'], ['both', 'Arrowheads at both ends']]

export function LinkTypeForm({ map, snap, id, onDone }: { map: MapDoc; snap: Snapshot; id?: string; onDone: (created?: string) => void }) {
  const existing = id ? snap.linkTypes.get(id) : undefined
  const [draft, setDraft] = useState<Omit<LinkType, 'id' | 'z'>>(() => existing
    ? { meaning: existing.meaning, color: existing.color, width: existing.width, style: existing.style, arrows: existing.arrows }
    : { meaning: '', color: 'black', width: 1.5, style: 'solid', arrows: 'forward' })
  const change = (part: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...part }))
  const meaning = draft.meaning.trim().replace(/\s+/g, ' ')

  const choices = <T extends string | number>(label: string, options: [T, string][], value: T, key: 'width' | 'style' | 'arrows') => (
    <div className="choices" role="radiogroup" aria-label={label}>
      {options.map(([v, name]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} aria-label={name} title={name} onClick={() => change({ [key]: v })}>
          <LinkSample look={{ color: 'black', width: 1.5, style: 'solid', arrows: 'none', [key]: v }} />
        </button>
      ))}
    </div>
  )

  return (
    <form onKeyDown={formKeys} onSubmit={(e) => {
      e.preventDefault()
      if (!meaning) return
      if (existing) { map.updateLinkType(existing.id, { ...draft, meaning }); onDone() }
      else onDone(map.addLinkType({ ...draft, meaning }))
    }}>
      <input autoFocus aria-label="What this link means" placeholder="Meaning, e.g. leads to" maxLength={60} value={draft.meaning} onChange={(e) => change({ meaning: e.target.value })} />
      <Swatches names={LINK_COLOR_NAMES} colors={LINK_COLORS} value={draft.color} onChange={(color) => change({ color })} />
      {choices('Thickness', WIDTHS, draft.width, 'width')}
      {choices('Line', STYLES, draft.style, 'style')}
      {choices('Arrowheads', ARROWS, draft.arrows, 'arrows')}
      <div className="preview"><LinkSample look={draft} /> {meaning || 'Preview'}</div>
      <div className="actions">
        {existing && (
          <button type="button" className="quiet danger" onClick={() => {
            const count = [...snap.links.values()].filter((l) => l.typeId === existing.id).length
            map.deleteLinkType(existing.id)
            onDone()
            notify(`Deleted “${existing.meaning}”${count ? `. ${count} ${count === 1 ? 'link is' : 'links are'} now untyped` : ''}. You can undo this.`)
          }}>Delete</button>
        )}
        <button type="submit" className="primary" disabled={!meaning}>{existing ? 'Save' : 'Add link type'}</button>
      </div>
    </form>
  )
}
