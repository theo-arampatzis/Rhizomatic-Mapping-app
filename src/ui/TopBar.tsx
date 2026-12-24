import { useEffect, useRef, useState } from 'react'
import type { MapDoc, Snapshot } from '../model/mapDoc'
import { recentMaps, type SaveState } from '../model/storage'
import { QueryButtons } from './Queries'
import { Search } from './Search'
import { setUi, useUi } from './store'

const SHORTCUTS: [string, string][] = [
  ['Edit text', 'Double-click'], ['Categories and more', 'Right-click'], ['Select several', 'Shift + click'],
  ['Move around', 'Space + drag'], ['Show whole map', '1'], ['Search', 'Ctrl F'], ['Delete', 'Del'], ['Duplicate', 'Ctrl D'], ['Copy', 'Ctrl C'], ['Paste', 'Ctrl V'], ['Undo', 'Ctrl Z'], ['Redo', 'Ctrl Shift Z'],
  ['Rectangle', 'R'], ['Thought', 'T'], ['Link', 'L'], ['Question', 'Q'], ['Star', 'S'],
]
const isMac = /Mac/.test(navigator.platform)

interface Props { map: MapDoc; mapId: string; snap: Snapshot; saveState: SaveState; onOpen: (id: string) => void; onNew: () => void; onTestMap: () => void }

export function TopBar({ map, mapId, snap, saveState, onOpen, onNew, onTestMap }: Props) {
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menu.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', close, true)
    window.addEventListener('keydown', close)
    return () => { window.removeEventListener('pointerdown', close, true); window.removeEventListener('keydown', close) }
  }, [open])
  const others = open ? recentMaps().filter((m) => m.id !== mapId).slice(0, 8) : []
  const pick = (fn: () => void) => () => { setOpen(false); fn() }

  return (
    <header className="topbar">
      <svg className="logo" viewBox="0 0 28 28" aria-hidden><path d="M6 7 22 8 14 21Z" /><circle cx="6" cy="7" r="3.6" /><circle cx="22" cy="8" r="3.6" /><circle cx="14" cy="21" r="3.6" /></svg>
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
      <Shortcuts />
      <div className="menu" ref={menu}>
        <button aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}>Maps</button>
        {open && (
          <div role="menu" className="menu-list">
            <button role="menuitem" onClick={pick(onNew)}>New map</button>
            <button role="menuitem" onClick={pick(onTestMap)}>600-node test map</button>
            {others.length > 0 && <hr />}
            {others.map((m) => <button role="menuitem" key={m.id} onClick={pick(() => onOpen(m.id))}>{m.name || 'Untitled map'}</button>)}
          </div>
        )}
      </div>
      <UndoButtons map={map} />
    </header>
  )
}

function PanelsButton() {
  const open = useUi((s) => s.paneOpen)
  return (
    <div className="menu">
      <button aria-pressed={open} title={open ? 'Hide the panels on the right' : 'Show the panels on the right'} onClick={() => setUi({ paneOpen: !open, popup: null })}>Panels</button>
    </div>
  )
}

function Shortcuts() {
  const open = useUi((s) => s.popup?.kind === 'shortcuts')
  return (
    <div className="menu" data-popup>
      <button aria-expanded={open} onClick={() => setUi({ popup: open ? null : { kind: 'shortcuts' } })}>Shortcuts</button>
      {open && (
        <dl className="menu-list shortcuts">
          {SHORTCUTS.map(([what, keys]) => <div key={what}><dt>{what}</dt><dd>{isMac ? keys.replace('Ctrl', '⌘') : keys}</dd></div>)}
        </dl>
      )}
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
