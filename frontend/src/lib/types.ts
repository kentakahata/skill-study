// Mirrors knowledge/workspaces/<id>/map.json and layout.json.
// Objects are always copied with spread so unknown fields written by
// people or AI tools survive a save.

export interface Topic {
  id: string
  title: string
  parent?: string
  [extra: string]: unknown
}

export interface Link {
  from: string
  /** A topic ID, or "<workspace>:<topic>" for another workspace. */
  to: string
  label?: string
  [extra: string]: unknown
}

export interface KnowledgeMap {
  version: 1
  name: string
  topics: Topic[]
  links: Link[]
  [extra: string]: unknown
}

export type LayoutMode = 'auto' | 'free'

export interface XY {
  x: number
  y: number
}

export interface Layout {
  mode: LayoutMode
  positions: Record<string, XY>
  collapsed: string[]
  /** Manual curve of a link, keyed by linkKey(); offset from its automatic midpoint. */
  linkBends?: Record<string, XY>
  [extra: string]: unknown
}

/** Stable key of a link in layout.json: "<from>-><to>". */
export const linkKey = (l: { from: string; to: string }) => `${l.from}->${l.to}`

export interface WorkspaceInfo {
  id: string
  name: string
}

/** Key used in layout.positions for the central node that represents the workspace. */
export const ROOT_ID = '_workspace'
