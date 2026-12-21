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

export const api = {
  config: () => request<{ dataDir: string }>('GET', '/api/config'),
  listWorkspaces: () => request<WorkspaceInfo[]>('GET', '/api/workspaces'),
  createWorkspace: (name: string) => request<WorkspaceInfo>('POST', '/api/workspaces', { name }),
  getWorkspace: (id: string) => request<{ map: KnowledgeMap; layout: Layout }>('GET', `/api/workspaces/${id}`),
  saveMap: (id: string, map: KnowledgeMap) => request<void>('PUT', `/api/workspaces/${id}/map`, map),
  saveLayout: (id: string, layout: Layout, keepalive = false) =>
    request<void>('PUT', `/api/workspaces/${id}/layout`, layout, keepalive),
  trashTopic: (id: string, topic: string) => request<void>('POST', `/api/workspaces/${id}/topics/${topic}/trash`),
}
