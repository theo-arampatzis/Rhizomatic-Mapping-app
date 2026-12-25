import { useEffect, useState, useSyncExternalStore } from 'react'
import { testMap } from '../dev/testMap'
import { resetRouting } from '../geometry/routing'
import { resetTextLayout } from '../geometry/text'
import { NO_FILTERS } from '../model/filters'
import { MapDoc, newId } from '../model/mapDoc'
import { openMap, rememberMap, type SaveState } from '../model/storage'
import { Board } from './Board'
import { Home } from './Home'
import { Panels } from './Panels'
import { useDismissPopup } from './popups'
import { GhostView, Sidebar } from './Sidebar'
import { NO_GESTURE, rememberPersonal, restorePersonal, select, setUi, useUi } from './store'
import { TopBar } from './TopBar'
import { Viewer } from './Viewer'
import { useShortcuts } from './useShortcuts'

const TEST_ID = 'test-600-panels'
const idFromAddress = () => location.hash.match(/^#m-([a-z0-9-]+)$/)?.[1]

export function App() {
  /** The open map, or null for the home screen. */
  const [mapId, setMapId] = useState(() => idFromAddress() ?? null)
  const [opened, setOpened] = useState<{ id: string; map: MapDoc; saveState: SaveState } | null>(null)

  useEffect(() => {
    const onHash = () => setMapId(idFromAddress() ?? null)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const go = (id: string | null) => {
    // Some embedded previews refuse address changes; the app still works without them.
    try { location.hash = id ? `m-${id}` : 'home' } catch { /* ignore */ }
    setMapId(id)
  }

  useEffect(() => {
    if (!mapId) return
    let live = true, close: (() => Promise<void>) | undefined
    void openMap(mapId).then((o) => {
      if (!live) return void o.close()
      close = o.close
      if (mapId === TEST_ID && !o.map.getSnapshot().nodes.size) {
        o.map.load('600-node test map', testMap())
      }
      select([])
      restorePersonal(mapId)
      setUi({ editing: null, tool: 'select', popup: null, viewer: null, cropping: null, ghost: null, filters: NO_FILTERS, ...NO_GESTURE })
      setOpened({ id: mapId, ...o })
    })
    return () => { live = false; setOpened(null); void close?.() }
  }, [mapId])

  // Text sizes depend on the font, so measure again whenever part of it arrives.
  useEffect(() => {
    const remeasure = () => { resetTextLayout(); resetRouting(); setUi({ fontEpoch: useUi.getState().fontEpoch + 1 }) }
    document.fonts.addEventListener('loadingdone', remeasure)
    void Promise.all(["17px 'Inter Variable'", "italic 17px 'Inter Variable'", "700 17px 'Inter Variable'"].map((f) => document.fonts.load(f))).then(remeasure)
    return () => document.fonts.removeEventListener('loadingdone', remeasure)
  }, [])

  if (!mapId) return <Home onOpen={go} onNew={() => go(newId())} onTestMap={() => go(TEST_ID)} />
  if (opened?.id !== mapId) return null
  return <Editor key={opened.id} mapId={opened.id} map={opened.map} saveState={opened.saveState} onHome={() => go(null)} />
}

function Editor({ map, mapId, saveState, onHome }: { map: MapDoc; mapId: string; saveState: SaveState; onHome: () => void }) {
  const snap = useSyncExternalStore(map.subscribe, map.getSnapshot)
  const notice = useUi((s) => s.notice)
  const paneOpen = useUi((s) => s.paneOpen)
  useShortcuts(map)
  useDismissPopup()
  useEffect(() => rememberPersonal(mapId), [mapId])
  const worthListing = snap.nodes.size > 0 || !!snap.name || !!snap.icon
  useEffect(() => { if (worthListing) rememberMap(mapId, snap.name, snap.icon) }, [mapId, snap.name, snap.icon, worthListing])
  return (
    <div className={paneOpen ? 'app' : 'app no-pane'}>
      <TopBar map={map} snap={snap} saveState={saveState} onHome={onHome} />
      <Sidebar map={map} snap={snap} />
      <Board map={map} snap={snap} />
      <Panels map={map} snap={snap} />
      <GhostView />
      <Viewer snap={snap} />
      <div className="notice" role="status">{notice && <span>{notice}</span>}</div>
    </div>
  )
}
