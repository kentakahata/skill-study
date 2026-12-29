import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { api, type FileVersion, type TopicFileName } from '../../lib/api'
import { diffLines } from '../../lib/diff'
import { MarkdownView } from './MarkdownView'

const ORIGINS = {
  inicial: 'Primeira versão registrada',
  app: 'Editado no app',
  externa: 'Editado fora do app (IA ou outro programa)',
} as const

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

interface Props {
  workspaceId: string
  topicId: string
  file: TopicFileName
  baseDir: string
  /** Saves pending edits, so the list is complete. */
  prepare: () => Promise<unknown>
  /** Resolves to false when the version could not be restored. */
  onRestore: (text: string) => Promise<boolean>
  onClose: () => void
}

/** Earlier versions of one study file, what changed in each one, and restoring. */
export function HistoryView({ workspaceId, topicId, file, baseDir, prepare, onRestore, onClose }: Props) {
  const [versions, setVersions] = useState<FileVersion[] | null>(null)
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const [texts, setTexts] = useState<{ text: string; previous: string } | null>(null)
  const [mode, setMode] = useState<'changes' | 'text'>('changes')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    prepare()
      .then(() => api.listVersions(workspaceId, topicId, file))
      .then(
        (list) => !cancelled && setVersions(list),
        (e: Error) => !cancelled && setError(e.message),
      )
    return () => {
      cancelled = true
    }
  }, [workspaceId, topicId, file]) // prepare is only needed once, when the list opens

  const version = openIndex === null ? undefined : versions?.[openIndex]
  const older = openIndex === null ? undefined : versions?.[openIndex + 1]

  useEffect(() => {
    if (!version) return
    let cancelled = false
    setTexts(null)
    const read = (v: FileVersion | undefined) => (v ? api.readVersion(workspaceId, topicId, file, v.id) : Promise.resolve(''))
    Promise.all([read(version), read(older)]).then(
      ([text, previous]) => !cancelled && setTexts({ text, previous }),
      (e: Error) => !cancelled && setError(e.message),
    )
    return () => {
      cancelled = true
    }
  }, [version, older, workspaceId, topicId, file])

  const diff = useMemo(() => (texts ? diffLines(texts.previous, texts.text) : []), [texts])

  const restore = async () => {
    if (!texts) return
    setBusy(true)
    if (await onRestore(texts.text)) onClose()
    else {
      setError('Não foi possível restaurar agora: o arquivo mudou ou não pôde ser salvo. Volte ao texto e tente de novo.')
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <button
          onClick={() => (version ? setOpenIndex(null) : onClose())}
          className="-ml-2 flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
        >
          <ArrowLeft size={15} /> {version ? 'Todas as versões' : 'Voltar ao texto'}
        </button>
        {version && openIndex !== 0 && (
          <button
            onClick={restore}
            disabled={!texts || busy}
            title="O texto atual continua guardado no histórico"
            className="flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-violet-700 disabled:opacity-60"
          >
            <RotateCcw size={14} /> Restaurar
          </button>
        )}
      </div>

      {error && <p className="mb-3 text-sm text-rose-600">{error}</p>}

      {!version ? (
        versions === null ? (
          !error && <p className="text-sm text-slate-400">Carregando…</p>
        ) : versions.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">Ainda não há versões. Elas aparecem conforme você ou a IA editam o texto.</p>
        ) : (
          <ul className="space-y-1">
            {versions.map((v, i) => (
              <li key={v.id}>
                <button
                  onClick={() => {
                    setMode('changes')
                    setOpenIndex(i)
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-violet-50"
                >
                  <span className={`h-2 w-2 shrink-0 rounded-full ${v.origin === 'externa' ? 'bg-blue-400' : 'bg-violet-400'}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-slate-800">
                      {formatDate(v.time)}
                      {i === 0 && <span className="ml-2 text-xs text-slate-400">atual</span>}
                    </span>
                    <span className="block text-xs text-slate-400">{ORIGINS[v.origin]}</span>
                  </span>
                  <ChevronRight size={15} className="text-slate-300" />
                </button>
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
          <p className="text-sm font-medium text-slate-800">{formatDate(version.time)}</p>
          <p className="mb-3 text-xs text-slate-400">{ORIGINS[version.origin]}</p>
          <div className="mb-3 flex w-fit rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
            {(['changes', 'text'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`rounded-md px-2.5 py-1 transition ${mode === m ? 'bg-white text-violet-700 shadow-sm' : 'text-slate-500'}`}
              >
                {m === 'changes' ? 'O que mudou' : 'Texto completo'}
              </button>
            ))}
          </div>
          {!texts ? (
            !error && <p className="text-sm text-slate-400">Carregando…</p>
          ) : mode === 'text' ? (
            <MarkdownView text={texts.text} baseDir={baseDir} />
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 py-1 font-mono text-xs leading-relaxed">
              {diff.map((l, i) =>
                l.type === 'gap' ? (
                  <div key={i} className="bg-slate-50 px-3 text-slate-400">⋯</div>
                ) : (
                  <div
                    key={i}
                    className={`flex gap-2 px-3 break-words whitespace-pre-wrap ${
                      l.type === 'added'
                        ? 'bg-emerald-50 text-emerald-900'
                        : l.type === 'removed'
                          ? 'bg-rose-50 text-rose-900'
                          : 'text-slate-500'
                    }`}
                  >
                    <span className="shrink-0 select-none">{l.type === 'added' ? '+' : l.type === 'removed' ? '−' : ' '}</span>
                    <span className="min-w-0 flex-1">{l.text || ' '}</span>
                  </div>
                ),
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
