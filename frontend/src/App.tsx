import { useCallback, useEffect, useState } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { Sidebar } from './components/Sidebar'
import { MapView } from './components/MapView'
import { Button } from './components/Dialog'
import { SearchDialog } from './components/SearchDialog'
import { SettingsDialog } from './components/SettingsDialog'
import { api } from './lib/api'
import { useFileEvents } from './lib/events'
import { useNavigation } from './lib/navigation'
import type { WorkspaceInfo } from './lib/types'

const ACTIVE_KEY = 'skillstudy.activeWorkspace'

export default function App() {
  const [workspaces, setWorkspaces] = useState<WorkspaceInfo[] | null>(null)
  const nav = useNavigation()
  const activeId = nav.route.workspace
  const [toast, setToast] = useState<string | null>(null)
  const [settings, setSettings] = useState(false)
  const [searching, setSearching] = useState(false)
  const [closed, setClosed] = useState(false)
  const [offline, setOffline] = useState(false)

  const showError = useCallback((msg: string) => setToast(msg), [])

  const refreshWorkspaces = useCallback(async () => {
    try {
      setWorkspaces(await api.listWorkspaces())
      setOffline(false)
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

  // Without a valid workspace in the address, open the last one used.
  const { replace } = nav
  useEffect(() => {
    if (!workspaces) return
    const exists = (id: string | null) => workspaces.some((w) => w.id === id)
    if (activeId && exists(activeId)) {
      localStorage.setItem(ACTIVE_KEY, activeId)
      return
    }
    const last = localStorage.getItem(ACTIVE_KEY)
    replace(exists(last) ? last : (workspaces[0]?.id ?? null))
  }, [workspaces, activeId, replace])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // In the Markdown editor Ctrl+K inserts a link (and prevents the default).
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      setSettings(false)
      setSearching(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 5000)
    return () => window.clearTimeout(t)
  }, [toast])

  const createWorkspace = async (name: string) => {
    try {
      const info = await api.createWorkspace(name)
      await refreshWorkspaces()
      nav.open(info.id)
    } catch (e) {
      showError((e as Error).message)
    }
  }

  const imported = async (added: WorkspaceInfo[]) => {
    setSettings(false)
    await refreshWorkspaces()
    if (added[0]) nav.open(added[0].id)
    setToast(added.length === 1 ? `“${added[0].name}” importado` : `${added.length} espaços importados`)
  }

  const quit = () => {
    setSettings(false)
    setClosed(true) // closing the map saves whatever is pending
    window.setTimeout(() => api.shutdown().catch(() => {}), 600)
  }

  if (closed) {
    return (
      <CenterMessage title="Skill Study encerrado">
        Pode fechar esta aba; para voltar, use o atalho do Skill Study.
      </CenterMessage>
    )
  }

  const active = workspaces?.find((w) => w.id === activeId)

  return (
    <div className="flex h-full">
      <Sidebar
        workspaces={workspaces ?? []}
        activeId={activeId}
        onSelect={(id) => id !== activeId && nav.open(id)}
        onCreate={createWorkspace}
        onOpenSettings={() => setSettings(true)}
        onSearch={() => setSearching(true)}
      />

      <main className="relative flex-1">
        {offline ? (
          <CenterMessage title="Servidor local indisponível">
            Abra o app pelo atalho do Skill Study (ou, na pasta backend, com{' '}
            <code className="rounded bg-slate-100 px-1">go run ./cmd/skillstudy</code>) e tente novamente.
            <div className="mt-4">
              <Button variant="primary" onClick={refreshWorkspaces}>
                Tentar novamente
              </Button>
            </div>
          </CenterMessage>
        ) : active ? (
          <ReactFlowProvider key={active.id}>
            <MapView
              workspaceId={active.id}
              focus={nav.focus}
              onVisit={(topic) => nav.visited(active.id, topic)}
              onOpen={nav.open}
              canGoBack={nav.canGoBack}
              canGoForward={nav.canGoForward}
              onError={showError}
            />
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

      {settings && <SettingsDialog active={active} onImported={imported} onQuit={quit} onClose={() => setSettings(false)} />}
      {searching && <SearchDialog onOpen={nav.open} onClose={() => setSearching(false)} />}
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
