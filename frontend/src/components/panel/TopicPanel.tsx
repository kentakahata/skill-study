import { useState } from 'react'
import { AlertTriangle, ArrowLeft, ArrowRight, Check, ChevronRight, CloudOff, History, Loader2, Pencil, Sparkles, X } from 'lucide-react'
import type { TopicFileName } from '../../lib/api'
import { useTopicFiles, type SaveStatus } from '../../lib/useTopicFiles'
import { HistoryView } from './HistoryView'
import { MarkdownEditor } from './MarkdownEditor'
import { MarkdownView } from './MarkdownView'
import { NotesEditor } from './NotesEditor'

const TABS: { name: TopicFileName; label: string }[] = [
  { name: 'content', label: 'Conteúdo' },
  { name: 'notes', label: 'Anotações' },
  { name: 'references', label: 'Referências' },
]

export interface TopicRef {
  id: string
  title: string
}

/** A topic linked to the open one. */
export interface RelatedTopic {
  /** Topic ID, or "<workspace>:<topic>" for another workspace. */
  id: string
  title: string
  label: string
  /** The link starts at the other topic: "Embeddings usado em (this one)". */
  incoming: boolean
}

interface Props {
  workspaceId: string
  topicId: string
  title: string
  /** From the top-level topic down to the parent. */
  path: TopicRef[]
  related: RelatedTopic[]
  tab: TopicFileName
  onTab: (tab: TopicFileName) => void
  onOpenTopic: (id: string) => void
  canGoBack: boolean
  canGoForward: boolean
  /** The topic was proposed by an AI tool and not accepted yet. */
  suggested: boolean
  onAccept: () => void
  onReject: () => void
  onClose: () => void
}

/** Side panel with the study files of the selected topic. */
export function TopicPanel(props: Props) {
  // Remount per topic: pending saves of the previous topic are flushed on unmount.
  return <PanelBody key={`${props.workspaceId}/${props.topicId}`} {...props} />
}

function PanelBody(props: Props) {
  const { workspaceId, topicId, title, path, related, tab, onTab, onOpenTopic, suggested, onAccept, onReject, onClose } = props
  const { files, loadError, status, conflicts, revision, edit, flush, restore, resolveConflict } = useTopicFiles(workspaceId, topicId)
  // The tab whose history is open; choosing another tab leaves it.
  const [historyTab, setHistoryTab] = useState<TopicFileName | null>(null)
  const showHistory = historyTab === tab
  const baseDir = `workspaces/${workspaceId}/topics/${topicId}/`

  return (
    <aside className="flex h-full w-[440px] shrink-0 flex-col border-l border-slate-200 bg-white">
      <header className="px-6 pt-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {path.length > 0 && (
              <p className="mb-1 flex flex-wrap items-center gap-0.5 text-xs text-slate-400">
                {path.map((p, i) => (
                  <span key={p.id} className="flex items-center gap-0.5">
                    {i > 0 && <ChevronRight size={11} />}
                    <button onClick={() => onOpenTopic(p.id)} className="transition hover:text-violet-600">
                      {p.title}
                    </button>
                  </span>
                ))}
              </p>
            )}
            <h2 className="text-lg leading-snug font-semibold tracking-tight text-slate-900">{title}</h2>
          </div>
          <div className="-mr-2 flex shrink-0">
            <HeaderButton title="Tópico anterior (Alt+←)" disabled={!props.canGoBack} onClick={() => window.history.back()}>
              <ArrowLeft size={16} />
            </HeaderButton>
            <HeaderButton title="Próximo tópico (Alt+→)" disabled={!props.canGoForward} onClick={() => window.history.forward()}>
              <ArrowRight size={16} />
            </HeaderButton>
            <HeaderButton title="Fechar painel" onClick={onClose}>
              <X size={17} />
            </HeaderButton>
          </div>
        </div>

        {related.length > 0 && (
          <div className="mt-2.5 flex max-h-[60px] flex-wrap gap-1.5 overflow-y-auto">
            {related.map((r, i) => (
              <button
                key={i}
                onClick={() => onOpenTopic(r.id)}
                title={
                  !r.label ? `Conectado a ${r.title}` : r.incoming ? `${r.title} ${r.label} ${title}` : `${title} ${r.label} ${r.title}`
                }
                className="rounded-full border border-blue-100 bg-blue-50/50 px-2.5 py-0.5 text-xs text-blue-700 transition hover:border-blue-300"
              >
                {r.label && !r.incoming && <span className="text-blue-400">{r.label} </span>}
                {r.title}
                {r.label && r.incoming && <span className="text-blue-400"> {r.label} →</span>}
              </button>
            ))}
          </div>
        )}

        {suggested && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-dashed border-violet-300 bg-violet-50/60 py-1.5 pr-1.5 pl-3 text-xs text-violet-800">
            <Sparkles size={13} className="shrink-0" />
            <span className="flex-1">Tópico sugerido pela IA</span>
            <button onClick={onAccept} className="rounded-lg bg-violet-600 px-2.5 py-1 font-medium text-white hover:bg-violet-700">
              Aceitar
            </button>
            <button onClick={onReject} className="rounded-lg px-2 py-1 font-medium text-violet-700 hover:bg-violet-100">
              Descartar
            </button>
          </div>
        )}

        <nav className="mt-4 flex items-center gap-5 border-b border-slate-100">
          {TABS.map((t) => (
            <button
              key={t.name}
              onClick={() => {
                setHistoryTab(null)
                onTab(t.name)
              }}
              className={`-mb-px border-b-2 pb-2.5 text-sm transition ${
                tab === t.name
                  ? 'border-violet-600 font-medium text-violet-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
          <span className="ml-auto flex items-center gap-2 pb-2">
            <StatusBadge status={status[tab]} />
            <button
              onClick={() => setHistoryTab(showHistory ? null : tab)}
              title="Histórico de alterações"
              aria-pressed={showHistory}
              className={`rounded-md p-1 transition hover:bg-violet-50 hover:text-violet-600 ${
                showHistory ? 'bg-violet-50 text-violet-600' : 'text-slate-400'
              }`}
            >
              <History size={15} />
            </button>
          </span>
        </nav>
      </header>

      <div className="flex-1 overflow-y-auto px-6 pt-4 pb-10">
        {loadError ? (
          <p className="text-sm text-rose-600">Não foi possível abrir os arquivos: {loadError}</p>
        ) : !files ? (
          <p className="text-sm text-slate-400">Carregando…</p>
        ) : (
          <>
            {conflicts[tab] && (
              <ConflictBanner
                notes={tab === 'notes'}
                onTheirs={() => resolveConflict(tab, 'theirs')}
                onMine={() => resolveConflict(tab, 'mine')}
              />
            )}
            {showHistory ? (
              <HistoryView
                key={tab}
                workspaceId={workspaceId}
                topicId={topicId}
                file={tab}
                baseDir={baseDir}
                prepare={() => flush()}
                onRestore={(text) => restore(tab, text)}
                onClose={() => setHistoryTab(null)}
              />
            ) : tab === 'notes' ? (
              <NotesEditor key={revision.notes} initial={files.notes.text} onChange={(md) => edit('notes', md)} />
            ) : (
              <MarkdownDoc
                key={`${tab}-${revision[tab]}`}
                text={files[tab].text}
                baseDir={baseDir}
                onChange={(v) => edit(tab, v)}
                onDone={() => flush()}
                empty={
                  tab === 'content'
                    ? 'Ainda não há conteúdo sobre este tópico.'
                    : 'Nenhuma referência ainda. Adicione links, artigos, livros ou vídeos.'
                }
                placeholder={
                  tab === 'content'
                    ? '# Título\n\nExplique o assunto, com exemplos, listas, tabelas e código…'
                    : '- [Documentação oficial](https://…) — o que tem de útil\n- Livro: Título, Autor'
                }
              />
            )}
          </>
        )}
      </div>
    </aside>
  )
}

function HeaderButton({
  title,
  disabled,
  onClick,
  children,
}: {
  title: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      disabled={disabled}
      className="rounded-lg p-1.5 text-slate-400 transition enabled:hover:bg-slate-100 enabled:hover:text-slate-700 disabled:opacity-35"
    >
      {children}
    </button>
  )
}

function MarkdownDoc({
  text,
  baseDir,
  onChange,
  onDone,
  empty,
  placeholder,
}: {
  text: string
  baseDir: string
  onChange: (v: string) => void
  onDone: () => void
  empty: string
  placeholder: string
}) {
  const [editing, setEditing] = useState(false)
  const blank = text.trim() === '' || /^#[^\n]*\s*$/.test(text.trim()) // only a title

  if (editing) {
    return (
      <div>
        <MarkdownEditor value={text} onChange={onChange} placeholder={placeholder} />
        <div className="mt-3 flex justify-end">
          <button
            onClick={() => {
              onDone()
              setEditing(false)
            }}
            className="flex items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-1.5 text-sm font-medium text-white transition hover:bg-violet-700"
          >
            <Check size={15} /> Concluir
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="group relative">
      <button
        onClick={() => setEditing(true)}
        className="absolute top-0 right-0 z-10 flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-500 shadow-sm transition hover:border-violet-300 hover:text-violet-600"
      >
        <Pencil size={13} /> Editar
      </button>
      {blank ? (
        <div className="pt-10 text-center">
          {text.trim() && <MarkdownView text={text} baseDir={baseDir} />}
          <p className="mt-4 text-sm text-slate-400">{empty}</p>
          <button
            onClick={() => setEditing(true)}
            className="mt-3 rounded-lg bg-violet-50 px-3.5 py-2 text-sm font-medium text-violet-700 transition hover:bg-violet-100"
          >
            Começar a escrever
          </button>
        </div>
      ) : (
        <div onDoubleClick={() => setEditing(true)}>
          <MarkdownView text={text} baseDir={baseDir} />
        </div>
      )}
    </div>
  )
}

function StatusBadge({ status }: { status: SaveStatus }) {
  const map = {
    saved: { icon: <Check size={12} />, text: 'Salvo', cls: 'text-slate-400' },
    pending: { icon: <Loader2 size={12} className="animate-spin" />, text: 'Salvando…', cls: 'text-slate-400' },
    saving: { icon: <Loader2 size={12} className="animate-spin" />, text: 'Salvando…', cls: 'text-slate-400' },
    error: { icon: <CloudOff size={12} />, text: 'Não salvo', cls: 'text-rose-500' },
    conflict: { icon: <AlertTriangle size={12} />, text: 'Conflito', cls: 'text-amber-600' },
  }[status]
  return (
    <span className={`flex items-center gap-1 text-[11px] ${map.cls}`}>
      {map.icon}
      {map.text}
    </span>
  )
}

function ConflictBanner({ notes, onTheirs, onMine }: { notes: boolean; onTheirs: () => void; onMine: () => void }) {
  return (
    <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
      <p className="mb-2.5 flex items-start gap-2">
        <AlertTriangle size={16} className="mt-0.5 shrink-0" />
        <span>
          Este arquivo foi alterado fora do app (por exemplo, pelo Claude Code) enquanto você editava.
          {notes ? ' Suas anotações não foram sobrescritas.' : ' Nada foi sobrescrito.'}
        </span>
      </p>
      <div className="flex gap-2">
        <button onClick={onTheirs} className="rounded-lg bg-white px-3 py-1.5 font-medium ring-1 ring-amber-200 hover:bg-amber-100">
          Usar a versão do arquivo
        </button>
        <button onClick={onMine} className="rounded-lg px-3 py-1.5 font-medium text-amber-800 hover:bg-amber-100">
          Manter a minha
        </button>
      </div>
    </div>
  )
}
