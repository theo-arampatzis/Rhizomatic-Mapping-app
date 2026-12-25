import { useEffect, useState } from 'react'
import type { MapDoc, Snapshot } from '../model/mapDoc'
import type { SaveState } from '../model/storage'
import { IconPicker } from './MapIcon'
import { EyeIcon } from './marks'
import { QueryButtons } from './Queries'
import { Search } from './Search'
import { setUi, useUi } from './store'

export function TopBar({ map, snap, saveState, onHome }: { map: MapDoc; snap: Snapshot; saveState: SaveState; onHome: () => void }) {
  return (
    <header className="topbar">
      <button className="icon-button" aria-label="Home" title="All maps" onClick={onHome}>
        <svg className="icon" viewBox="0 0 20 20" aria-hidden><path d="M3 9.3 10 3.4l7 5.9M5 8v8.5h10V8M8.3 16.5v-4.7h3.4v4.7" /></svg>
      </button>
      <IconPicker map={map} icon={snap.icon} />
      <div className="title">
        <input aria-label="Map name" value={snap.name} placeholder="Untitled map" maxLength={80} spellCheck={false}
          onChange={(e) => map.setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur() }} />
        <span className={saveState === 'saved' ? '' : 'warn'}>
          {saveState === 'saved' ? 'Saved in this browser' : 'Not saved: this browser is blocking storage'}
        </span>
      </div>
      <Search snap={snap} />
      <QueryButtons />
      <PanelsButton />
      <UndoButtons map={map} />
    </header>
  )
}

function PanelsButton() {
  const open = useUi((s) => s.paneOpen)
  return (
    <div className="menu panels-button">
      <button aria-pressed={open} title={open ? 'Hide the panels on the right' : 'Show the panels on the right'} onClick={() => setUi({ paneOpen: !open, popup: null })}>Panels <EyeIcon off={!open} /></button>
    </div>
  )
}

function UndoButtons({ map }: { map: MapDoc }) {
  const [, redraw] = useState(0)
  useEffect(() => map.subscribe(() => redraw((n) => n + 1)), [map])
  return (
    <div className="history">
      <button aria-label="Undo" title="Undo" disabled={!map.canUndo} onClick={() => map.undo()}>
        <svg viewBox="0 0 20 20"><path d="M7 4 3.5 7.5 7 11M4 7.5h7.5a4.25 4.25 0 0 1 0 8.5H8" /></svg>
      </button>
      <button aria-label="Redo" title="Redo" disabled={!map.canRedo} onClick={() => map.redo()}>
        <svg viewBox="0 0 20 20"><path d="m13 4 3.5 3.5L13 11m3-3.5H8.5a4.25 4.25 0 0 0 0 8.5H12" /></svg>
      </button>
    </div>
  )
}
