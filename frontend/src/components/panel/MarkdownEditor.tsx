import { useEffect, useRef, type ReactNode } from 'react'
import { Bold, Code, Heading2, Heading3, Italic, Link2, List, ListOrdered, Quote, SquareCode, Table } from 'lucide-react'

interface Props {
  value: string
  onChange: (value: string) => void
  placeholder?: string
}

type Edit = (text: string, start: number, end: number) => { insert: string; from: number; to: number; select?: [number, number] }

/** Wraps the selection, e.g. **bold**; with nothing selected inserts a placeholder and selects it. */
const wrap =
  (before: string, after: string, placeholder: string): Edit =>
  (text, start, end) => {
    const inner = text.slice(start, end) || placeholder
    return {
      insert: before + inner + after,
      from: start,
      to: end,
      select: [start + before.length, start + before.length + inner.length],
    }
  }

/** Adds a prefix to every selected line, e.g. "- " for a list. */
const prefixLines =
  (prefix: (i: number) => string): Edit =>
  (text, start, end) => {
    const from = text.lastIndexOf('\n', start - 1) + 1
    const lineEnd = text.indexOf('\n', end)
    const to = lineEnd === -1 ? text.length : lineEnd
    const insert = text
      .slice(from, to)
      .split('\n')
      .map((line, i) => prefix(i) + line)
      .join('\n')
    return { insert, from, to, select: [from + insert.length, from + insert.length] }
  }

/** Inserts a block on its own lines. */
const block =
  (content: string, selectFrom: number, selectLength: number): Edit =>
  (text, start, end) => {
    const needsBreak = start > 0 && text[start - 1] !== '\n'
    const lead = needsBreak ? '\n\n' : ''
    const insert = `${lead}${content}\n`
    const s = start + lead.length + selectFrom
    return { insert, from: start, to: end, select: [s, s + selectLength] }
  }

const TABLE = '| Coluna | Coluna |\n| --- | --- |\n| | |'

const ACTIONS: { title: string; icon: ReactNode; edit: Edit; key?: string }[] = [
  { title: 'Negrito (Ctrl+B)', icon: <Bold size={15} />, edit: wrap('**', '**', 'texto'), key: 'b' },
  { title: 'Itálico (Ctrl+I)', icon: <Italic size={15} />, edit: wrap('_', '_', 'texto'), key: 'i' },
  { title: 'Título', icon: <Heading2 size={15} />, edit: prefixLines(() => '## ') },
  { title: 'Subtítulo', icon: <Heading3 size={15} />, edit: prefixLines(() => '### ') },
  { title: 'Lista', icon: <List size={15} />, edit: prefixLines(() => '- ') },
  { title: 'Lista numerada', icon: <ListOrdered size={15} />, edit: prefixLines((i) => `${i + 1}. `) },
  { title: 'Citação', icon: <Quote size={15} />, edit: prefixLines(() => '> ') },
  { title: 'Código no texto', icon: <Code size={15} />, edit: wrap('`', '`', 'código') },
  { title: 'Bloco de código', icon: <SquareCode size={15} />, edit: block('```\ncódigo\n```', 4, 6) },
  { title: 'Link (Ctrl+K)', icon: <Link2 size={15} />, edit: wrap('[', '](https://)', 'texto do link'), key: 'k' },
  { title: 'Tabela', icon: <Table size={15} />, edit: block(TABLE, 2, 6) },
]

/** Plain Markdown editing with a small formatting toolbar. The file keeps exactly what is typed. */
export function MarkdownEditor({ value, onChange, placeholder }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)

  // Grow with the content so the panel, not the textarea, scrolls.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [value])

  useEffect(() => ref.current?.focus(), [])

  const apply = (edit: Edit) => {
    const el = ref.current
    if (!el) return
    const { insert, from, to, select } = edit(el.value, el.selectionStart, el.selectionEnd)
    el.focus()
    el.setSelectionRange(from, to)
    // execCommand keeps the browser's undo history (Ctrl+Z); fall back if unsupported.
    if (!document.execCommand('insertText', false, insert)) {
      el.setRangeText(insert, from, to, 'end')
      onChange(el.value)
    }
    if (select) el.setSelectionRange(select[0], select[1])
  }

  return (
    <div className="flex flex-col">
      <div className="sticky top-0 z-10 -mx-1 mb-2 flex flex-wrap gap-0.5 rounded-lg border border-slate-200 bg-white/95 p-1 backdrop-blur">
        {ACTIONS.map((a) => (
          <button
            key={a.title}
            title={a.title}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => apply(a.edit)}
            className="rounded-md p-1.5 text-slate-500 transition hover:bg-violet-50 hover:text-violet-600"
          >
            {a.icon}
          </button>
        ))}
      </div>
      <textarea
        ref={ref}
        value={value}
        placeholder={placeholder}
        spellCheck
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (!(e.ctrlKey || e.metaKey)) return
          const action = ACTIONS.find((a) => a.key === e.key.toLowerCase())
          if (action) {
            e.preventDefault()
            apply(action.edit)
          }
        }}
        className="min-h-[260px] w-full resize-none rounded-lg border border-slate-200 bg-slate-50/60 px-3.5 py-3 font-mono text-[13px] leading-relaxed text-slate-700 outline-none transition focus:border-violet-300 focus:bg-white focus:ring-3 focus:ring-violet-100"
      />
    </div>
  )
}
