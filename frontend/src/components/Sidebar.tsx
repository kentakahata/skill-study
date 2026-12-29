import { useRef, useState } from 'react'
import { Plus, Search, Settings, Waypoints } from 'lucide-react'
import type { WorkspaceInfo } from '../lib/types'

interface Props {
  workspaces: WorkspaceInfo[]
  activeId: string | null
  onSelect: (id: string) => void
  onCreate: (name: string) => Promise<void>
  onOpenSettings: () => void
  onSearch: () => void
}

export function Sidebar({ workspaces, activeId, onSelect, onCreate, onOpenSettings, onSearch }: Props) {
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)

  // Enter and the following blur both submit; only the first one counts.
  const submit = async () => {
    if (submitting.current) return
    const trimmed = name.trim()
    if (!trimmed) {
      setCreating(false)
      return
    }
    submitting.current = true
    setBusy(true)
    try {
      await onCreate(trimmed)
      setName('')
      setCreating(false)
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="flex items-center gap-2.5 px-5 pb-5 pt-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-600 to-indigo-500 text-white shadow-sm">
          <Waypoints size={17} strokeWidth={2.2} />
        </div>
        <span className="text-[15px] font-semibold tracking-tight text-slate-900">Skill Study</span>
      </div>

      <div className="px-3 pb-6">
        <button
          onClick={onSearch}
          title="Buscar em todos os espaços (Ctrl+K)"
          className="flex w-full items-center gap-2.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-400 transition hover:border-violet-300 hover:text-slate-600"
        >
          <Search size={15} />
          Buscar
          <kbd className="ml-auto rounded bg-slate-100 px-1.5 py-0.5 font-sans text-[10px] text-slate-400">Ctrl K</kbd>
        </button>
      </div>

      <div className="flex items-center justify-between px-5 pb-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Espaços</span>
        <button
          onClick={() => setCreating(true)}
          title="Novo espaço"
          className="rounded-md p-1 text-slate-400 transition hover:bg-violet-50 hover:text-violet-600"
        >
          <Plus size={16} />
        </button>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {workspaces.map((w) => {
          const active = w.id === activeId
          return (
            <button
              key={w.id}
              onClick={() => onSelect(w.id)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition ${
                active ? 'bg-violet-50 font-medium text-violet-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span className={`h-2 w-2 shrink-0 rounded-full ${active ? 'bg-violet-500' : 'bg-slate-300'}`} />
              <span className="truncate">{w.name}</span>
            </button>
          )
        })}

        {creating && (
          <div className="px-1 py-1">
            <input
              autoFocus
              disabled={busy}
              value={name}
              placeholder="Nome do espaço"
              onChange={(e) => setName(e.target.value)}
              onBlur={submit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submit()
                if (e.key === 'Escape') {
                  setName('')
                  setCreating(false)
                }
              }}
              className="w-full rounded-lg border border-violet-300 bg-white px-2.5 py-1.5 text-sm outline-none ring-3 ring-violet-100"
            />
          </div>
        )}

        {workspaces.length === 0 && !creating && (
          <p className="px-2.5 py-2 text-sm text-slate-400">Nenhum espaço ainda.</p>
        )}
      </nav>

      <div className="border-t border-slate-100 p-3">
        <button
          onClick={onOpenSettings}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-slate-500 transition hover:bg-slate-50 hover:text-slate-800"
        >
          <Settings size={16} />
          Configurações
        </button>
      </div>
    </aside>
  )
}
