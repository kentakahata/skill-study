import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MarkerType,
  Panel,
  ReactFlow,
  SelectionMode,
  useReactFlow,
  type Connection,
  type Edge,
  type IsValidConnection,
  type OnConnectEnd,
  type OnEdgesChange,
  type OnNodeDrag,
  type OnNodesChange,
} from '@xyflow/react'
import { AlertTriangle, Hand, Maximize2, MousePointer2, Sparkles } from 'lucide-react'
import { api, type TopicFileName, type TopicSummary } from '../lib/api'
import { useFileEvents } from '../lib/events'
import { matchingTopics, type FilterId } from '../lib/filters'
import { uniqueId } from '../lib/ids'
import { autoLayout, nodeWidth } from '../lib/layout'
import type { Focus } from '../lib/navigation'
import { childSpot, mainSide, sideOf, topicBox, type Box, type Side } from '../lib/sides'
import { linkKey, ROOT_ID, type KnowledgeMap, type Layout, type LayoutMode, type Link, type Topic, type XY } from '../lib/types'
import { useWorkspace } from '../lib/useWorkspace'
import { Button, Dialog } from './Dialog'
import { LinkEdge } from './LinkEdge'
import { DRAFT_ID, MapActionsContext, type MapActions, type TopicFlowNode } from './mapContext'
import { MapFilters } from './MapFilters'
import { TopicNode } from './TopicNode'
import { TreeEdge } from './TreeEdge'
import { TopicPanel, type RelatedTopic, type TopicRef } from './panel/TopicPanel'

const nodeTypes = { topic: TopicNode }
const edgeTypes = { link: LinkEdge, tree: TreeEdge }

// Extra room on the right for link arcs and at the top for the title panel.
const FIT_PADDING = { top: '70px', right: '120px', bottom: '50px', left: '40px' } as const
const TREE_EDGE_STYLE = { stroke: '#cbd5e1', strokeWidth: 1.5 }
const LINK_MARKER = { type: MarkerType.ArrowClosed, color: '#60a5fa', width: 16, height: 16 }

const TAB_KEY = 'skillstudy.panelTab'
const TOOL_KEY = 'skillstudy.mapTool'

/** What dragging the empty map does: move the map, or select the topics in an area. */
type Tool = 'hand' | 'select'

interface Props {
  workspaceId: string
  /** Topic to show, when navigation starts outside the map (search, Back…). */
  focus: Focus | null
  /** The user opened a topic on the map, or closed the panel (null). */
  onVisit: (topic: string | null) => void
  onOpen: (workspace: string, topic: string) => void
  canGoBack: boolean
  canGoForward: boolean
  onError: (msg: string) => void
}

export function MapView(props: Props) {
  const { workspaceId, onError } = props
  const ws = useWorkspace(workspaceId, onError)
  if (ws.loadError) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-sm text-slate-500">
        <div>
          <p className="mb-1 font-medium text-slate-700">Não foi possível abrir este espaço</p>
          <p className="mb-4">{ws.loadError}</p>
          <Button onClick={ws.reload}>Tentar novamente</Button>
        </div>
      </div>
    )
  }
  if (!ws.map || !ws.layout) return null
  return (
    <MapCanvas
      {...props}
      map={ws.map}
      layout={ws.layout}
      updateMap={ws.updateMap}
      updateLayout={ws.updateLayout}
      syncError={ws.syncError}
    />
  )
}

interface CanvasProps extends Props {
  syncError: string | null
  map: KnowledgeMap
  layout: Layout
  updateMap: (change: (m: KnowledgeMap) => KnowledgeMap) => Promise<boolean>
  updateLayout: (change: (l: Layout) => Layout) => void
}

interface Draft {
  parent?: string
  position: XY
  side: Side
}

const DRAFT_TITLE = 'Novo tópico'

/** A topic being dragged and what goes along with it, as they were when the drag started. */
interface DragGroup {
  id: string
  start: XY
  below: Map<string, XY>
}

function withParent(t: Topic, parent: string | undefined): Topic {
  const { parent: _old, ...rest } = t
  return parent ? { ...rest, parent } : rest
}

function withLabel(l: Link, label: string): Link {
  const { label: _old, ...rest } = l
  return label ? { ...rest, label } : rest
}

function withoutBends(l: Layout, keys: string[]): Layout {
  if (!l.linkBends || !keys.some((k) => k in l.linkBends!)) return l
  const linkBends = { ...l.linkBends }
  for (const k of keys) delete linkBends[k]
  return { ...l, linkBends }
}

const round = (p: XY): XY => ({ x: Math.round(p.x), y: Math.round(p.y) })

function withoutSuggested<T extends Topic | Link>(item: T): T {
  if (!item.suggested) return item
  const { suggested: _s, ...rest } = item
  return rest as T
}

function MapCanvas(props: CanvasProps) {
  const { workspaceId, map, layout, updateMap, updateLayout, syncError, focus, onVisit, onOpen, onError } = props
  const rf = useReactFlow<TopicFlowNode, Edge>()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [toDelete, setToDelete] = useState<Topic | null>(null)

  // Latest values for callbacks that must stay stable (nodes are memoized).
  const mapRef = useRef(map)
  const layoutRef = useRef(layout)
  const draftRef = useRef(draft)
  const editingRef = useRef(editingId)
  const deleteOpenRef = useRef(false)
  mapRef.current = map
  layoutRef.current = layout
  draftRef.current = draft
  deleteOpenRef.current = toDelete !== null
  const selectNext = useRef<string | null>(map.topics.length === 0 ? ROOT_ID : null)

  const setEditing = useCallback((id: string | null) => {
    editingRef.current = id
    setEditingId(id)
  }, [])

  // ---- Derived structure ---------------------------------------------------

  const topicsById = useMemo(() => new Map(map.topics.map((t) => [t.id, t])), [map.topics])
  const collapsed = useMemo(() => new Set(layout.collapsed), [layout.collapsed])

  const childCount = useMemo(() => {
    const count = new Map<string, number>()
    for (const t of map.topics) {
      const key = t.parent ?? ROOT_ID
      count.set(key, (count.get(key) ?? 0) + 1)
    }
    return count
  }, [map.topics])

  // Topics whose ancestors are all expanded, plus the draft being created.
  const visibleTopics = useMemo(() => {
    const isHidden = (t: Topic) => {
      const seen = new Set<string>()
      for (let p = t.parent; p && !seen.has(p); p = topicsById.get(p)?.parent) {
        if (collapsed.has(p)) return true
        seen.add(p)
      }
      return false
    }
    const visible = map.topics.filter((t) => !isHidden(t))
    return draft ? [...visible, { id: DRAFT_ID, title: DRAFT_TITLE, parent: draft.parent }] : visible
  }, [map.topics, topicsById, collapsed, draft])

  // ---- Filters ---------------------------------------------------------------

  const [filter, setFilter] = useState<FilterId | null>(null)
  const [showLinks, setShowLinks] = useState(true)
  const [summary, setSummary] = useState<Record<string, TopicSummary> | null>(null)
  const [panelTopicId, setPanelTopicId] = useState<string | null>(null)

  const loadSummary = useCallback(() => {
    api.summary(workspaceId).then(setSummary, () => {}) // on failure the last one stays
  }, [workspaceId])
  // Moving to another topic refreshes it: the previous one may have been edited.
  useEffect(() => {
    if (!filter) return
    loadSummary()
    const later = window.setTimeout(loadSummary, 1000) // after that topic's last autosave
    return () => window.clearTimeout(later)
  }, [filter, panelTopicId, map.topics, loadSummary])
  useFileEvents((events) => {
    if (filter && events.some((e) => e.type === 'resync' || (e.type === 'file' && e.workspace === workspaceId))) loadSummary()
  })

  const matching = useMemo(() => (filter && summary ? matchingTopics(filter, map, summary) : null), [filter, map, summary])

  /** Topics on screen that stay highlighted: matches, or collapsed topics hiding one. */
  const highlighted = useMemo(() => {
    if (!matching) return null
    const out = new Set(matching)
    for (const id of matching) {
      const seen = new Set<string>()
      for (let p = topicsById.get(id)?.parent; p && !seen.has(p); p = topicsById.get(p)?.parent) {
        seen.add(p)
        if (collapsed.has(p)) out.add(p)
      }
    }
    return out
  }, [matching, topicsById, collapsed])

  const autoPositions = useMemo(() => autoLayout(map.name, visibleTopics), [map.name, visibleTopics])

  const builtNodes = useMemo<TopicFlowNode[]>(() => {
    // In free mode, topics without a saved position (for example, added by an
    // AI tool) are placed next to their siblings, or in the closest free spot
    // above or below if that one is taken.
    const placed = new Map<string, XY>()
    const titleOf = (id: string) => (id === ROOT_ID ? map.name : (topicsById.get(id)?.title ?? DRAFT_TITLE))
    const boxAt = (id: string, p: XY): Box => topicBox(p, titleOf(id), id === ROOT_ID)
    const freeY = (id: string, x: number, wanted: number): number => {
      const width = nodeWidth(topicsById.get(id)?.title ?? '')
      const taken = map.topics.flatMap((t) => {
        const p = t.id === id ? undefined : (layout.positions[t.id] ?? placed.get(t.id))
        return p && p.x < x + width + 10 && x < p.x + nodeWidth(t.title) + 10 ? [p.y] : []
      })
      const isFree = (y: number) => taken.every((t) => Math.abs(t - y) >= 46)
      const options = [wanted, ...taken.flatMap((t) => [t - 52, t + 52])].filter(isFree)
      return options.reduce((a, b) => (Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a), options[0] ?? wanted)
    }
    const positionOf = (id: string): XY => {
      if (layout.mode !== 'free') return autoPositions[id] ?? { x: 0, y: 0 }
      if (id === DRAFT_ID && draft) return draft.position
      const saved = layout.positions[id]
      if (saved) return saved
      const known = placed.get(id)
      if (known) return known
      const topic = topicsById.get(id)
      if (!topic) return autoPositions[id] ?? { x: 0, y: 0 }
      const parentId = topic.parent ?? ROOT_ID
      placed.set(id, { x: 0, y: 0 }) // guards against cycles while resolving
      const parent = boxAt(parentId, positionOf(parentId))
      const siblings = map.topics.flatMap((t) => {
        if (t.id === id || (t.parent ?? ROOT_ID) !== parentId) return []
        const at = layout.positions[t.id] ?? placed.get(t.id)
        return at ? [boxAt(t.id, at)] : []
      })
      const spot = childSpot(parent, sideOfTopic(parentId), siblings, nodeWidth(topic.title))
      const p = { x: spot.x, y: freeY(id, spot.x, spot.y) }
      placed.set(id, p)
      return p
    }
    /** Side of its parent a topic is on; the direction its branch grows. */
    function sideOfTopic(id: string): Side {
      const parentId = id === ROOT_ID ? null : id === DRAFT_ID ? (draft?.parent ?? ROOT_ID) : (topicsById.get(id)?.parent ?? ROOT_ID)
      return parentId === null ? 'right' : sideOf(boxAt(parentId, positionOf(parentId)), boxAt(id, positionOf(id)))
    }
    const childBoxes = new Map<string, Box[]>()
    for (const t of map.topics) {
      // Topics hidden by a collapsed parent have no place in automatic mode.
      if (layout.mode === 'auto' && !autoPositions[t.id]) continue
      const parentId = t.parent ?? ROOT_ID
      childBoxes.set(parentId, [...(childBoxes.get(parentId) ?? []), boxAt(t.id, positionOf(t.id))])
    }
    const root: TopicFlowNode = {
      id: ROOT_ID,
      type: 'topic',
      position: positionOf(ROOT_ID),
      deletable: false,
      data: {
        title: map.name,
        kind: 'root',
        width: nodeWidth(map.name, true),
        childCount: 0,
        side: 'right',
        childSide: 'right',
        collapsed: false,
        editing: false,
        suggested: false,
      },
    }
    const topics = visibleTopics.map<TopicFlowNode>((t) => {
      const isDraft = t.id === DRAFT_ID
      return {
        id: t.id,
        type: 'topic',
        position: positionOf(t.id),
        deletable: false,
        draggable: !isDraft,
        className: highlighted && !isDraft && !highlighted.has(t.id) ? 'dimmed' : undefined,
        data: {
          title: isDraft ? '' : t.title,
          kind: isDraft ? 'draft' : t.parent ? 'topic' : 'category',
          width: nodeWidth(t.title),
          childCount: childCount.get(t.id) ?? 0,
          side: sideOfTopic(t.id),
          childSide: mainSide(boxAt(t.id, positionOf(t.id)), childBoxes.get(t.id) ?? []) ?? sideOfTopic(t.id),
          collapsed: collapsed.has(t.id),
          editing: editingId === t.id,
          suggested: t.suggested === true,
        },
      }
    })
    return [root, ...topics]
  }, [map.name, map.topics, topicsById, visibleTopics, layout.mode, layout.positions, autoPositions, draft, childCount, collapsed, editingId, highlighted])

  const builtEdges = useMemo<Edge[]>(() => {
    const visible = new Set(visibleTopics.map((t) => t.id))
    visible.add(ROOT_ID)
    const tree: Edge[] = visibleTopics.map((t) => ({
      id: `tree:${t.id}`,
      type: 'tree',
      source: t.parent ?? ROOT_ID,
      target: t.id,
      selectable: false,
      deletable: false,
      focusable: false,
      style: highlighted ? { ...TREE_EDGE_STYLE, opacity: 0.4 } : TREE_EDGE_STYLE,
    }))
    if (!showLinks) return tree
    // Links to other workspaces ("ws:topic") have no node here and are not drawn yet.
    const links: Edge[] = map.links.flatMap((l, index) =>
      visible.has(l.from) && visible.has(l.to)
        ? [{
            id: `link:${index}:${l.from}:${l.to}`,
            type: 'link',
            source: l.from,
            target: l.to,
            markerEnd: LINK_MARKER,
            data: {
              index,
              label: l.label ?? '',
              bend: layout.linkBends?.[linkKey(l)],
              suggested: l.suggested === true,
              dimmed:
                highlighted !== null &&
                (filter === 'suggested' ? l.suggested !== true : !(highlighted.has(l.from) && highlighted.has(l.to))),
            },
          }]
        : [],
    )
    return [...tree, ...links]
  }, [visibleTopics, map.links, layout.linkBends, highlighted, filter, showLinks])

  // ---- React Flow state (keeps selection and in-progress drags) ------------

  const [nodes, setNodes] = useState<TopicFlowNode[]>(builtNodes)
  const [edges, setEdges] = useState<Edge[]>(builtEdges)

  useEffect(() => {
    // A topic inside a collapsed one is only built after the layout expands it.
    const forced = builtNodes.some((n) => n.id === selectNext.current) ? selectNext.current : null
    if (forced) selectNext.current = null
    setNodes((prev) => {
      const selected = forced ? new Set([forced]) : new Set(prev.filter((n) => n.selected).map((n) => n.id))
      return builtNodes.map((n) => (selected.has(n.id) ? { ...n, selected: true } : n))
    })
  }, [builtNodes])

  useEffect(() => {
    setEdges((prev) => {
      const selected = new Set(prev.filter((e) => e.selected).map((e) => e.id))
      return builtEdges.map((e) => (selected.has(e.id) ? { ...e, selected: true } : e))
    })
  }, [builtEdges])

  const onNodesChange = useCallback<OnNodesChange<TopicFlowNode>>((changes) => setNodes((n) => changes.applyTo(n)), [])

  // The side panel follows the selected topic and stays open on the last one
  // (clicking the empty map does not close it; its X button does).
  const [tool, setTool] = useState<Tool>(() => (localStorage.getItem(TOOL_KEY) === 'select' ? 'select' : 'hand'))
  useEffect(() => localStorage.setItem(TOOL_KEY, tool), [tool])
  // Set while topics are being gathered (area or Ctrl+click), which does not open the panel.
  const gathering = useRef(false)
  const selectedCount = nodes.reduce((n, node) => (node.selected ? n + 1 : n), 0)

  const onVisitRef = useRef(onVisit)
  onVisitRef.current = onVisit
  useEffect(() => {
    const selected = nodes.filter((n) => n.selected)
    const only = selected.length === 1 && !gathering.current ? selected[0] : undefined
    if (only && (only.data.kind === 'topic' || only.data.kind === 'category')) {
      setPanelTopicId(only.id)
      onVisitRef.current(only.id)
    }
  }, [nodes])

  const [tab, setTab] = useState<TopicFileName>(() => (localStorage.getItem(TAB_KEY) as TopicFileName) || 'content')
  useEffect(() => localStorage.setItem(TAB_KEY, tab), [tab])

  // Show the topic asked for by the search, Back/Forward or a link in the panel:
  // expand what hides it, select it, open its panel and bring it into view.
  useEffect(() => {
    if (!focus) return
    const id = focus.topic
    const topics = new Map(mapRef.current.topics.map((t) => [t.id, t]))
    if (id !== null && !topics.has(id)) return // deleted since then
    if (focus.tab) setTab(focus.tab)
    setPanelTopicId(id)
    setNodes((ns) => ns.map((n) => (!!n.selected === (n.id === id) ? n : { ...n, selected: n.id === id })))
    setEdges((es) => es.map((e) => (e.selected ? { ...e, selected: false } : e)))
    if (id === null) return

    const ancestors = new Set<string>()
    for (let p = topics.get(id)?.parent; p && !ancestors.has(p); p = topics.get(p)?.parent) ancestors.add(p)
    if (layoutRef.current.collapsed.some((c) => ancestors.has(c))) {
      selectNext.current = id
      updateLayout((l) => ({ ...l, collapsed: l.collapsed.filter((c) => !ancestors.has(c)) }))
    }
    // The node may still have to be built and measured, and the panel to open.
    let tries = 0
    let timer = window.setTimeout(function center() {
      const node = rf.getNode(id)
      if (node?.measured?.width) {
        const { x, y } = node.position
        rf.setCenter(x + node.measured.width / 2, y + (node.measured.height ?? 40) / 2, {
          zoom: Math.max(rf.getZoom(), 0.8),
          duration: 400,
        })
      } else if (++tries < 40) timer = window.setTimeout(center, 50)
    }, 150)
    return () => window.clearTimeout(timer)
  }, [focus, rf, updateLayout])

  const openTopic = (ref: string) => {
    const [ws, topic] = ref.includes(':') ? ref.split(':') : [workspaceId, ref]
    onOpen(ws, topic)
  }
  const onEdgesChange = useCallback<OnEdgesChange<Edge>>((changes) => {
    // An area selects topics only. Links selected along would be erased by the Delete key.
    const topicsOnly = gathering.current
    setEdges((es) => {
      const next = changes.applyTo(es)
      return topicsOnly ? next.map((e) => (e.selected ? { ...e, selected: false } : e)) : next
    })
  }, [])

  // ---- Actions ---------------------------------------------------------------

  const actions = useMemo<MapActions>(
    () => ({
      startEditing: (id) => {
        if (id !== ROOT_ID && !editingRef.current) setEditing(id)
      },

      cancelEditing: (id) => {
        if (editingRef.current !== id) return
        setEditing(null)
        if (id === DRAFT_ID) setDraft(null)
      },

      commitTitle: (id, raw) => {
        if (editingRef.current !== id) return // Enter and blur both commit; act once
        setEditing(null)
        const title = raw.trim()

        if (id === DRAFT_ID) {
          const d = draftRef.current
          setDraft(null)
          if (!title || !d) return
          const newId = uniqueId(title, new Set(mapRef.current.topics.map((t) => t.id)))
          const topic: Topic = d.parent ? { id: newId, title, parent: d.parent } : { id: newId, title }
          selectNext.current = newId
          updateMap((m) => ({ ...m, topics: [...m.topics, topic] }))
          if (layoutRef.current.mode === 'free') {
            // On the left, the edge that faces the parent stays where it was.
            const shift = d.side === 'left' ? nodeWidth(DRAFT_TITLE) - nodeWidth(title) : 0
            const position = round({ x: d.position.x + shift, y: d.position.y })
            updateLayout((l) => ({ ...l, positions: { ...l.positions, [newId]: position } }))
          }
          return
        }

        const current = mapRef.current.topics.find((t) => t.id === id)
        if (!title || !current || current.title === title) return
        updateMap((m) => ({ ...m, topics: m.topics.map((t) => (t.id === id ? { ...t, title } : t)) }))
        const saved = layoutRef.current.positions[id]
        if (saved && layoutRef.current.mode === 'free' && rf.getNode(id)?.data.side === 'left') {
          const position = { x: saved.x + nodeWidth(current.title) - nodeWidth(title), y: saved.y }
          updateLayout((l) => ({ ...l, positions: { ...l.positions, [id]: position } }))
        }
      },

      addChild: (id) => {
        if (editingRef.current) return
        const parent = id === ROOT_ID ? undefined : id
        if (parent && layoutRef.current.collapsed.includes(parent)) {
          updateLayout((l) => ({ ...l, collapsed: l.collapsed.filter((c) => c !== parent) }))
        }
        let position: XY = { x: 0, y: 0 }
        let side: Side = 'right'
        const parentNode = rf.getNode(id)
        if (layoutRef.current.mode === 'free' && parentNode) {
          const boxOf = (n: TopicFlowNode): Box => topicBox(n.position, n.data.title, n.id === ROOT_ID)
          const siblings = mapRef.current.topics
            .filter((t) => t.parent === parent)
            .map((t) => rf.getNode(t.id))
            .filter((n) => n !== undefined)
            .map(boxOf)
          const spot = childSpot(boxOf(parentNode), parentNode.data.side, siblings, nodeWidth(DRAFT_TITLE))
          position = { x: spot.x, y: spot.y }
          side = spot.side
        }
        setNodes((ns) => ns.map((n) => (n.selected ? { ...n, selected: false } : n)))
        setDraft({ parent, position, side })
        setEditing(DRAFT_ID)
      },

      requestDelete: (id) => {
        if (id === ROOT_ID || editingRef.current) return
        const topic = mapRef.current.topics.find((t) => t.id === id)
        if (topic) setToDelete(topic)
      },

      toggleCollapse: (id) =>
        updateLayout((l) => ({
          ...l,
          collapsed: l.collapsed.includes(id) ? l.collapsed.filter((c) => c !== id) : [...l.collapsed, id],
        })),

      setLinkLabel: (index, label) =>
        updateMap((m) => ({ ...m, links: m.links.map((l, i) => (i === index ? withLabel(l, label) : l)) })),

      deleteLinks: (indices) => {
        const remove = new Set(indices)
        const keys = mapRef.current.links.filter((_, i) => remove.has(i)).map(linkKey)
        updateMap((m) => ({ ...m, links: m.links.filter((_, i) => !remove.has(i)) }))
        updateLayout((l) => withoutBends(l, keys))
      },

      setLinkBend: (index, bend) => {
        const link = mapRef.current.links[index]
        if (!link) return
        const key = linkKey(link)
        updateLayout((l) => (bend ? { ...l, linkBends: { ...l.linkBends, [key]: bend } } : withoutBends(l, [key])))
      },

      selectLink: (edgeId) => {
        setNodes((ns) => ns.map((n) => (n.selected ? { ...n, selected: false } : n)))
        setEdges((es) => es.map((e) => (e.selected === (e.id === edgeId) ? e : { ...e, selected: e.id === edgeId })))
      },

      acceptTopic: (id) =>
        updateMap((m) => ({ ...m, topics: m.topics.map((t) => (t.id === id ? withoutSuggested(t) : t)) })),

      acceptLink: (index) =>
        updateMap((m) => ({ ...m, links: m.links.map((l, i) => (i === index ? withoutSuggested(l) : l)) })),

      rejectTopic: (id) => {
        const topic = mapRef.current.topics.find((t) => t.id === id)
        if (topic) deleteTopicRef.current(topic)
      },
    }),
    [rf, updateMap, updateLayout, setEditing],
  )

  const suggestionCount =
    map.topics.filter((t) => t.suggested === true).length + map.links.filter((l) => l.suggested === true).length
  const acceptAll = () =>
    updateMap((m) => ({ ...m, topics: m.topics.map(withoutSuggested), links: m.links.map(withoutSuggested) }))

  const confirmDelete = () => {
    const t = toDelete
    setToDelete(null)
    if (t) deleteTopic(t)
  }

  // Removes a topic from the map (children move up a level) and moves its folder to .trash.
  const deleteTopic = async (t: Topic) => {
    const saved = await updateMap((m) => ({
      ...m,
      topics: m.topics.filter((x) => x.id !== t.id).map((x) => (x.parent === t.id ? withParent(x, t.parent) : x)),
      links: m.links.filter((l) => l.from !== t.id && l.to !== t.id),
    }))
    if (!saved) return
    updateLayout((l) => {
      const { [t.id]: _removed, ...positions } = l.positions
      const bendKeys = Object.keys(l.linkBends ?? {}).filter((k) => k.split('->').includes(t.id))
      return withoutBends({ ...l, positions, collapsed: l.collapsed.filter((c) => c !== t.id) }, bendKeys)
    })
    api.trashTopic(workspaceId, t.id).catch((e: Error) => onError(`Tópico removido do mapa, mas a pasta não foi movida: ${e.message}`))
  }
  const deleteTopicRef = useRef(deleteTopic)
  deleteTopicRef.current = deleteTopic

  const isValidConnection = useCallback<IsValidConnection>(
    (c) => c.source !== c.target && ![c.source, c.target].some((id) => id === ROOT_ID || id === DRAFT_ID),
    [],
  )

  const onConnect = useCallback(
    (c: Connection) => {
      const exists = mapRef.current.links.some(
        (l) => (l.from === c.source && l.to === c.target) || (l.from === c.target && l.to === c.source),
      )
      if (exists) return
      updateMap((m) => ({ ...m, links: [...m.links, { from: c.source, to: c.target }] }))
    },
    [updateMap],
  )

  // Dropping a connection anywhere on a topic (not only on its small handle) also links it.
  const onConnectEnd = useCallback<OnConnectEnd>(
    (event, state) => {
      if (state.isValid || !state.fromNode) return
      const point = 'changedTouches' in event ? event.changedTouches[0] : event
      const el = document.elementFromPoint(point.clientX, point.clientY)?.closest('.react-flow__node')
      const target = el?.getAttribute('data-id')
      if (!target) return
      const connection = { source: state.fromNode.id, target, sourceHandle: null, targetHandle: null }
      if (isValidConnection(connection)) onConnect(connection)
    },
    [isValidConnection, onConnect],
  )

  const onEdgesDelete = useCallback(
    (deleted: Edge[]) => {
      const indices = deleted.flatMap((e) => (e.type === 'link' ? [(e.data as { index: number }).index] : []))
      if (indices.length) actions.deleteLinks(indices)
    },
    [actions],
  )

  // Dragging a topic takes everything below it along; with Alt, only the topic moves.
  // With several selected, exactly those move, plus what is hidden inside collapsed ones.
  const dragGroups = useRef<DragGroup[]>([])

  const startDrag = useCallback(
    (altKey: boolean, dragged: TopicFlowNode[]) => {
      const several = dragged.length > 1
      const parentOf = new Map(mapRef.current.topics.map((t) => [t.id, t.parent]))
      const isUnder = (id: string, ancestor: string) => {
        const seen = new Set<string>()
        for (let p = parentOf.get(id); p && !seen.has(p); p = parentOf.get(p)) {
          if (p === ancestor) return true
          seen.add(p)
        }
        return false
      }
      const free = layoutRef.current.mode === 'free'
      const tops = dragged.filter((n) => !dragged.some((other) => isUnder(n.id, other.id)))
      dragGroups.current = tops.map((n) => {
        const below = new Map<string, XY>()
        if (n.id !== ROOT_ID && !altKey) {
          for (const id of parentOf.keys()) {
            // Topics inside a collapsed one are not on screen, but move too.
            const visible = rf.getNode(id)
            if (several && visible) continue
            const at = visible?.position ?? (free ? layoutRef.current.positions[id] : undefined)
            if (at && isUnder(id, n.id)) below.set(id, at)
          }
        }
        return { id: n.id, start: rf.getNode(n.id)?.position ?? n.position, below }
      })
    },
    [rf],
  )

  const moveDrag = useCallback((dragged: TopicFlowNode[]) => {
    const moved = new Map<string, XY>()
    for (const g of dragGroups.current) {
      const now = dragged.find((n) => n.id === g.id)?.position
      if (now) g.below.forEach((p, id) => moved.set(id, { x: p.x + now.x - g.start.x, y: p.y + now.y - g.start.y }))
    }
    if (moved.size) setNodes((ns) => ns.map((n) => (moved.has(n.id) ? { ...n, position: moved.get(n.id)! } : n)))
  }, [])

  // Dragging in automatic mode switches to free mode, starting from the current arrangement.
  const stopDrag = useCallback(
    (dragged: TopicFlowNode[]) => {
      const topics = new Map(mapRef.current.topics.map((t) => [t.id, t]))
      const boxOf = (id: string, p: XY) =>
        topicBox(p, id === ROOT_ID ? mapRef.current.name : (topics.get(id)?.title ?? ''), id === ROOT_ID)
      const moved: Record<string, XY> = Object.fromEntries(dragged.map((n) => [n.id, round(n.position)]))
      const bends: Record<string, XY> = {} // curves adjusted by hand, mirrored with their branch
      for (const g of dragGroups.current) {
        const now = dragged.find((n) => n.id === g.id)?.position
        if (!now) continue
        // Taken to the other side of its parent, the branch is mirrored to grow outwards.
        const self = boxOf(g.id, now)
        const parentId = topics.get(g.id)?.parent ?? ROOT_ID
        const parentAt = g.id === ROOT_ID ? undefined : rf.getNode(parentId)?.position
        let mirror = false
        if (parentAt && dragged.length === 1) {
          const parent = boxOf(parentId, parentAt)
          const side = sideOf(parent, self)
          const children = [...g.below].filter(([id]) => topics.get(id)?.parent === g.id).map(([id, p]) => boxOf(id, p))
          const childSide = mainSide(boxOf(g.id, g.start), children)
          mirror =
            side !== sideOf(parent, boxOf(g.id, g.start)) &&
            ((side === 'left' && childSide === 'right') || (side === 'right' && childSide === 'left'))
        }
        if (mirror) {
          const inBranch = (id: string) => id === g.id || g.below.has(id)
          for (const l of mapRef.current.links) {
            const bend = layoutRef.current.linkBends?.[linkKey(l)]
            if (bend && inBranch(l.from) && inBranch(l.to)) bends[linkKey(l)] = { x: -bend.x, y: bend.y }
          }
        }
        g.below.forEach((p, id) => {
          const x = p.x + now.x - g.start.x
          const y = p.y + now.y - g.start.y
          moved[id] = round({ x: mirror ? 2 * self.x + self.w - x - boxOf(id, p).w : x, y })
        })
      }
      dragGroups.current = []
      const mirrored = Object.keys(bends).length ? { linkBends: { ...layoutRef.current.linkBends, ...bends } } : {}
      const all = Object.fromEntries(
        rf.getNodes().filter((n) => n.id !== DRAFT_ID).map((n) => [n.id, round(n.position)]),
      )
      if (layoutRef.current.mode === 'auto') {
        updateLayout((l) => ({ ...l, ...mirrored, mode: 'free', positions: { ...l.positions, ...all, ...moved } }))
      } else {
        // Topics without a saved place stay where they are instead of taking the spot just freed.
        updateLayout((l) => ({ ...l, ...mirrored, positions: { ...all, ...l.positions, ...moved } }))
      }
    },
    [rf, updateLayout],
  )

  const onNodeDragStart: OnNodeDrag<TopicFlowNode> = (e, _node, dragged) => startDrag(e.altKey, dragged)
  const onNodeDrag: OnNodeDrag<TopicFlowNode> = (_e, _node, dragged) => moveDrag(dragged)
  const onNodeDragStop: OnNodeDrag<TopicFlowNode> = (_e, _node, dragged) => stopDrag(dragged)

  const setMode = (mode: LayoutMode) => {
    if (mode === layout.mode) return
    if (mode === 'free') {
      // The first time, start from the automatic arrangement. Later, bring the manual one
      // back; topics without a place in it get a free spot when drawn.
      const current = Object.fromEntries(
        rf.getNodes().filter((n) => n.id !== DRAFT_ID).map((n) => [n.id, round(n.position)]),
      )
      updateLayout((l) => ({ ...l, mode, positions: Object.keys(l.positions).length ? l.positions : current }))
    } else {
      updateLayout((l) => ({ ...l, mode }))
    }
    window.setTimeout(() => rf.fitView({ duration: 400, padding: FIT_PADDING, maxZoom: 1 }), 50)
  }

  // Bring the topic being created into view if it was placed off screen.
  useEffect(() => {
    if (!draft) return
    const timer = window.setTimeout(() => {
      const node = rf.getNode(DRAFT_ID)
      const pane = document.querySelector('.react-flow')?.getBoundingClientRect()
      if (!node || !pane) return
      const w = node.measured?.width ?? 120
      const h = node.measured?.height ?? 40
      const topLeft = rf.flowToScreenPosition(node.position)
      const bottomRight = rf.flowToScreenPosition({ x: node.position.x + w, y: node.position.y + h })
      const margin = 40
      const inside =
        topLeft.x >= pane.left + margin &&
        topLeft.y >= pane.top + margin &&
        bottomRight.x <= pane.right - margin &&
        bottomRight.y <= pane.bottom - margin
      if (!inside) {
        rf.setCenter(node.position.x + w / 2, node.position.y + h / 2, { zoom: rf.getZoom(), duration: 300 })
      }
    }, 60)
    return () => window.clearTimeout(timer)
  }, [draft, rf])

  // ---- Keyboard shortcuts ----------------------------------------------------

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editingRef.current || deleteOpenRef.current) return
      const target = e.target as HTMLElement
      if (target.closest('input, textarea, [contenteditable="true"]')) return
      if (target.closest('button') && (e.key === 'Enter' || e.key === ' ')) return // let buttons work
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const key = e.key.toLowerCase()
        if (key === 'v') return setTool('select')
        if (key === 'h') return setTool('hand')
      }
      const all = rf.getNodes().filter((n) => n.selected)
      if (e.key === 'Escape' && all.length) {
        setNodes((ns) => ns.map((n) => (n.selected ? { ...n, selected: false } : n)))
        return
      }
      if (all.length !== 1) return // the other shortcuts act on a single topic
      const selected = all[0]
      if (e.key === 'Tab') {
        e.preventDefault()
        actions.addChild(selected.id)
      } else if (e.key === 'F2' || e.key === 'Enter') {
        e.preventDefault()
        actions.startEditing(selected.id)
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        actions.requestDelete(selected.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [rf, actions])

  const deleteChildren = toDelete ? (childCount.get(toDelete.id) ?? 0) : 0
  const deleteParentTitle = toDelete?.parent ? topicsById.get(toDelete.parent)?.title : map.name

  const panelTopic = panelTopicId ? topicsById.get(panelTopicId) : undefined
  const panelPath = useMemo(() => {
    const path: TopicRef[] = []
    const seen = new Set<string>()
    for (let p = panelTopic?.parent; p && !seen.has(p); p = topicsById.get(p)?.parent) {
      seen.add(p)
      path.unshift({ id: p, title: topicsById.get(p)?.title ?? p })
    }
    return path
  }, [panelTopic, topicsById])
  const panelRelated = useMemo<RelatedTopic[]>(() => {
    const title = (id: string) => topicsById.get(id)?.title ?? id.replace(':', ' › ')
    return map.links.flatMap<RelatedTopic>((l) => {
      if (l.from === panelTopicId) return [{ id: l.to, title: title(l.to), label: l.label ?? '', incoming: false }]
      if (l.to === panelTopicId) return [{ id: l.from, title: title(l.from), label: l.label ?? '', incoming: true }]
      return []
    })
  }, [map.links, panelTopicId, topicsById])

  return (
    <MapActionsContext.Provider value={actions}>
      <div className="flex h-full">
      <div className="relative h-full min-w-0 flex-1">
      <ReactFlow<TopicFlowNode, Edge>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onEdgesDelete={onEdgesDelete}
        onConnect={onConnect}
        onConnectEnd={onConnectEnd}
        isValidConnection={isValidConnection}
        onNodeDragStart={onNodeDragStart}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={onNodeDragStop}
        onSelectionDragStart={(e, dragged) => startDrag(e.altKey, dragged)}
        onSelectionDrag={(_e, dragged) => moveDrag(dragged)}
        onSelectionDragStop={(_e, dragged) => stopDrag(dragged)}
        onPointerDownCapture={(e) => (gathering.current = e.ctrlKey || e.metaKey)}
        onSelectionStart={() => (gathering.current = true)}
        onNodeClick={(e, node) => {
          // Also opens a topic that an area had already selected.
          if (e.ctrlKey || e.metaKey || node.id === ROOT_ID || node.id === DRAFT_ID) return
          setPanelTopicId(node.id)
          onVisitRef.current(node.id)
        }}
        className={tool === 'select' ? 'selecting' : undefined}
        // With the selection tool, the middle and right buttons (or Space) move the map.
        panOnDrag={tool === 'hand' ? true : [1, 2]}
        selectionOnDrag={tool === 'select'}
        selectionMode={SelectionMode.Partial}
        multiSelectionKeyCode={['Control', 'Meta']}
        onNodeDoubleClick={(_e, n) => actions.startEditing(n.id)}
        forceColorMode="light"
        connectionMode={ConnectionMode.Loose}
        connectionLineStyle={{ stroke: '#60a5fa', strokeWidth: 1.5, strokeDasharray: '5 4' }}
        deleteKeyCode={['Delete', 'Backspace']}
        zoomOnDoubleClick={false}
        // A selected link must stay under its label and bend handle.
        elevateEdgesOnSelect={false}
        fitView
        fitViewOptions={{ padding: FIT_PADDING, maxZoom: 1 }}
        minZoom={0.2}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.3} color="#d4d4e0" />
        <Controls position="bottom-left" showInteractive={false} />

        <Panel position="top-left">
          <h1 className="text-lg font-semibold tracking-tight text-slate-900">{map.name}</h1>
          <p className="text-xs text-slate-400">
            {map.topics.length} tópicos · {map.links.length} conexões
          </p>
          {suggestionCount > 0 && (
            <div
              title="Tópicos e conexões tracejados foram sugeridos por uma IA. Selecione um para aceitar ou descartar."
              className="mt-2 flex w-fit items-center gap-2 rounded-xl border border-violet-200 bg-white/90 py-1 pr-1 pl-2.5 text-xs whitespace-nowrap text-violet-700 shadow-sm backdrop-blur"
            >
              <Sparkles size={13} />
              <span>{suggestionCount === 1 ? '1 sugestão da IA' : `${suggestionCount} sugestões da IA`}</span>
              <button
                onClick={acceptAll}
                className="rounded-lg bg-violet-50 px-2 py-1 font-medium transition hover:bg-violet-100"
              >
                Aceitar todas
              </button>
            </div>
          )}
          {syncError && (
            <div className="mt-2 max-w-md rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 shadow-sm">
              <p className="mb-0.5 flex items-center gap-1.5 font-medium">
                <AlertTriangle size={13} /> Uma alteração externa deixou o mapa inválido
              </p>
              <p>{syncError}</p>
              <p className="mt-1 text-amber-700">O mapa mostra a última versão válida até o arquivo ser corrigido.</p>
            </div>
          )}
        </Panel>

        <Panel position="top-right">
          <div className="flex items-center gap-2">
            <MapFilters
              filter={filter}
              matches={matching?.size ?? null}
              showLinks={showLinks}
              onFilter={setFilter}
              onShowLinks={setShowLinks}
            />
            <div className="flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
              {(
                [
                  ['hand', Hand, 'Mover o mapa (H)'],
                  ['select', MousePointer2, 'Selecionar vários blocos: arraste uma área (V)'],
                ] as const
              ).map(([t, Icon, title]) => (
                <button
                  key={t}
                  onClick={() => setTool(t)}
                  title={title}
                  aria-pressed={tool === t}
                  className={`rounded-lg px-2 py-1.5 transition ${
                    tool === t ? 'bg-violet-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Icon size={15} />
                </button>
              ))}
            </div>
            <div className="flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
              {(['auto', 'free'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  title={m === 'auto' ? 'Organizar automaticamente pela hierarquia' : 'Posicionar tópicos livremente'}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    layout.mode === m ? 'bg-violet-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {m === 'auto' ? 'Automático' : 'Livre'}
                </button>
              ))}
            </div>
            <button
              onClick={() => rf.fitView({ duration: 400, padding: FIT_PADDING, maxZoom: 1 })}
              title="Enquadrar o mapa"
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 shadow-sm transition hover:text-violet-600"
            >
              <Maximize2 size={15} />
            </button>
          </div>
        </Panel>

        <Panel position="bottom-center">
          <p className="rounded-full bg-white/80 px-3 py-1 text-[11px] text-slate-400 backdrop-blur">
            {selectedCount > 1
              ? `${selectedCount} blocos selecionados · arraste um deles para mover todos · Ctrl+clique: incluir ou tirar · Esc: limpar`
              : tool === 'select'
                ? 'Arraste uma área para selecionar vários blocos · Ctrl+clique: incluir ou tirar · Espaço ou botão direito + arrastar: mover o mapa'
                : 'Tab: novo subtópico · F2: renomear · Delete: excluir · Alt+arrastar: mover sem os subtópicos · arraste da borda de um tópico até outro para conectar'}
          </p>
        </Panel>
      </ReactFlow>
      </div>

      {panelTopic && (
        <TopicPanel
          workspaceId={workspaceId}
          topicId={panelTopic.id}
          title={panelTopic.title}
          path={panelPath}
          related={panelRelated}
          tab={tab}
          onTab={setTab}
          onOpenTopic={openTopic}
          canGoBack={props.canGoBack}
          canGoForward={props.canGoForward}
          suggested={panelTopic.suggested === true}
          onAccept={() => actions.acceptTopic(panelTopic.id)}
          onReject={() => actions.rejectTopic(panelTopic.id)}
          onClose={() => {
            // Unselected too, so that clicking the topic again reopens the panel.
            setNodes((ns) => ns.map((n) => (n.selected ? { ...n, selected: false } : n)))
            setPanelTopicId(null)
            onVisit(null)
          }}
        />
      )}
      </div>

      {toDelete && (
        <Dialog
          title={`Excluir “${toDelete.title}”?`}
          onClose={() => setToDelete(null)}
          actions={
            <>
              <Button onClick={() => setToDelete(null)}>Cancelar</Button>
              <Button variant="danger" autoFocus onClick={confirmDelete}>
                Excluir
              </Button>
            </>
          }
        >
          <p>
            Os arquivos do tópico (conteúdo, anotações e referências) serão movidos para a lixeira <code>.trash</code>, não
            apagados.
          </p>
          {deleteChildren > 0 && (
            <p className="mt-2">
              {deleteChildren === 1 ? 'O subtópico passará' : `Os ${deleteChildren} subtópicos passarão`} para “
              {deleteParentTitle}”.
            </p>
          )}
        </Dialog>
      )}
    </MapActionsContext.Provider>
  )
}
