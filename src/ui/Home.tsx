import { useRef, useState } from 'react'
import { deleteMap, duplicateMap, recentMaps } from '../model/storage'
import { TrashIcon } from './icons'
import { MapIcon } from './MapIcon'

const SHORTCUTS: [string, [string, string][]][] = [
  ['Add', [['Rectangle', 'R'], ['Thought', 'T'], ['Link', 'L'], ['Question', 'Q'], ['Star', 'S'], ['Image', 'Ctrl V']]],
  ['Edit', [['Edit text', 'Double-click'], ['Bold, italic, underline', 'Ctrl B, I, U'], ['Categories and more', 'Right-click'], ['Duplicate', 'Ctrl D'], ['Copy and paste', 'Ctrl C, Ctrl V'], ['Delete', 'Del'], ['Undo', 'Ctrl Z'], ['Redo', 'Ctrl Shift Z']]],
  ['Move around', [['Move the map', 'Space + drag'], ['Zoom', 'Mouse wheel or pinch'], ['Show the whole map', '1'], ['Back to 100%', '0'], ['Search', 'Ctrl F'], ['Select several', 'Shift + click'], ['Select everything', 'Ctrl A'], ['Clear highlighting', 'Esc']]],
]
const isMac = /Mac/.test(navigator.platform)

function lastOpened(at: number) {
  const day = (t: number) => new Date(t).setHours(0, 0, 0, 0)
  const days = Math.round((day(Date.now()) - day(at)) / 86_400_000)
  return days <= 0 ? 'Opened today' : days === 1 ? 'Opened yesterday' : `Opened ${new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: days > 300 ? 'numeric' : undefined })}`
}

/** The start screen: the maps opened in this browser. */
export function Home({ onOpen, onNew, onTestMap }: { onOpen: (id: string) => void; onNew: () => void; onTestMap: () => void }) {
  const [maps, setMaps] = useState(recentMaps)
  const [asking, setAsking] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const shortcuts = useRef<HTMLDialogElement>(null)
  const run = async (job: () => Promise<void>) => {
    setBusy(true)
    try { await job() } finally { setMaps(recentMaps()); setAsking(null); setBusy(false) }
  }
  return (
    <div className="home">
      <main>
        <header><MapIcon /><h1>Rhizomatic Mapping</h1><button className="primary" onClick={onNew}>New map</button></header>
        {maps.length > 0 ? (
          <ul>
            {maps.map((m) => (
              <li key={m.id}>
                {asking === m.id ? (
                  <div className="ask"><span>Delete “{m.name || 'Untitled map'}” for good? This can’t be undone.</span>
                    <button className="quiet" onClick={() => setAsking(null)}>Cancel</button>
                    <button className="primary erase" autoFocus disabled={busy} onClick={() => void run(() => deleteMap(m.id))}>Delete map</button></div>
                ) : (
                  <>
                    <button className="open-map" onClick={() => onOpen(m.id)}><MapIcon icon={m.icon} /><span><b>{m.name || 'Untitled map'}</b><small>{lastOpened(m.at)}</small></span></button>
                    <button className="quiet" disabled={busy} aria-label={`Duplicate ${m.name || 'Untitled map'}`} onClick={() => void run(() => duplicateMap(m.id))}>Duplicate</button>
                    <button className="quiet" aria-label={`Delete ${m.name || 'Untitled map'}`} title="Delete" onClick={() => setAsking(m.id)}><TrashIcon /></button>
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : <p className="none">Your maps will appear here. Start with a new one.</p>}
        <footer>
          <p>Maps are saved in this browser only. Clearing its data deletes them.</p>
          <button onClick={() => shortcuts.current?.showModal()}>Learn about shortcuts</button>
          <button onClick={onTestMap}>Open the 600-item test map</button>
        </footer>
      </main>
      <dialog ref={shortcuts} className="shortcut-dialog" aria-label="Shortcuts" onPointerDown={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
        <header><h2>Shortcuts</h2><button className="quiet" onClick={() => shortcuts.current?.close()}>Close</button></header>
        <div>
          {SHORTCUTS.map(([group, list]) => (
            <section key={group}><h3>{group}</h3>
              <dl className="shortcuts">{list.map(([what, keys]) => <div key={what}><dt>{what}</dt><dd>{isMac ? keys.replaceAll('Ctrl', '⌘') : keys}</dd></div>)}</dl></section>
          ))}
        </div>
      </dialog>
    </div>
  )
}
