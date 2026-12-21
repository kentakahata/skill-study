import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MarkerType,
  Panel,
  ReactFlow,
  useReactFlow,
  type Connection,
  type Edge,
  type IsValidConnection,
  type OnConnectEnd,
  type OnEdgesChange,
  type OnNodeDrag,
  type OnNodesChange,
} from '@xyflow/react'
import { AlertTriangle, Maximize2, Sparkles } from 'lucide-react'
import { api } from '../lib/api'
import { uniqueId } from '../lib/ids'
import { autoLayout, nodeWidth } from '../lib/layout'
import { linkKey, ROOT_ID, type KnowledgeMap, type Layout, type LayoutMode, type Link, type Topic, type XY } from '../lib/types'
import { useWorkspace } from '../lib/useWorkspace'
import { Button, Dialog } from './Dialog'
import { LinkEdge } from './LinkEdge'
import { DRAFT_ID, MapActionsContext, type MapActions, type TopicFlowNode } from './mapContext'
import { TopicNode } from './TopicNode'
import { TopicPanel } from './panel/TopicPanel'

const nodeTypes = { topic: TopicNode }
const edgeTypes = { link: LinkEdge }

// Extra room on the right for link arcs and at the top for the title panel.
const FIT_PADDING = { top: '70px', right: '120px', bottom: '50px', left: '40px' } as const
const TREE_EDGE_STYLE = { stroke: '#cbd5e1', strokeWidth: 1.5 }
const LINK_MARKER = { type: MarkerType.ArrowClosed, color: '#60a5fa', width: 16, height: 16 }

interface Props {
  workspaceId: string
  onError: (msg: string) => void
}

export function MapView({ workspaceId, onError }: Props) {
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
      workspaceId={workspaceId}
      map={ws.map}
      layout={ws.layout}
      updateMap={ws.updateMap}
      updateLayout={ws.updateLayout}
      syncError={ws.syncError}
      onError={onError}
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

function MapCanvas({ workspaceId, map, layout, updateMap, updateLayout, syncError, onError }: CanvasProps) {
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
    return draft ? [...visible, { id: DRAFT_ID, title: 'Novo tópico', parent: draft.parent }] : visible
  }, [map.topics, topicsById, collapsed, draft])

  const autoPositions = useMemo(() => autoLayout(map.name, visibleTopics), [map.name, visibleTopics])

  const builtNodes = useMemo<TopicFlowNode[]>(() => {
    // In free mode, topics without a saved position (for example, added by an
    // AI tool) are placed to the right of their parent, below their siblings.
    const placed = new Map<string, XY>()
    const nextSlot = new Map<string, number>()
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
      const parent = positionOf(parentId)
      const parentTitle = topic.parent ? (topicsById.get(topic.parent)?.title ?? '') : map.name
      if (!nextSlot.has(parentId)) {
        const ys = map.topics
          .filter((t) => (t.parent ?? ROOT_ID) === parentId && layout.positions[t.id])
          .map((t) => layout.positions[t.id].y)
        nextSlot.set(parentId, ys.length ? Math.max(...ys) + 52 : parent.y)
      }
      const y = nextSlot.get(parentId)!
      nextSlot.set(parentId, y + 52)
      const p = { x: parent.x + nodeWidth(parentTitle, !topic.parent) + 70, y }
      placed.set(id, p)
      return p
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
        data: {
          title: isDraft ? '' : t.title,
          kind: isDraft ? 'draft' : t.parent ? 'topic' : 'category',
          width: nodeWidth(t.title),
          childCount: childCount.get(t.id) ?? 0,
          collapsed: collapsed.has(t.id),
          editing: editingId === t.id,
          suggested: t.suggested === true,
        },
      }
    })
    return [root, ...topics]
  }, [map.name, map.topics, topicsById, visibleTopics, layout.mode, layout.positions, autoPositions, draft, childCount, collapsed, editingId])

  const builtEdges = useMemo<Edge[]>(() => {
    const visible = new Set(visibleTopics.map((t) => t.id))
    visible.add(ROOT_ID)
    const tree: Edge[] = visibleTopics.map((t) => ({
      id: `tree:${t.id}`,
      source: t.parent ?? ROOT_ID,
      target: t.id,
      selectable: false,
      deletable: false,
      focusable: false,
      style: TREE_EDGE_STYLE,
    }))
    // Links to other workspaces ("ws:topic") have no node here and are not drawn yet.
    const links: Edge[] = map.links.flatMap((l, index) =>
      visible.has(l.from) && visible.has(l.to)
        ? [{
            id: `link:${index}:${l.from}:${l.to}`,
            type: 'link',
            source: l.from,
            target: l.to,
            markerEnd: LINK_MARKER,
            data: { index, label: l.label ?? '', bend: layout.linkBends?.[linkKey(l)], suggested: l.suggested === true },
          }]
        : [],
    )
    return [...tree, ...links]
  }, [visibleTopics, map.links, layout.linkBends])

  // ---- React Flow state (keeps selection and in-progress drags) ------------

  const [nodes, setNodes] = useState<TopicFlowNode[]>(builtNodes)
  const [edges, setEdges] = useState<Edge[]>(builtEdges)

  useEffect(() => {
    const forced = selectNext.current
    selectNext.current = null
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
  const [panelTopicId, setPanelTopicId] = useState<string | null>(null)
  useEffect(() => {
    const selected = nodes.filter((n) => n.selected)
    const only = selected.length === 1 ? selected[0] : undefined
    if (only && (only.data.kind === 'topic' || only.data.kind === 'category')) setPanelTopicId(only.id)
  }, [nodes])
  const onEdgesChange = useCallback<OnEdgesChange<Edge>>((changes) => setEdges((e) => changes.applyTo(e)), [])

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
            updateLayout((l) => ({ ...l, positions: { ...l.positions, [newId]: round(d.position) } }))
          }
          return
        }

        const current = mapRef.current.topics.find((t) => t.id === id)
        if (!title || !current || current.title === title) return
        updateMap((m) => ({ ...m, topics: m.topics.map((t) => (t.id === id ? { ...t, title } : t)) }))
      },

      addChild: (id) => {
        if (editingRef.current) return
        const parent = id === ROOT_ID ? undefined : id
        if (parent && layoutRef.current.collapsed.includes(parent)) {
          updateLayout((l) => ({ ...l, collapsed: l.collapsed.filter((c) => c !== parent) }))
        }
        let position: XY = { x: 0, y: 0 }
        const parentNode = rf.getNode(id)
        if (layoutRef.current.mode === 'free' && parentNode) {
          const siblings = mapRef.current.topics
            .filter((t) => t.parent === parent)
            .map((t) => rf.getNode(t.id))
            .filter((n) => n !== undefined)
          position = {
            x: parentNode.position.x + parentNode.data.width + 70,
            y: siblings.length ? Math.max(...siblings.map((s) => s.position.y)) + 52 : parentNode.position.y,
          }
        }
        setNodes((ns) => ns.map((n) => (n.selected ? { ...n, selected: false } : n)))
        setDraft({ parent, position })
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

  // Dragging in automatic mode switches to free mode, starting from the current arrangement.
  const onNodeDragStop = useCallback<OnNodeDrag<TopicFlowNode>>(
    (_event, _node, dragged) => {
      if (layoutRef.current.mode === 'auto') {
        const all = Object.fromEntries(
          rf.getNodes().filter((n) => n.id !== DRAFT_ID).map((n) => [n.id, round(n.position)]),
        )
        updateLayout((l) => ({ ...l, mode: 'free', positions: { ...l.positions, ...all } }))
      } else {
        const moved = Object.fromEntries(dragged.map((n) => [n.id, round(n.position)]))
        updateLayout((l) => ({ ...l, positions: { ...l.positions, ...moved } }))
      }
    },
    [rf, updateLayout],
  )

  const setMode = (mode: LayoutMode) => {
    if (mode === layout.mode) return
    if (mode === 'free') {
      // Keep earlier manual positions; place topics that never had one where they are now.
      const current = Object.fromEntries(
        rf.getNodes().filter((n) => n.id !== DRAFT_ID).map((n) => [n.id, round(n.position)]),
      )
      updateLayout((l) => ({ ...l, mode, positions: { ...current, ...l.positions } }))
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
      const selected = rf.getNodes().find((n) => n.selected)
      if (!selected) return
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
    const path: string[] = []
    const seen = new Set<string>()
    for (let p = panelTopic?.parent; p && !seen.has(p); p = topicsById.get(p)?.parent) {
      seen.add(p)
      path.unshift(topicsById.get(p)?.title ?? p)
    }
    return path
  }, [panelTopic, topicsById])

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
        onNodeDragStop={onNodeDragStop}
        onNodeDoubleClick={(_e, n) => actions.startEditing(n.id)}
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
            Tab: novo subtópico · F2 ou duplo clique: renomear · Delete: excluir · arraste da borda de um tópico até outro
            para conectar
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
          suggested={panelTopic.suggested === true}
          onAccept={() => actions.acceptTopic(panelTopic.id)}
          onReject={() => actions.rejectTopic(panelTopic.id)}
          onClose={() => setPanelTopicId(null)}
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
