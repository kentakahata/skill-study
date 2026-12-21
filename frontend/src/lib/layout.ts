import dagre from '@dagrejs/dagre'
import { ROOT_ID, type Topic, type XY } from './types'

export const NODE_HEIGHT = 40
export const ROOT_HEIGHT = 52

/** Width estimate used both by the layout and by the node itself, so they agree. */
export function nodeWidth(title: string, isRoot = false): number {
  const perChar = isRoot ? 9 : 7.4
  const padding = isRoot ? 56 : 52
  return Math.round(Math.min(Math.max(title.length * perChar + padding, isRoot ? 160 : 96), 260))
}

/**
 * Hierarchical left-to-right layout of the visible topics around the workspace node.
 * Only the hierarchy shapes the layout; free links are drawn on top of it.
 */
export function autoLayout(rootTitle: string, topics: Topic[]): Record<string, XY> {
  const g = new dagre.graphlib.Graph()
  g.setGraph({ rankdir: 'LR', nodesep: 14, ranksep: 64, marginx: 20, marginy: 20 })
  g.setDefaultEdgeLabel(() => ({}))

  g.setNode(ROOT_ID, { width: nodeWidth(rootTitle, true), height: ROOT_HEIGHT })
  for (const t of topics) {
    g.setNode(t.id, { width: nodeWidth(t.title), height: NODE_HEIGHT })
  }
  for (const t of topics) {
    g.setEdge(t.parent ?? ROOT_ID, t.id)
  }
  dagre.layout(g)

  const positions: Record<string, XY> = {}
  for (const id of g.nodes()) {
    const n = g.node(id)
    positions[id] = { x: n.x - n.width / 2, y: n.y - n.height / 2 }
  }
  return positions
}
