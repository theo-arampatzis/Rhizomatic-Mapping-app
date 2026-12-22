import type { Category, Example, LinkData, LinkType, Marker, NodeData, Panel, Placement, Proposition, Sticker } from '../model/types'

const WORDS = ['Table', 'Students', 'Love', 'Rituals', 'Shared apartment', 'Kitchen', 'Borrowing', 'Silence', 'Repair',
  'Hosting a dinner', 'Doorway', 'Neighbours', 'Laundry day', 'Trust', 'Leaving a note', 'Plants', 'Privacy',
  'Waiting', 'Cooking together', 'House rules', 'Play', 'Memory', 'Noise', 'Light', 'Moving out']

const CATEGORIES: Category[] = [
  { id: 'c0', name: 'Concepts', color: 'blue', z: 0 }, { id: 'c1', name: 'Actions', color: 'green', z: 1 },
  { id: 'c2', name: 'People', color: 'pink', z: 2 }, { id: 'c3', name: 'Objects', color: 'yellow', z: 3 },
  { id: 'c4', name: 'Places', color: 'sand', z: 4 },
]
const LINK_TYPES: LinkType[] = [
  { id: 'y0', meaning: 'leads to', color: 'black', width: 1.75, style: 'solid', arrows: 'forward', z: 0 },
  { id: 'y1', meaning: 'contradicts', color: 'red', width: 1.75, style: 'dashed', arrows: 'none', z: 1 },
  { id: 'y2', meaning: 'associated with', color: 'blue', width: 1.75, style: 'dashed', arrows: 'forward', z: 2 },
]

/** A repeatable large map at the specified maximum size, for checking performance. */
export function testMap(count = 600) {
  let seed = 7
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
  const pick = <T,>(list: T[]) => list[Math.floor(rnd() * list.length)]
  const cols = Math.ceil(Math.sqrt(count * 0.75))
  const nodes = Array.from({ length: count }, (_, i): NodeData => ({
    id: `t${i}`,
    type: rnd() < 0.2 ? 'thought' : 'rectangle',
    x: (i % cols) * 330 + rnd() * 110,
    y: Math.floor(i / cols) * 190 + rnd() * 80,
    z: i,
    text: `${pick(WORDS)} ${i + 1}`,
    categories: [...new Set(Array.from({ length: Math.floor(rnd() * 3) }, () => pick(CATEGORIES).id))],
  }))
  const links: LinkData[] = []
  for (let i = 0; i < count * 1.3; i++) {
    const a = Math.floor(rnd() * count)
    const near = pick([1, -1, cols, -cols, cols + 1, cols - 1])
    const b = rnd() < 0.96 ? a + near : Math.floor(rnd() * count)
    if (b < 0 || b >= count || a === b) continue
    links.push({
      id: `l${i}`, from: { kind: 'node', id: `t${a}` }, to: { kind: 'node', id: `t${b}` }, z: count + i,
      typeId: rnd() < 0.7 ? pick(LINK_TYPES).id : undefined, label: rnd() < 0.08 ? 'because' : undefined,
    })
  }
  const stickers = Array.from({ length: 30 }, (_, i): Sticker => ({
    id: `s${i}`, kind: i % 2 ? 'star' : 'question', on: { kind: 'node', id: `t${i * 19}` }, z: count * 3 + i,
    pin: { side: 'top', t: 0.95 }, text: i % 2 ? undefined : `Is this still true for ${WORDS[i % WORDS.length].toLowerCase()}?`,
  }))
  const panels: Panel[] = [
    { id: 'p0', kind: 'analysis', name: 'Tables', color: 'blue', z: 0 },
    { id: 'p1', kind: 'ideation', name: 'Research questions', color: 'purple', z: 1 },
  ]
  const examples = ['Small table', 'Improvised table', 'Cube table', 'Rope table'].map((name, i): Example =>
    ({ id: `e${i}`, panelId: 'p0', name, symbol: 'ABCD'[i], z: i }))
  const markers = Array.from({ length: 8 }, (_, i): Marker => ({ id: `m${i}`, panelId: 'p1', number: i + 1, order: i, z: i }))
  const propositions = markers.map((m, i): Proposition => ({ id: `r${i}`, markerId: m.id, text: `What would ${WORDS[i].toLowerCase()} look like here?`, z: i }))
  const placements: Placement[] = []
  for (let i = 0; i < 160; i++) {
    const ownerId = i % 2 ? `e${i % 4}` : `m${(i / 2) % 8}`, id = `t${Math.floor(rnd() * count)}`
    placements.push({ id: `${ownerId}@${id}`, ownerId, on: { kind: 'node', id }, order: i, z: i })
  }
  return { nodes, links, stickers, categories: CATEGORIES, linkTypes: LINK_TYPES, panels, examples, markers, propositions, placements }
}
