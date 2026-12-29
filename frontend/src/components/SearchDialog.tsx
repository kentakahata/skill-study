import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, FileText, Link2, NotebookPen, Search, Waypoints } from 'lucide-react'
import { api, type SearchHit, type TopicFileName } from '../lib/api'

const DEBOUNCE = 120

const FILES = {
  content: { label: 'Conteúdo', Icon: BookOpen },
  notes: { label: 'Anotações', Icon: NotebookPen },
  references: { label: 'Referências', Icon: Link2 },
} as const

interface Props {
  onOpen: (workspace: string, topic: string | null, tab?: TopicFileName) => void
  onClose: () => void
}

/** Search over every workspace: names, topic titles and study files. */
export function SearchDialog({ onOpen, onClose }: Props) {
  const [query, setQuery] = useState('')
  // The search these hits belong to; null while nothing was searched.
  const [result, setResult] = useState<{ query: string; hits: SearchHit[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [index, setIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const q = query.trim()
    if (!q) {
      setResult(null)
      setError(null)
      return
    }
    let cancelled = false
    const timer = window.setTimeout(async () => {
      try {
        const hits = await api.search(q)
        if (cancelled) return
        setResult({ query: q, hits })
        setError(null)
        setIndex(0)
      } catch (e) {
        if (!cancelled) setError((e as Error).message)
      }
    }, DEBOUNCE)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query])

  const hits = result?.hits ?? []
  const words = useMemo(() => (result?.query ?? '').split(/\s+/).filter(Boolean), [result])

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [index])

  const choose = (hit: SearchHit | undefined) => {
    if (!hit) return
    onOpen(hit.workspace, hit.topic ?? null, hit.file)
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center bg-slate-900/20 px-4 pt-[12vh] backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-label="Buscar"
        className="flex h-fit max-h-[70vh] w-[600px] max-w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
      >
        <div className="flex items-center gap-3 border-b border-slate-100 px-4">
          <Search size={17} className="shrink-0 text-slate-400" />
          <input
            autoFocus
            value={query}
            placeholder="Buscar em todos os espaços…"
            aria-label="Buscar em todos os espaços"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose()
              else if (e.key === 'Enter') choose(hits[index])
              else if (e.key === 'ArrowDown') setIndex((i) => Math.min(i + 1, hits.length - 1))
              else if (e.key === 'ArrowUp') setIndex((i) => Math.max(i - 1, 0))
              else return
              e.preventDefault()
            }}
            className="w-full bg-transparent py-3.5 text-[15px] text-slate-800 outline-none placeholder:text-slate-400"
          />
        </div>

        <div ref={listRef} role="listbox" className="overflow-y-auto p-2">
          {error ? (
            <p className="px-3 py-6 text-center text-sm text-rose-600">Não foi possível buscar: {error}</p>
          ) : !result ? (
            <p className="px-3 py-6 text-center text-sm text-slate-400">
              Procura em títulos, conteúdos, anotações e referências.
            </p>
          ) : hits.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-slate-400">Nada encontrado para “{result.query}”.</p>
          ) : (
            hits.map((h, i) => {
              const file = h.file && FILES[h.file]
              const Icon = file ? file.Icon : h.topic ? FileText : Waypoints
              return (
                <button
                  key={`${h.workspace}/${h.topic}/${h.file}`}
                  role="option"
                  aria-selected={i === index}
                  onMouseMove={() => setIndex(i)}
                  onClick={() => choose(h)}
                  className={`flex w-full items-start gap-3 rounded-xl px-3 py-2 text-left ${i === index ? 'bg-violet-50' : ''}`}
                >
                  <Icon size={16} className={`mt-0.5 shrink-0 ${i === index ? 'text-violet-600' : 'text-slate-400'}`} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate text-sm font-medium text-slate-800">
                        <Highlight text={h.title ?? h.workspaceName} words={words} />
                      </span>
                      <span className="ml-auto shrink-0 text-[11px] text-slate-400">
                        {h.topic ? h.workspaceName : 'Espaço'}
                        {file && ` · ${file.label}`}
                      </span>
                    </span>
                    {h.snippet && (
                      <span className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-500">
                        <Highlight text={h.snippet} words={words} />
                      </span>
                    )}
                  </span>
                </button>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}

// One output character per input character, so positions match the original text.
const fold = (chars: string[]) =>
  chars.map((c) => c.toLowerCase().normalize('NFD')[0] ?? c).join('')

function Highlight({ text, words }: { text: string; words: string[] }) {
  const chars = text.split('')
  const folded = fold(chars)
  const marked = new Array<boolean>(chars.length).fill(false)
  for (const w of words) {
    const word = fold(w.split(''))
    for (let at = folded.indexOf(word); at >= 0; at = folded.indexOf(word, at + word.length)) {
      marked.fill(true, at, at + word.length)
    }
  }
  const parts: { on: boolean; text: string }[] = []
  chars.forEach((c, i) => {
    const last = parts[parts.length - 1]
    if (last && last.on === marked[i]) last.text += c
    else parts.push({ on: marked[i], text: c })
  })
  return parts.map((p, i) =>
    p.on ? (
      <mark key={i} className="rounded-sm bg-violet-200/70 text-inherit">
        {p.text}
      </mark>
    ) : (
      p.text
    ),
  )
}
