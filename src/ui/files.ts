import { newId, type MapDoc } from '../model/mapDoc'
import { fileKind } from '../model/examples'
import { putAsset } from '../model/storage'
import { notify } from './store'

const MB = 1024 * 1024
export const MAX_IMAGE = 20 * MB
export const MAX_MEDIA = 50 * MB

/** Attach uploaded files to an example. */
export async function addExampleFiles(map: MapDoc, exampleId: string, files: Iterable<File>) {
  for (const file of files) {
    const kind = fileKind({ mime: file.type })
    if (!kind) { notify(`“${file.name}” wasn’t added. Use images, audio, video or PDF files.`); continue }
    const max = kind === 'image' ? MAX_IMAGE : MAX_MEDIA
    if (file.size > max) { notify(`“${file.name}” is larger than ${max / MB} MB, so it wasn’t added.`); continue }
    const assetId = newId()
    try {
      await putAsset(assetId, file)
    } catch {
      notify('This browser is out of storage, so the file will be lost when you close the map.')
    }
    map.addFile(exampleId, { name: file.name, mime: file.type, assetId })
  }
}
