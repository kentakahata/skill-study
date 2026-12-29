import { memo, useEffect, useRef, useState } from 'react'
import { Handle, NodeToolbar, Position, useNodesStore, type NodeProps } from '@xyflow/react'
import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Pencil, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { nodeWidth } from '../lib/layout'
import { useMapActions, type TopicFlowNode } from './mapContext'

const kindStyles = {
  root: 'h-[52px] rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-500 text-white font-semibold text-[15px] shadow-md shadow-violet-200 border border-transparent',
  category: 'h-10 rounded-xl bg-violet-50 border border-violet-200 text-violet-800 font-semibold text-[13px]',
  topic: 'h-10 rounded-xl bg-white border border-slate-200 text-slate-700 text-[13px] shadow-sm',
  draft: 'h-10 rounded-xl bg-white border border-dashed border-violet-400 text-slate-700 text-[13px]',
}

// The expand/collapse button sits between the topic and its children.
const toggleStyles = {
  right: { place: 'top-1/2 -right-8 -translate-y-1/2', Icon: ChevronLeft },
  left: { place: 'top-1/2 -left-8 -translate-y-1/2', Icon: ChevronRight },
  bottom: { place: 'left-1/2 -bottom-7 -translate-x-1/2', Icon: ChevronUp },
  top: { place: 'left-1/2 -top-7 -translate-x-1/2', Icon: ChevronDown },
}

export const TopicNode = memo(function TopicNode({ id, data, selected }: NodeProps<TopicFlowNode>) {
  const actions = useMapActions()
  const isRoot = data.kind === 'root'
  // With several topics selected, their toolbars would only get in the way.
  const alone = useNodesStore((s) => selected && s.nodes.every((n) => !n.selected || n.id === id))
  const [text, setText] = useState(data.title)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!data.editing) return
    setText(data.title)
    // React Flow keeps a new node hidden until it is measured, and a hidden
    // input cannot take focus, so retry briefly.
    let timer = 0
    let tries = 0
    const focus = () => {
      const input = inputRef.current
      if (input) {
        input.focus()
        if (document.activeElement === input) {
          input.select()
          return
        }
      }
      if (++tries < 30) timer = window.setTimeout(focus, 10)
    }
    focus()
    return () => window.clearTimeout(timer)
  }, [data.editing]) // only when editing starts, not on every title change
  const width = data.editing ? Math.max(data.width, nodeWidth(text)) : data.width
  const toggle = toggleStyles[data.childSide]

  return (
    <div className="group relative">
      <NodeToolbar isVisible={alone && !data.editing} position={Position.Top} offset={8}>
        <div className="flex items-center gap-0.5 rounded-xl border border-slate-200 bg-white p-1 shadow-md">
          {data.suggested && (
            <>
              <button
                title="Aceitar a sugestão da IA"
                onClick={() => actions.acceptTopic(id)}
                className="flex items-center gap-1 rounded-lg bg-violet-600 px-2 py-1 text-xs font-medium text-white transition hover:bg-violet-700"
              >
                <Check size={13} /> Aceitar
              </button>
              <ToolbarButton title="Descartar a sugestão (vai para a lixeira)" danger onClick={() => actions.rejectTopic(id)}>
                <X size={15} />
              </ToolbarButton>
              <span className="mx-0.5 h-5 w-px bg-slate-200" />
            </>
          )}
          <ToolbarButton title={isRoot ? 'Novo tópico (Tab)' : 'Novo subtópico (Tab)'} onClick={() => actions.addChild(id)}>
            <Plus size={15} />
          </ToolbarButton>
          {!isRoot && (
            <>
              <ToolbarButton title="Renomear (F2)" onClick={() => actions.startEditing(id)}>
                <Pencil size={14} />
              </ToolbarButton>
              <ToolbarButton title="Excluir (Delete)" danger onClick={() => actions.requestDelete(id)}>
                <Trash2 size={14} />
              </ToolbarButton>
            </>
          )}
        </div>
      </NodeToolbar>

      {!isRoot && <Handle type="target" position={Position.Left} />}

      <div
        // On the left of its parent, a topic being typed grows away from it.
        style={{ width, marginLeft: data.side === 'left' ? data.width - width : undefined }}
        title={data.suggested ? `${data.title} (sugerido pela IA)` : data.title}
        className={`flex items-center justify-center gap-1.5 px-4 transition-shadow ${kindStyles[data.kind]} ${
          data.suggested ? '!border-dashed !border-violet-400 !bg-violet-50/60 !text-violet-700 !shadow-none' : ''
        } ${
          selected ? 'ring-2 ring-violet-400 ring-offset-2 ring-offset-slate-50' : ''
        }`}
      >
        {data.editing ? (
          <input
            ref={inputRef}
            value={text}
            placeholder="Nome do tópico"
            onChange={(e) => setText(e.target.value)}
            onBlur={() => actions.commitTitle(id, text)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') actions.commitTitle(id, text)
              if (e.key === 'Escape') {
                setText(data.title)
                actions.cancelEditing(id)
              }
            }}
            className="nodrag nopan w-full bg-transparent text-center outline-none placeholder:text-slate-400"
          />
        ) : (
          <>
            {data.suggested && <Sparkles size={12} className="shrink-0 text-violet-500" />}
            <span className="truncate">{data.title}</span>
          </>
        )}
      </div>

      <Handle type="source" position={Position.Right} />

      {data.childCount > 0 && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            actions.toggleCollapse(id)
          }}
          title={data.collapsed ? `Expandir (${data.childCount})` : 'Recolher'}
          className={`nodrag absolute ${toggle.place} flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-semibold transition ${
            data.collapsed
              ? 'bg-violet-600 text-white shadow-sm hover:bg-violet-700'
              : 'border border-slate-200 bg-white text-slate-400 opacity-0 group-hover:opacity-100 hover:text-violet-600'
          } ${selected ? 'opacity-100' : ''}`}
        >
          {data.collapsed ? data.childCount : <toggle.Icon size={12} />}
        </button>
      )}
    </div>
  )
})

function ToolbarButton({
  children,
  title,
  onClick,
  danger,
}: {
  children: React.ReactNode
  title: string
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button
      title={title}
      onClick={onClick}
      className={`rounded-lg p-1.5 text-slate-500 transition ${
        danger ? 'hover:bg-rose-50 hover:text-rose-600' : 'hover:bg-violet-50 hover:text-violet-600'
      }`}
    >
      {children}
    </button>
  )
}
