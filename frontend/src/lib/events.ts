import { useEffect, useRef } from 'react'

/** A change made outside the app (by an AI tool or by hand) to the knowledge folder. */
export type FileEvent =
  | { type: 'workspaces' }
  | { type: 'map' | 'layout'; workspace: string }
  | { type: 'file'; workspace: string; topic: string; file: string }
  /** The connection to the server came back: anything may have changed. */
  | { type: 'resync' }

type Listener = (events: FileEvent[]) => void

const listeners = new Set<Listener>()
let source: EventSource | null = null

function connect() {
  if (source) return
  let lostConnection = false
  source = new EventSource('/api/events')
  source.onmessage = (e) => {
    const events = JSON.parse(e.data) as FileEvent[]
    listeners.forEach((l) => l(events))
  }
  source.onerror = () => {
    lostConnection = true // EventSource reconnects by itself
  }
  source.onopen = () => {
    if (!lostConnection) return
    lostConnection = false
    listeners.forEach((l) => l([{ type: 'resync' }]))
  }
}

/** Calls handler with every batch of external changes while the component is mounted. */
export function useFileEvents(handler: Listener) {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    connect()
    const l: Listener = (events) => ref.current(events)
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }, [])
}
