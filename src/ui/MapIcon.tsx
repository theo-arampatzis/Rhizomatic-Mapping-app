import { useState } from 'react'
import type { MapDoc } from '../model/mapDoc'
import { setUi, useUi } from './store'

const EMOJI = ['🌱', '🌿', '🌳', '🍄', '🌍', '🌊', '🔥', '⭐', '🌈', '☀️', '🏠', '🏫', '🏙️', '🛋️', '🍽️', '🎓', '📚', '✏️', '🎨', '🎭', '🎵', '📷', '🧩', '🧶', '🧭', '🔍', '💡', '💬', '❤️', '🤝', '👥', '🧠', '🚀', '⚙️', '📌']

/** A map's icon: the emoji chosen for it, or the standard one. */
export const MapIcon = ({ icon }: { icon?: string }) => (icon
  ? <span className="map-icon" aria-hidden>{icon}</span>
  : <svg className="map-icon logo" viewBox="0 0 28 28" aria-hidden><path d="M6 7 22 8 14 21Z" /><circle cx="6" cy="7" r="3.6" /><circle cx="22" cy="8" r="3.6" /><circle cx="14" cy="21" r="3.6" /></svg>)

export function IconPicker({ map, icon }: { map: MapDoc; icon: string }) {
  const open = useUi((s) => s.popup?.kind === 'icon')
  const [typed, setTyped] = useState('')
  const pick = (value: string) => { map.setIcon(value); setTyped(''); setUi({ popup: null }) }
  return (
    <div className="menu icon-picker" data-popup>
      <button className="icon-button" aria-label="Choose an icon for this map" title="Choose an icon for this map" aria-expanded={open}
        onClick={() => setUi({ popup: open ? null : { kind: 'icon' } })}><MapIcon icon={icon} /></button>
      {open && (
        <div className="menu-list icon-list">
          <button aria-label="Standard icon" title="Standard icon" aria-pressed={!icon} onClick={() => pick('')}><MapIcon /></button>
          {EMOJI.map((e) => <button key={e} aria-label={e} aria-pressed={icon === e} onClick={() => pick(e)}>{e}</button>)}
          <input aria-label="Another emoji" placeholder="Or paste any emoji" value={typed}
            onKeyDown={(e) => { if (e.key === 'Escape') setUi({ popup: null }) }}
            onChange={(e) => {
              setTyped(e.target.value)
              const emoji = [...new Intl.Segmenter().segment(e.target.value)].map((s) => s.segment).find((s) => /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(s))
              if (emoji) pick(emoji)
            }} />
        </div>
      )}
    </div>
  )
}
