import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import { useFileEvents } from './events'
import type { KnowledgeMap, Layout } from './types'

const LAYOUT_SAVE_DELAY = 500

/**
 * Loads one workspace and keeps it in sync with its files.
 * map.json is saved right after each change; layout.json (positions, collapsed
 * topics, mode) is saved after a short pause so dragging does not flood the disk.
 */
export function useWorkspace(id: string, onError: (msg: string) => void) {
  const [map, setMap] = useState<KnowledgeMap | null>(null)
  const [layout, setLayout] = useState<Layout | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  // An external edit left map.json invalid: the last good map stays on screen.
  const [syncError, setSyncError] = useState<string | null>(null)

  const mapRef = useRef<KnowledgeMap | null>(null)
  const layoutRef = useRef<Layout | null>(null)
  const saveChain = useRef<Promise<unknown>>(Promise.resolve())
  const layoutTimer = useRef<number | undefined>(undefined)
  const errorRef = useRef(onError)
  errorRef.current = onError

  const load = useCallback(async (external = false) => {
    try {
      const data = await api.getWorkspace(id)
      const l: Layout = {
        ...data.layout,
        mode: data.layout.mode === 'free' ? 'free' : 'auto',
        positions: data.layout.positions ?? {},
        collapsed: data.layout.collapsed ?? [],
      }
      const m: KnowledgeMap = { ...data.map, topics: data.map.topics ?? [], links: data.map.links ?? [] }
      setSyncError(null)
      setLoadError(null)
      if (!external || JSON.stringify(m) !== JSON.stringify(mapRef.current)) {
        mapRef.current = m
        setMap(m)
      }
      // Positions being dragged and not saved yet win over the file.
      const layoutPending = layoutTimer.current !== undefined
      if (!(external && layoutPending) && (!external || JSON.stringify(l) !== JSON.stringify(layoutRef.current))) {
        layoutRef.current = l
        setLayout(l)
      }
    } catch (e) {
      if (external && mapRef.current) setSyncError((e as Error).message)
      else setLoadError((e as Error).message)
    }
  }, [id])

  useEffect(() => {
    load()
  }, [load])

  // Files edited outside the app (Claude Code, another editor): reload after
  // the app's own pending saves, so they are not undone.
  useFileEvents((events) => {
    const mine = events.some(
      (e) => e.type === 'resync' || ((e.type === 'map' || e.type === 'layout') && e.workspace === id),
    )
    if (mine) saveChain.current.then(() => load(true))
  })

  // Saves run one after another so the file always ends with the latest state.
  // The returned promise resolves to false when the save failed.
  const enqueue = useCallback(
    (save: () => Promise<unknown>): Promise<boolean> => {
      const result = saveChain.current.then(save).then(
        () => true,
        (e: Error) => {
          errorRef.current(`Não foi possível salvar: ${e.message}`)
          load(true) // resync with what is on disk
          return false
        },
      )
      saveChain.current = result
      return result
    },
    [load],
  )

  const updateMap = useCallback(
    (change: (m: KnowledgeMap) => KnowledgeMap) => {
      if (!mapRef.current) return Promise.resolve(false)
      const next = change(mapRef.current)
      mapRef.current = next
      setMap(next)
      return enqueue(() => api.saveMap(id, next))
    },
    [id, enqueue],
  )

  const flushLayout = useCallback(
    (keepalive = false) => {
      if (layoutTimer.current === undefined) return
      window.clearTimeout(layoutTimer.current)
      layoutTimer.current = undefined
      const l = layoutRef.current
      if (l) enqueue(() => api.saveLayout(id, l, keepalive))
    },
    [id, enqueue],
  )

  const updateLayout = useCallback(
    (change: (l: Layout) => Layout) => {
      if (!layoutRef.current) return
      const next = change(layoutRef.current)
      layoutRef.current = next
      setLayout(next)
      window.clearTimeout(layoutTimer.current)
      layoutTimer.current = window.setTimeout(() => flushLayout(), LAYOUT_SAVE_DELAY)
    },
    [flushLayout],
  )

  // Do not lose a pending layout save when switching workspace or closing the tab.
  useEffect(() => {
    const onUnload = () => flushLayout(true)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      flushLayout(true)
    }
  }, [flushLayout])

  const reload = useCallback(() => load(), [load])
  return { map, layout, loadError, syncError, updateMap, updateLayout, reload }
}
