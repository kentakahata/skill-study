import { useEffect, useRef, useState } from 'react'
import { Download, Loader2, Power, Upload } from 'lucide-react'
import { api } from '../lib/api'
import type { WorkspaceInfo } from '../lib/types'
import { Button, Dialog } from './Dialog'

interface Props {
  active: WorkspaceInfo | undefined
  onImported: (added: WorkspaceInfo[]) => void
  onQuit: () => void
  onClose: () => void
}

export function SettingsDialog({ active, onImported, onQuit, onClose }: Props) {
  const [dataDir, setDataDir] = useState('…')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    api.config().then(
      (c) => setDataDir(c.dataDir),
      (e: Error) => setError(e.message),
    )
  }, [])

  const importFile = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      onImported(await api.importZip(file))
    } catch (e) {
      setError(`Não foi possível importar: ${(e as Error).message}`)
      setBusy(false)
    }
  }

  const row =
    'flex w-full items-center gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-left transition hover:border-violet-300 hover:bg-violet-50/50 disabled:opacity-60'
  return (
    <Dialog
      title="Configurações"
      onClose={onClose}
      actions={
        <>
          <button
            onClick={onQuit}
            className="mr-auto flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
          >
            <Power size={15} /> Encerrar o app
          </button>
          <Button variant="primary" onClick={onClose}>
            Fechar
          </Button>
        </>
      }
    >
      <h3 className="mb-1.5 font-medium text-slate-800">Pasta de conhecimento</h3>
      <code className="block rounded-lg bg-slate-50 px-3 py-2 text-xs break-all text-slate-700">{dataDir}</code>

      <h3 className="mt-5 mb-1.5 font-medium text-slate-800">Exportar e importar</h3>
      <div className="space-y-2">
        {active && (
          <a href={api.exportUrl(active.id)} download className={row}>
            <Download size={16} className="shrink-0 text-violet-600" />
            <span>
              Exportar “{active.name}”<Hint>Um .zip só com este espaço</Hint>
            </span>
          </a>
        )}
        <a href={api.exportUrl()} download className={row}>
          <Download size={16} className="shrink-0 text-violet-600" />
          <span>
            Fazer backup de tudo<Hint>Um .zip com todos os espaços e imagens</Hint>
          </span>
        </a>
        <button disabled={busy} onClick={() => input.current?.click()} className={row}>
          {busy ? (
            <Loader2 size={16} className="shrink-0 animate-spin text-violet-600" />
          ) : (
            <Upload size={16} className="shrink-0 text-violet-600" />
          )}
          <span>
            Importar um .zip<Hint>Entra como espaço novo; nada do que existe é alterado</Hint>
          </span>
        </button>
        <input
          ref={input}
          type="file"
          accept=".zip"
          aria-label="Arquivo .zip para importar"
          className="hidden"
          onChange={(e) => {
            importFile(e.target.files?.[0])
            e.target.value = '' // allows choosing the same file again
          }}
        />
      </div>
      <p className="mt-2 text-xs text-slate-400">Os arquivos exportados incluem suas anotações pessoais.</p>
      {error && <p className="mt-3 text-sm text-rose-600">{error}</p>}
    </Dialog>
  )
}

function Hint({ children }: { children: React.ReactNode }) {
  return <span className="block text-xs text-slate-400">{children}</span>
}
