import { useRef, useState } from 'react'
import { exampleName, fileKind, filesOf, webAddress } from '../model/examples'
import type { MapDoc, Snapshot } from '../model/mapDoc'
import { DARK, PANEL_COLORS, type ColorName } from '../model/palette'
import type { PanelKind } from '../model/types'
import { addExampleFiles } from './files'
import { formKeys, Swatches } from './forms'
import { notify, openPanel, setUi } from './store'

const close = () => setUi({ popup: null })

export const freeColors = (snap: Snapshot, kind: PanelKind, except?: string): ColorName[] => {
  const used = new Set([...snap.panels.values()].filter((p) => p.id !== except).map((p) => p.color))
  return PANEL_COLORS[kind].filter((c) => !used.has(c))
}

export function PanelForm({ map, snap, kind, id }: { map: MapDoc; snap: Snapshot; kind: PanelKind; id?: string }) {
  const existing = id ? snap.panels.get(id) : undefined
  const colors = freeColors(snap, kind, id)
  const [name, setName] = useState(existing?.name ?? '')
  const [color, setColor] = useState<ColorName>(existing?.color ?? colors[0])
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
      <Swatches names={colors} colors={DARK} value={color} onChange={setColor} />
      <div className="actions">
        {existing && (
          <button type="button" className="quiet danger" onClick={() => {
            map.remove([existing.id])
            close()
            notify(`Deleted the panel “${existing.name}” and its markers. You can undo this.`)
          }}>Delete panel</button>
        )}
        <button type="submit" className="primary" disabled={!clean}>{existing ? 'Save' : 'Add panel'}</button>
      </div>
    </form>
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
  if (!example) return null
  const files = filesOf(snap, id)
  const taken = map.examplesIn(example.panelId).some((e) => e.id !== id && e.symbol === symbol)

  const addLink = () => {
    if (!address.trim()) return true
    const url = webAddress(address)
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
        <input className="symbol" aria-label="Marker letter or symbol" title="Letter or symbol on the marker" value={symbol} style={{ background: DARK[snap.panels.get(example.panelId)?.color ?? 'blue'] }}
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
            <li key={f.id}><small>{KIND_NAMES[fileKind(f) ?? 'link']}</small><span title={f.url ?? f.name}>{f.name}</span>
              <button type="button" aria-label={`Remove ${f.name}`} title="Remove" onClick={() => map.remove([f.id])}>×</button></li>
          ))}
        </ul>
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
          notify(`Deleted marker ${marker.number} with its propositions. You can undo this.`)
        }}>Delete</button>
        <button type="submit" className="primary" disabled={!valid || taken}>Save</button>
      </div>
    </form>
  )
}
