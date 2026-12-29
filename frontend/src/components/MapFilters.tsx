import { useEffect, useRef, useState } from 'react'
import { Check, ListFilter, X } from 'lucide-react'
import { FILTERS, type FilterId } from '../lib/filters'

interface Props {
  filter: FilterId | null
  /** Topics that pass the active filter; null while it is being computed. */
  matches: number | null
  showLinks: boolean
  onFilter: (f: FilterId | null) => void
  onShowLinks: (show: boolean) => void
}

/** Highlights part of the map; nothing is moved or hidden from the files. */
export function MapFilters({ filter, matches, showLinks, onFilter, onShowLinks }: Props) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    // Capture: the map stops these events before they reach the window.
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const active = FILTERS.find((f) => f.id === filter)
  return (
    <div ref={ref} className="relative flex items-center gap-2">
      {active && (
        <span className="flex items-center gap-1 rounded-xl border border-violet-200 bg-violet-50 py-1.5 pr-1.5 pl-3 text-xs font-medium whitespace-nowrap text-violet-700 shadow-sm">
          {active.label}
          {matches !== null && ` · ${matches}`}
          <button onClick={() => onFilter(null)} title="Limpar filtro" className="rounded-md p-0.5 hover:bg-violet-100">
            <X size={13} />
          </button>
        </span>
      )}
      <button
        onClick={() => setOpen(!open)}
        title="Filtrar o mapa"
        aria-expanded={open}
        className={`rounded-xl border bg-white p-2 shadow-sm transition hover:text-violet-600 ${
          open || active || !showLinks ? 'border-violet-300 text-violet-600' : 'border-slate-200 text-slate-500'
        }`}
      >
        <ListFilter size={15} />
      </button>
      {open && (
        <div className="absolute top-full right-0 z-10 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1.5 text-[13px] shadow-lg">
          <p className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Destacar</p>
          {FILTERS.map((f) => (
            <Option key={f.id} on={filter === f.id} onClick={() => onFilter(filter === f.id ? null : f.id)}>
              {f.label}
            </Option>
          ))}
          <div className="my-1.5 border-t border-slate-100" />
          <Option on={showLinks} onClick={() => onShowLinks(!showLinks)}>
            Mostrar conexões
          </Option>
        </div>
      )}
    </div>
  )
}

function Option({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition ${
        on ? 'font-medium text-violet-700' : 'text-slate-600'
      } hover:bg-violet-50`}
    >
      {children}
      {on && <Check size={14} />}
    </button>
  )
}
