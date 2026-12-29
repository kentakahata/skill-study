import type { KnowledgeMap, Layout, WorkspaceInfo } from './types'

async function request<T>(method: string, url: string, body?: unknown, keepalive = false): Promise<T> {
  const res = await fetch(url, {
    method,
    keepalive,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new Error(data?.error ?? `Erro ${res.status}`)
  }
  return res.status === 204 ? (undefined as T) : res.json()
}

export type TopicFileName = 'content' | 'notes' | 'references'

export interface TopicFile {
  text: string
  /** Changes whenever the file changes on disk; empty if it does not exist yet. */
  version: string
}

export type SaveResult = { ok: true; version: string } | { ok: false; current: TopicFile }

export interface FileVersion {
  id: string
  time: string
  /** "externa" is an edit made outside the app, usually by an AI tool. */
  origin: 'inicial' | 'app' | 'externa'
}

export interface SearchHit {
  workspace: string
  workspaceName: string
  /** Missing when the workspace name itself was found. */
  topic?: string
  title?: string
  /** Missing when the title was found. */
  file?: TopicFileName
  snippet?: string
}

/** Which study files of a topic have something written. */
export type TopicSummary = Record<TopicFileName, boolean>

interface SaveOptions {
  force?: boolean
  keepalive?: boolean
  /** The text comes from an earlier version: it gets its own entry in the history. */
  restore?: boolean
}

async function saveTopicFile(
  ws: string,
  topic: string,
  name: TopicFileName,
  text: string,
  baseVersion: string,
  { force = false, keepalive = false, restore = false }: SaveOptions = {},
): Promise<SaveResult> {
  const res = await fetch(`/api/workspaces/${ws}/topics/${topic}/files/${name}`, {
    method: 'PUT',
    keepalive,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, baseVersion, force, restore }),
  })
  const data = await res.json().catch(() => null)
  if (res.status === 409 && data?.current) return { ok: false, current: data.current }
  if (!res.ok) throw new Error(data?.error ?? `Erro ${res.status}`)
  return { ok: true, version: data.version }
}

async function importZip(file: File): Promise<WorkspaceInfo[]> {
  const res = await fetch('/api/import', { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: file })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(data?.error ?? `Erro ${res.status}`)
  return data
}

export const api = {
  search: (q: string) => request<SearchHit[]>('GET', `/api/search?q=${encodeURIComponent(q)}`),
  summary: (ws: string) => request<Record<string, TopicSummary>>('GET', `/api/workspaces/${ws}/summary`),
  listVersions: (ws: string, topic: string, name: TopicFileName) =>
    request<FileVersion[]>('GET', `/api/workspaces/${ws}/topics/${topic}/files/${name}/history`),
  readVersion: (ws: string, topic: string, name: TopicFileName, id: string) =>
    request<{ text: string }>('GET', `/api/workspaces/${ws}/topics/${topic}/files/${name}/history/${id}`).then((r) => r.text),
  /** Address of a .zip with one workspace, or with all of them. */
  exportUrl: (ws?: string) => (ws ? `/api/export?workspace=${ws}` : '/api/export'),
  importZip,
  shutdown: () => fetch('/api/shutdown', { method: 'POST', headers: { 'X-Skill-Study': '1' } }),
  getTopicFiles: (ws: string, topic: string) =>
    request<Record<TopicFileName, TopicFile>>('GET', `/api/workspaces/${ws}/topics/${topic}/files`),
  saveTopicFile,
  config: () => request<{ dataDir: string }>('GET', '/api/config'),
  listWorkspaces: () => request<WorkspaceInfo[]>('GET', '/api/workspaces'),
  createWorkspace: (name: string) => request<WorkspaceInfo>('POST', '/api/workspaces', { name }),
  getWorkspace: (id: string) => request<{ map: KnowledgeMap; layout: Layout }>('GET', `/api/workspaces/${id}`),
  saveMap: (id: string, map: KnowledgeMap) => request<void>('PUT', `/api/workspaces/${id}/map`, map),
  saveLayout: (id: string, layout: Layout, keepalive = false) =>
    request<void>('PUT', `/api/workspaces/${id}/layout`, layout, keepalive),
  trashTopic: (id: string, topic: string) => request<void>('POST', `/api/workspaces/${id}/topics/${topic}/trash`),
}
