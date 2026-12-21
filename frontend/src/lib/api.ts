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

async function saveTopicFile(
  ws: string,
  topic: string,
  name: TopicFileName,
  text: string,
  baseVersion: string,
  force = false,
  keepalive = false,
): Promise<SaveResult> {
  const res = await fetch(`/api/workspaces/${ws}/topics/${topic}/files/${name}`, {
    method: 'PUT',
    keepalive,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, baseVersion, force }),
  })
  const data = await res.json().catch(() => null)
  if (res.status === 409 && data?.current) return { ok: false, current: data.current }
  if (!res.ok) throw new Error(data?.error ?? `Erro ${res.status}`)
  return { ok: true, version: data.version }
}

export const api = {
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
