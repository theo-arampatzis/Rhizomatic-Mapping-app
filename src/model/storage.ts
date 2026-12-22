import { IndexeddbPersistence } from 'y-indexeddb'
import { MapDoc } from './mapDoc'

export type SaveState = 'saved' | 'unavailable'

const ASSET_DB = 'rm-assets'
const RECENT_KEY = 'rm-recent-maps'

function openAssets(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(ASSET_DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore('assets')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('blocked'))
  })
}

let assetDb: Promise<IDBDatabase | null> | undefined
const assets = () => (assetDb ??= (async () => openAssets())().catch(() => null))

/** Open a map and connect it to this browser's storage, if the browser allows it. */
export async function openMap(id: string): Promise<{ map: MapDoc; saveState: SaveState }> {
  const map = new MapDoc()
  if (!(await assets())) return { map, saveState: 'unavailable' }
  await new IndexeddbPersistence(`rm-map-${id}`, map.doc).whenSynced
  return { map, saveState: 'saved' }
}

// --- images ----------------------------------------------------------------
// Files are kept out of the map document, which must stay small to sync quickly.
// The map stores only an asset id; phase 5 can swap this store for a server.

const urls = new Map<string, string>()

export async function putAsset(id: string, blob: Blob): Promise<void> {
  urls.set(id, URL.createObjectURL(blob))
  const db = await assets()
  if (!db) return
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('assets', 'readwrite')
    tx.objectStore('assets').put(blob, id)
    tx.oncomplete = () => resolve()
    tx.onerror = tx.onabort = () => reject(tx.error)
  })
}

export async function assetUrl(id: string): Promise<string | null> {
  const known = urls.get(id)
  if (known) return known
  const db = await assets()
  if (!db) return null
  const blob = await new Promise<Blob | undefined>((resolve) => {
    const req = db.transaction('assets').objectStore('assets').get(id)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => resolve(undefined)
  })
  if (!blob) return null
  if (!urls.has(id)) urls.set(id, URL.createObjectURL(blob))
  return urls.get(id)!
}

export const cachedAssetUrl = (id: string) => urls.get(id) ?? null

// --- maps opened in this browser --------------------------------------------

export interface RecentMap { id: string; name: string; at: number }

export function recentMaps(): RecentMap[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    // Generated test maps have their own entry in the menu.
    return Array.isArray(list) ? list.filter((m) => !String(m?.id).startsWith('test-')) : []
  } catch {
    return []
  }
}

export function rememberMap(id: string, name: string) {
  try {
    const rest = recentMaps().filter((m) => m.id !== id)
    localStorage.setItem(RECENT_KEY, JSON.stringify([{ id, name, at: Date.now() }, ...rest]))
  } catch {
    // The list is a convenience; the map itself is stored separately.
  }
}
