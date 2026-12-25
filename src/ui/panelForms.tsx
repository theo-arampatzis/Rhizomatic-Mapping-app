import { useRef, useState } from 'react'
import { exampleName, fileKind, filesOf, pictureAddress, webAddress } from '../model/examples'
import type { MapDoc, Snapshot } from '../model/mapDoc'
import { DARK, PANEL_COLORS, type PanelColor } from '../model/palette'
import type { ExampleFile, PanelKind } from '../model/types'
import { addExampleFiles } from './files'
import { formKeys, Swatches } from './forms'
import { notify, openPanel, setFloating, setUi } from './store'
import { picturesBlocked, usePictures } from './useAsset'

const close = () => setUi({ popup: null })

export const freeColors = (snap: Snapshot, kind: PanelKind, except?: string): PanelColor[] => {
  const used = new Set([...snap.panels.values()].filter((p) => p.id !== except).map((p) => p.color))
  return (PANEL_COLORS[kind] as readonly PanelColor[]).filter((c) => !used.has(c))
}

export function PanelForm({ map, snap, kind, id }: { map: MapDoc; snap: Snapshot; kind: PanelKind; id?: string }) {
  const existing = id ? snap.panels.get(id) : undefined
  const free = freeColors(snap, kind, id)
  const all: readonly PanelColor[] = PANEL_COLORS[kind]
  const [name, setName] = useState(existing?.name ?? '')
  const [color, setColor] = useState<PanelColor>(existing?.color ?? free[0])
  const clean = name.trim().replace(/\s+/g, ' ')
  return (
    <form onKeyDown={formKeys} onSubmit={(e) => {
      e.preventDefault()
      if (!clean) return
      if (existing) map.updatePanel(existing.id, { name: clean, color })
      else openPanel(map, map.addPanel(kind, { name: clean, color }))
      close()
    }}>
      <input autoFocus aria-label="Panel name" maxLength={50} value={name} onChange={(e) => setName(e.target.value)}
        placeholder={kind === 'analysis' ? 'What you analyze, e.g. Puzzles' : 'What you look for, e.g. Research questions'} />
      <Swatches names={all} colors={DARK} value={color} used={new Set(all.filter((c) => !free.includes(c)))} onChange={setColor} />
      <div className="actions">
        <button type="submit" className="primary" disabled={!clean}>{existing ? 'Save' : 'Add panel'}</button>
      </div>
    </form>
  )
}

/** Asks before a panel is erased, because its button sits next to ones used often. */
export function EraseForm({ map, snap, id }: { map: MapDoc; snap: Snapshot; id: string }) {
  const panel = snap.panels.get(id)
  if (!panel) return null
  const owners = panel.kind === 'analysis' ? map.examplesIn(id) : map.markersIn(id)
  const n = owners.length, what = panel.kind === 'analysis' ? 'example' : 'marker'
  return (
    <form onKeyDown={formKeys} onSubmit={(e) => {
      e.preventDefault()
      map.remove([id])
      setFloating(id, null)
      close()
      notify(`Deleted the panel “${panel.name}”. You can undo this.`)
    }}>
      <p className="question-text">Delete “{panel.name}”{n > 0 && ` and its ${n === 1 ? what : `${n} ${what}s`}`}?{n > 0 && ` ${n === 1 ? 'It' : 'They'} will also disappear from the map.`}</p>
      <div className="actions">
        <button type="button" className="quiet" onClick={close}>Cancel</button>
        <button type="submit" autoFocus className="primary erase">Delete panel</button>
      </div>
    </form>
  )
}

/** A file's name. Double-click to change it; the ending, such as .jpg, stays. */
function FileName({ map, file }: { map: MapDoc; file: ExampleFile }) {
  const [editing, setEditing] = useState(false)
  const ending = file.url ? '' : file.name.match(/\.[a-z0-9]{2,5}$/i)?.[0] ?? ''
  const base = file.name.slice(0, file.name.length - ending.length)
  if (!editing) return <span title={`${file.url ?? file.name}\nDouble-click to rename`} onDoubleClick={() => setEditing(true)}>{file.name}</span>
  return (
    <span className="renaming">
      <input autoFocus aria-label="File name" defaultValue={base} maxLength={100} onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== 'Escape') return
          e.preventDefault()
          e.stopPropagation()
          if (e.key === 'Escape') e.currentTarget.value = base
          e.currentTarget.blur()
        }}
        onBlur={(e) => {
          const name = e.target.value.trim()
          if (name && name !== base) map.renameFile(file.id, name + ending)
          setEditing(false)
        }} />{ending}
    </span>
  )
}

const KIND_NAMES = { image: 'Image', audio: 'Audio', video: 'Video', pdf: 'PDF', link: 'Link' }

/** Edits an example directly: every change is saved at once. */
export function ExampleForm({ map, snap, id }: { map: MapDoc; snap: Snapshot; id: string }) {
  const example = snap.examples.get(id)
  const merge = useRef(false)
  const picker = useRef<HTMLInputElement>(null)
  const [symbol, setSymbol] = useState(example?.symbol ?? '')
  const [address, setAddress] = useState('')
  const [badAddress, setBadAddress] = useState(false)
  const files = filesOf(snap, id)
  const { pictures, checked } = usePictures(files)
  if (!example) return null
  const plainLinks = checked && files.some((f) => f.url && !pictures.has(f.id))
  const taken = map.examplesIn(example.panelId).some((e) => e.id !== id && e.symbol === symbol)

  const addLink = () => {
    if (!address.trim()) return true
    const typed = webAddress(address), url = typed && pictureAddress(typed)
    setBadAddress(!url)
    if (!url) return false
    map.addFile(id, { url, name: new URL(url).hostname.replace(/^www\./, '') })
    setAddress('')
    return true
  }

  return (
    <form
      onKeyDown={formKeys} onSubmit={(e) => { e.preventDefault(); if (addLink()) close() }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); void addExampleFiles(map, id, [...e.dataTransfer.files]) }}
      onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); void addExampleFiles(map, id, [...e.clipboardData.files]) } }}
    >
      <div className="name-row">
        <input className="symbol" aria-label="Marker letter or symbol" title="Letter or symbol on the marker" value={symbol} style={{ background: DARK[snap.panels.get(example.panelId)?.color ?? 'teal'] }}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            // Keep the last character typed, so typing over the old one just works.
            const next = [...new Intl.Segmenter().segment(e.target.value.trim())].at(-1)?.segment ?? ''
            setSymbol(next)
            if (next && !map.examplesIn(example.panelId).some((x) => x.id !== id && x.symbol === next)) map.updateExample(id, { symbol: next })
          }}
          onBlur={() => { if (!symbol || taken) setSymbol(example.symbol) }} />
        <input autoFocus aria-label="Example name" maxLength={80} value={example.name} placeholder={files.length ? exampleName(snap, example) : 'Name of the work'}
          onChange={(e) => { map.updateExample(id, { name: e.target.value }, merge.current); merge.current = true }} onBlur={() => { merge.current = false }} />
      </div>
      {taken && <p className="problem">“{symbol}” is already used in this panel.</p>}
      {files.length > 0 && (
        <ul className="files">
          {files.map((f) => (
            <li key={f.id}><small>{KIND_NAMES[pictures.has(f.id) ? 'image' : fileKind(f) ?? 'link']}</small><FileName map={map} file={f} />
              <button type="button" aria-label={`Remove ${f.name}`} title="Remove" onClick={() => map.remove([f.id])}>×</button></li>
          ))}
        </ul>
      )}
      {plainLinks && (
        <p className="tip">{picturesBlocked()
          ? 'This preview can’t show pictures from other websites. Save the picture and upload it instead.'
          : 'To show a picture from a website, right-click it, choose Copy image address, and paste that here.'}</p>
      )}
      <input ref={picker} type="file" hidden multiple accept="image/*,audio/*,video/*,application/pdf" data-example-files
        onChange={(e) => { void addExampleFiles(map, id, [...(e.target.files ?? [])]); e.target.value = '' }} />
      <button type="button" className="outline-button" onClick={() => picker.current?.click()}>Upload images, audio, video or PDF</button>
      <input aria-label="Web link" inputMode="url" placeholder="Or paste a web link and press Enter" value={address} onChange={(e) => { setAddress(e.target.value); setBadAddress(false) }}
        onKeyDown={(e) => { if (e.key === 'Enter' && address.trim()) { e.preventDefault(); addLink() } }} />
      {badAddress && <p className="problem">That isn’t a web address. Try one like example.com/page.</p>}
      <div className="actions">
        <button type="button" className="quiet danger" onClick={() => {
          const count = map.placementsOf(id).length
          const name = exampleName(snap, example)
          map.remove([id])
          close()
          notify(`Deleted “${name}”${count ? ` and its ${count === 1 ? 'marker' : `${count} markers`} on the map` : ''}. You can undo this.`)
        }}>Delete</button>
        <button type="submit" className="primary">Done</button>
      </div>
    </form>
  )
}

export function MarkerForm({ map, snap, id }: { map: MapDoc; snap: Snapshot; id: string }) {
  const marker = snap.markers.get(id)
  const [value, setValue] = useState(String(marker?.number ?? ''))
  if (!marker) return null
  const number = Number(value)
  const valid = Number.isInteger(number) && number >= 1 && number <= 999
  const taken = map.markersIn(marker.panelId).some((m) => m.id !== id && m.number === number)
  return (
    <form onKeyDown={formKeys} onSubmit={(e) => { e.preventDefault(); if (valid && !taken) { map.setMarkerNumber(id, number); close() } }}>
      <label className="number-row">Number <input autoFocus onFocus={(e) => e.target.select()} inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 3))} /></label>
      {valid && taken && <p className="problem">{number} is already used in this panel.</p>}
      <div className="actions">
        <button type="button" className="quiet danger" onClick={() => {
          map.remove([id]); close()
          notify(`Deleted marker ${marker.number} with its ideas. You can undo this.`)
        }}>Delete</button>
        <button type="submit" className="primary" disabled={!valid || taken}>Save</button>
      </div>
    </form>
  )
}
