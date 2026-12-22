import type { LinkData, NodeData } from '../model/types'

const WORDS = ['Table', 'Students', 'Love', 'Rituals', 'Shared apartment', 'Kitchen', 'Borrowing', 'Silence', 'Repair',
  'Hosting a dinner', 'Doorway', 'Neighbours', 'Laundry day', 'Trust', 'Leaving a note', 'Plants', 'Privacy',
  'Waiting', 'Cooking together', 'House rules', 'Play', 'Memory', 'Noise', 'Light', 'Moving out']

/** A repeatable large map at the specified maximum size, for checking performance. */
export function testMap(count = 600): { nodes: NodeData[]; links: LinkData[] } {
  let seed = 7
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
  const cols = Math.ceil(Math.sqrt(count * 0.75))
  const nodes = Array.from({ length: count }, (_, i): NodeData => ({
    id: `t${i}`,
    type: rnd() < 0.2 ? 'thought' : 'rectangle',
    x: (i % cols) * 330 + rnd() * 110,
    y: Math.floor(i / cols) * 190 + rnd() * 80,
    z: i,
    text: `${WORDS[Math.floor(rnd() * WORDS.length)]} ${i + 1}`,
  }))
  const links: LinkData[] = []
  for (let i = 0; i < count * 1.3; i++) {
    const a = Math.floor(rnd() * count)
    const near = [1, -1, cols, -cols, cols + 1, cols - 1][Math.floor(rnd() * 6)]
    const b = rnd() < 0.96 ? a + near : Math.floor(rnd() * count)
    if (b < 0 || b >= count || a === b) continue
    links.push({ id: `l${i}`, from: { kind: 'node', id: `t${a}` }, to: { kind: 'node', id: `t${b}` }, z: count + i })
  }
  return { nodes, links }
}
