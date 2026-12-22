import { newId, type MapDoc } from '../model/mapDoc'
import { putAsset } from '../model/storage'
import type { Point } from '../model/types'
import { notify, select } from './store'

const MAX_BYTES = 20 * 1024 * 1024
const MAX_W = 220
const MAX_H = 220

function naturalSize(file: Blob): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve({ w: img.naturalWidth || MAX_W, h: img.naturalHeight || MAX_H })
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('unreadable')) }
    img.src = url
  })
}

export async function addImages(map: MapDoc, files: Iterable<File>, at: Point) {
  const added: string[] = []
  for (const file of files) {
    if (!file.type.startsWith('image/')) { notify(`“${file.name}” isn’t an image, so it wasn’t added.`); continue }
    if (file.size > MAX_BYTES) { notify(`“${file.name}” is larger than 20 MB, so it wasn’t added.`); continue }
    let size
    try {
      size = await naturalSize(file)
    } catch {
      notify(`“${file.name}” can’t be opened by this browser. Try a JPEG or PNG.`)
      continue
    }
    const assetId = newId()
    try {
      await putAsset(assetId, file)
    } catch {
      notify('This browser is out of storage, so the image will be lost when you close the map.')
    }
    const k = Math.min(1, MAX_W / size.w, MAX_H / size.h)
    const step = added.length * 28
    added.push(map.addNode({
      type: 'image', assetId, x: at.x + step, y: at.y + step,
      w: Math.max(24, Math.round(size.w * k)), h: Math.max(24, Math.round(size.h * k)),
    }))
  }
  if (added.length) select(added)
}
