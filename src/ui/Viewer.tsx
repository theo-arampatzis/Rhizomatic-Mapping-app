import { useEffect, useRef } from 'react'
import { exampleName, fileKind, filesOf, webAddress } from '../model/examples'
import type { Snapshot } from '../model/mapDoc'
import type { ExampleFile } from '../model/types'
import { setUi, useUi } from './store'
import { useAsset, usePictures } from './useAsset'

function Content({ file, picture }: { file: ExampleFile; picture: boolean }) {
  const kind = fileKind(file)
  const url = useAsset(file.assetId)
  if (kind === 'link') {
    // Checked again here, because the map's data may come from someone else.
    const address = webAddress(file.url!)
    if (picture && address) {
      return (
        <div className="pdf">
          <img src={address} alt={file.name} referrerPolicy="no-referrer" />
          <a href={address} target="_blank" rel="noopener noreferrer">Open in a new tab</a>
        </div>
      )
    }
    return <div className="open-elsewhere"><p>{file.url}</p>{address && <a href={address} target="_blank" rel="noopener noreferrer">Open the page</a>}</div>
  }
  if (url === null) return <p>Loading…</p>
  if (url === false || !kind) return <p>This file isn’t in this browser. It’s only stored where it was uploaded.</p>
  if (kind === 'image') return <img src={url} alt={file.name} />
  if (kind === 'video') return <video src={url} controls autoPlay />
  if (kind === 'audio') return <audio src={url} controls autoPlay />
  return (
    <div className="pdf">
      <iframe src={url} title={file.name} />
      <a href={url} target="_blank" rel="noopener noreferrer">Open in a new tab</a>
    </div>
  )
}

/** Shows an example's files, large. */
export function Viewer({ snap }: { snap: Snapshot }) {
  const viewer = useUi((s) => s.viewer)
  const dialog = useRef<HTMLDialogElement>(null)
  const example = viewer && snap.examples.get(viewer.exampleId)
  const files = example ? filesOf(snap, example.id) : []
  const { pictures } = usePictures(files)
  const at = files.findIndex((f) => f.id === viewer?.fileId)
  const shown = at >= 0
  useEffect(() => { if (shown && !dialog.current?.open) dialog.current?.showModal() }, [shown])
  if (!example || !shown) return null
  const go = (step: number) => setUi({ viewer: { exampleId: example.id, fileId: files[(at + step + files.length) % files.length].id } })
  return (
    <dialog ref={dialog} className="viewer" aria-label={exampleName(snap, example)} onClose={() => setUi({ viewer: null })}
      onPointerDown={(e) => { if (e.target === e.currentTarget) setUi({ viewer: null }) }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (files.length < 2 || (e.target as Element).closest('video, audio')) return
        if (e.key === 'ArrowRight') go(1)
        if (e.key === 'ArrowLeft') go(-1)
      }}>
      <header>
        <div><strong>{exampleName(snap, example)}</strong><small>{files[at].name}</small></div>
        {files.length > 1 && <><button aria-label="Previous file" onClick={() => go(-1)}>‹</button><span>{at + 1} of {files.length}</span><button aria-label="Next file" onClick={() => go(1)}>›</button></>}
        <button onClick={() => setUi({ viewer: null })}>Close</button>
      </header>
      <div className="viewer-body"><Content key={files[at].id} file={files[at]} picture={pictures.has(files[at].id)} /></div>
    </dialog>
  )
}
