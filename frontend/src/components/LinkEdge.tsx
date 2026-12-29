import { memo, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { BaseEdge, EdgeLabelRenderer, useInternalNode, useReactFlow, type EdgeProps } from '@xyflow/react'
import { Check, Sparkles, Trash2 } from 'lucide-react'
import { linkGeometry } from '../lib/floating'
import type { XY } from '../lib/types'
import { useMapActions, type LinkFlowEdge } from './mapContext'

const DRAG_THRESHOLD = 3

/** A free relation between two topics, independent of the hierarchy. */
export const LinkEdge = memo(function LinkEdge(props: EdgeProps<LinkFlowEdge>) {
  const { id, source, target, data, selected, markerEnd } = props
  const actions = useMapActions()
  const rf = useReactFlow()
  const sourceNode = useInternalNode(source)
  const targetNode = useInternalNode(target)
  const label = data?.label ?? ''
  const [text, setText] = useState(label)
  useEffect(() => setText(label), [label])

  // Bend being dragged right now; the saved one comes in data.bend.
  const [dragBend, setDragBend] = useState<XY | null>(null)
  const dragging = useRef(false)

  if (!sourceNode || !targetNode || !data) return null
  const bend = dragBend ?? data.bend ?? null
  // Links are routed from the topics' boxes, not from the hierarchy handles.
  const geo = linkGeometry(sourceNode, targetNode, bend)

  const commit = () => {
    if (text.trim() !== label) actions.setLinkLabel(data.index, text.trim())
  }

  // Drag the label or the handle to reshape the curve; a plain click selects the link.
  const startDrag = (e: ReactPointerEvent) => {
    if (e.button !== 0) return
    e.stopPropagation()
    const startScreen = { x: e.clientX, y: e.clientY }
    const start = rf.screenToFlowPosition(startScreen)
    const base = bend ?? { x: 0, y: 0 }
    let latest: XY | null = null
    dragging.current = false

    const onMove = (ev: PointerEvent) => {
      if (!dragging.current) {
        if (Math.hypot(ev.clientX - startScreen.x, ev.clientY - startScreen.y) < DRAG_THRESHOLD) return
        dragging.current = true
      }
      const p = rf.screenToFlowPosition({ x: ev.clientX, y: ev.clientY })
      latest = { x: Math.round(base.x + p.x - start.x), y: Math.round(base.y + p.y - start.y) }
      setDragBend(latest)
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      if (dragging.current && latest) actions.setLinkBend(data.index, latest)
      else actions.selectLink(id)
      setDragBend(null)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const resetBend = () => actions.setLinkBend(data.index, null)
  const handleTitle = 'Arraste para ajustar a curva · duplo clique para voltar ao automático'
  const at = (dy = 0) => ({
    transform: `translate(-50%, -50%) translate(${geo.labelX}px, ${geo.labelY + dy}px)`,
    pointerEvents: 'all' as const,
  })

  return (
    <>
      <BaseEdge
        path={geo.path}
        markerEnd={markerEnd}
        interactionWidth={18}
        style={{
          stroke: selected ? '#6d28d9' : data.suggested ? '#a78bfa' : '#60a5fa',
          strokeWidth: selected ? 2 : 1.5,
          strokeDasharray: data.suggested ? '2 4' : '5 4',
          opacity: data.dimmed && !selected ? 0.2 : 1,
        }}
      />
      <EdgeLabelRenderer>
        {selected ? (
          <>
            <div
              className="nodrag nopan absolute h-3.5 w-3.5 cursor-move rounded-full border-2 border-white bg-violet-600 shadow"
              style={at()}
              title={handleTitle}
              onPointerDown={startDrag}
              onDoubleClick={resetBend}
            />
            <div className="nodrag nopan absolute" style={at(28)}>
              <div className="flex items-center gap-1 rounded-lg border border-violet-200 bg-white p-1 shadow-md">
                {data.suggested && (
                  <button
                    title="Aceitar a conexão sugerida pela IA"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => actions.acceptLink(data.index)}
                    className="flex items-center gap-1 rounded-md bg-violet-600 px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-white hover:bg-violet-700"
                  >
                    <Check size={12} /> Aceitar
                  </button>
                )}
                <input
                  value={text}
                  placeholder="Descrever relação"
                  onChange={(e) => setText(e.target.value)}
                  onBlur={commit}
                  onKeyDown={(e) => {
                    e.stopPropagation()
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                    if (e.key === 'Escape') setText(label)
                  }}
                  className="w-36 px-1.5 text-xs text-slate-700 outline-none"
                />
                <button
                  title={data.suggested ? 'Descartar a sugestão' : 'Excluir conexão'}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => actions.deleteLinks([data.index])}
                  className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          </>
        ) : (
          (label || data.suggested) && (
            <div
              className={`nodrag nopan absolute flex cursor-move items-center gap-1 rounded-full border bg-white px-2 py-0.5 text-[11px] whitespace-nowrap shadow-sm ${
                data.suggested ? 'border-dashed border-violet-300 text-violet-600' : 'border-blue-100 text-blue-600'
              }`}
              style={{ ...at(), opacity: data.dimmed ? 0.25 : 1 }}
              title={handleTitle}
              onPointerDown={startDrag}
              onDoubleClick={resetBend}
            >
              {data.suggested && <Sparkles size={11} />}
              {label || 'sugestão'}
            </div>
          )
        )}
      </EdgeLabelRenderer>
    </>
  )
})
