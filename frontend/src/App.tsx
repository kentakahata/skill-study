import { useCallback, useEffect, useState } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { Sidebar } from './components/Sidebar'
import { MapView } from './components/MapView'
import { Button, Dialog } from './components/Dialog'
import { api } from './lib/api'
import { useFileEvents } from './lib/events'
import type { WorkspaceInfo } from './lib/types'

const ACTIVE_KEY = 'skillstudy.activeWorkspace'

export default function App() {
  const [workspaces, setWorkspaces] = useState<WorkspaceInfo[] | null>(null)
  const [activeId, setActiveId] = useState<string | null>(() => localStorage.getItem(ACTIVE_KEY))
  const [toast, setToast] = useState<string | null>(null)
  const [settings, setSettings] = useState<{ dataDir: string } | null>(null)
  const [offline, setOffline] = useState(false)

  const showError = useCallback((msg: string) => setToast(msg), [])

  const refreshWorkspaces = useCallback(async () => {
    try {
      const list = await api.listWorkspaces()
      setWorkspaces(list)
      setOffline(false)
      setActiveId((current) => (current && list.some((w) => w.id === current) ? current : (list[0]?.id ?? null)))
    } catch {
      setOffline(true)
    }
  }, [])

  useEffect(() => {
    refreshWorkspaces()
  }, [refreshWorkspaces])

  // A workspace created or renamed outside the app (for example, by Claude Code).
  useFileEvents((events) => {
    if (events.some((e) => e.type === 'workspaces' || e.type === 'resync')) refreshWorkspaces()
  })

  useEffect(() => {
    if (activeId) localStorage.setItem(ACTIVE_KEY, activeId)
  }, [activeId])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 5000)
    return () => window.clearTimeout(t)
  }, [toast])

  const createWorkspace = async (name: string) => {
    try {
      const info = await api.createWorkspace(name)
      await refreshWorkspaces()
      setActiveId(info.id)
    } catch (e) {
      showError((e as Error).message)
    }
  }

  const openSettings = async () => {
    try {
      setSettings(await api.config())
    } catch (e) {
      showError((e as Error).message)
    }
  }

  const active = workspaces?.find((w) => w.id === activeId)

  return (
    <div className="flex h-full">
      <Sidebar
        workspaces={workspaces ?? []}
        activeId={activeId}
        onSelect={setActiveId}
        onCreate={createWorkspace}
        onOpenSettings={openSettings}
      />

      <main className="relative flex-1">
        {offline ? (
          <CenterMessage title="Servidor local indisponível">
            Inicie o backend (<code className="rounded bg-slate-100 px-1">go run ./cmd/skillstudy</code> na pasta
            backend) e recarregue a página.
            <div className="mt-4">
              <Button variant="primary" onClick={refreshWorkspaces}>
                Tentar novamente
              </Button>
            </div>
          </CenterMessage>
        ) : active ? (
          <ReactFlowProvider key={active.id}>
            <MapView workspaceId={active.id} onError={showError} />
          </ReactFlowProvider>
        ) : workspaces ? (
          <CenterMessage title="Nenhum espaço selecionado">
            Crie um espaço de conhecimento com o botão + na barra lateral.
          </CenterMessage>
        ) : null}

        {toast && (
          <div className="absolute bottom-5 left-1/2 z-40 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm text-white shadow-lg">
            {toast}
          </div>
        )}
      </main>

      {settings && (
        <Dialog
          title="Configurações"
          onClose={() => setSettings(null)}
          actions={
            <Button variant="primary" onClick={() => setSettings(null)}>
              Fechar
            </Button>
          }
        >
          <p className="mb-2">Pasta de conhecimento:</p>
          <code className="block break-all rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">{settings.dataDir}</code>
          <p className="mt-3">
            Cada espaço é uma pasta com <code>map.json</code> (tópicos e conexões), <code>layout.json</code> (posições) e
            uma pasta por tópico. Tópicos excluídos vão para <code>.trash</code>.
          </p>
        </Dialog>
      )}
    </div>
  )
}

function CenterMessage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center p-8">
      <div className="max-w-sm text-center">
        <h2 className="mb-2 text-base font-semibold text-slate-800">{title}</h2>
        <div className="text-sm text-slate-500">{children}</div>
      </div>
    </div>
  )
}
