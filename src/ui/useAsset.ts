import { useEffect, useMemo, useState } from 'react'
import { fileKind, webAddress } from '../model/examples'
import { assetUrl, cachedAssetUrl } from '../model/storage'
import type { ExampleFile } from '../model/types'

/** The address of a stored file: null while loading, false if this browser doesn't have it. */
export function useAsset(id?: string): string | null | false {
  const [state, setState] = useState<{ id?: string; url: string | null | false }>({ id, url: id ? cachedAssetUrl(id) : false })
  useEffect(() => {
    if (!id) return
    let live = true
    void assetUrl(id).then((url) => { if (live) setState({ id, url: url ?? false }) })
    return () => { live = false }
  }, [id])
  return state.id === id ? state.url : null
}

// --- web links that lead to a picture ----------------------------------------
// The address alone doesn't tell, so try to load it as one.

const checks = new Map<string, Promise<boolean>>()
const known = new Map<string, boolean>()

function isPicture(url: string): Promise<boolean> {
  let check = checks.get(url)
  if (!check) {
    check = new Promise<boolean>((resolve) => {
      const img = new Image()
      img.referrerPolicy = 'no-referrer'
      img.onload = () => resolve(img.naturalWidth > 1)
      img.onerror = () => resolve(false)
      img.src = url
    }).then((yes) => {
      known.set(url, yes)
      if (!yes) setTimeout(() => checks.delete(url), 30_000) // it may only have been offline
      return yes
    })
    checks.set(url, check)
  }
  return check
}

/** Some places the app can run in don't allow pictures from other websites at all. */
let blocked = false
if (typeof document !== 'undefined') {
  document.addEventListener('securitypolicyviolation', (e) => { if (e.effectiveDirective === 'img-src') blocked = true })
}
export const picturesBlocked = () => blocked

/** Which of an example's files can be shown as a picture: uploaded images, and links that lead to one. */
export function usePictures(files: ExampleFile[]) {
  const links = files.filter((f) => fileKind(f) === 'link').map((f) => webAddress(f.url!)).filter((u) => !!u) as string[]
  const key = links.join('\n')
  const [, redraw] = useState(0)
  useEffect(() => {
    let live = true
    for (const url of links) if (!known.has(url)) void isPicture(url).then(() => { if (live) redraw((n) => n + 1) })
    return () => { live = false }
  }, [key])
  const pictures = new Set(files.filter((f) => fileKind(f) === 'image' || (f.url && known.get(webAddress(f.url) ?? ''))).map((f) => f.id))
  const checked = links.every((u) => known.has(u))
  return useMemo(() => ({ pictures, checked }), [key, [...pictures].join(), checked, files.length])
}
