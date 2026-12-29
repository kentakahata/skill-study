import { createContext, useContext } from 'react'
import type { Edge, Node } from '@xyflow/react'
import type { Side } from '../lib/sides'
import type { XY } from '../lib/types'

export const DRAFT_ID = '__draft__'

export type TopicKind = 'root' | 'category' | 'topic' | 'draft'

export type TopicNodeData = {
  title: string
  kind: TopicKind
  width: number
  childCount: number
  /** Side of the parent this topic is on. */
  side: Side
  /** Side of this topic where its children are. */
  childSide: Side
  collapsed: boolean
  editing: boolean
  /** Proposed by an AI tool ("suggested": true in map.json), waiting for the user. */
  suggested: boolean
}

export type LinkEdgeData = {
  index: number
  label: string
  /** Saved curve adjustment, from layout.json. */
  bend?: XY
  suggested: boolean
  /** Left out by the active filter. */
  dimmed: boolean
}

export type TopicFlowNode = Node<TopicNodeData, 'topic'>
export type LinkFlowEdge = Edge<LinkEdgeData, 'link'>

/** Actions the custom nodes and edges call back into the map. */
export interface MapActions {
  startEditing: (id: string) => void
  commitTitle: (id: string, title: string) => void
  cancelEditing: (id: string) => void
  addChild: (id: string) => void
  requestDelete: (id: string) => void
  toggleCollapse: (id: string) => void
  setLinkLabel: (index: number, label: string) => void
  deleteLinks: (indices: number[]) => void
  /** null returns the link to its automatic curve. */
  setLinkBend: (index: number, bend: XY | null) => void
  selectLink: (edgeId: string) => void
  /** Keeps an AI suggestion (clears its "suggested" flag). */
  acceptTopic: (id: string) => void
  acceptLink: (index: number) => void
  /** Discards a suggested topic: its folder goes to .trash, like a deletion. */
  rejectTopic: (id: string) => void
}

export const MapActionsContext = createContext<MapActions | null>(null)

export function useMapActions(): MapActions {
  const ctx = useContext(MapActionsContext)
  if (!ctx) throw new Error('MapActionsContext ausente')
  return ctx
}
