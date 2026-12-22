import { useEffect, useState } from 'react'
import { assetUrl, cachedAssetUrl } from '../model/storage'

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
