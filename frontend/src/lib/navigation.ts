import { useCallback, useEffect, useState } from 'react'
import type { TopicFileName } from './api'

/**
 * The open topic lives in the address (#/workspace/topic), so the browser's
 * Back and Forward (Alt+← and Alt+→) walk through the topics visited and a
 * reload returns to the same place.
 */
export interface Route {
  workspace: string | null
  topic: string | null
}

/** A request to show a topic on the map. A new object is a new request; a null topic closes the panel. */
export interface Focus {
  topic: string | null
  tab?: TopicFileName
}

function parse(): Route {
  const [workspace, topic] = window.location.hash.replace(/^#\/?/, '').split('/')
  return { workspace: workspace || null, topic: topic || null }
}

const format = (r: Route) => `#/${[r.workspace, r.topic].filter(Boolean).join('/')}`
const depthNow = () => (window.history.state?.depth as number | undefined) ?? 0

export function useNavigation() {
  const [route, setRoute] = useState<Route>(parse)
  const [focus, setFocus] = useState<Focus | null>(() => (parse().topic ? { topic: parse().topic } : null))
  const [depth, setDepth] = useState(depthNow)
  const [maxDepth, setMaxDepth] = useState(depthNow)

  useEffect(() => {
    const onPop = () => {
      const next = parse()
      setRoute(next)
      setFocus({ topic: next.topic })
      setDepth(depthNow())
      setMaxDepth((m) => Math.max(m, depthNow()))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const go = useCallback((next: Route, replace: boolean) => {
    if (format(next) === format(parse())) return
    const d = replace ? depthNow() : depthNow() + 1
    window.history[replace ? 'replaceState' : 'pushState']({ depth: d }, '', format(next))
    setRoute(next)
    setDepth(d)
    if (!replace) setMaxDepth(d)
  }, [])

  /** Goes to a workspace or topic and shows it on the map. */
  const open = useCallback(
    (workspace: string, topic: string | null = null, tab?: TopicFileName) => {
      go({ workspace, topic }, false)
      setFocus({ topic, tab })
    },
    [go],
  )

  /** Records what the user selected on the map, which already shows it. */
  const visited = useCallback((workspace: string, topic: string | null) => go({ workspace, topic }, topic === null), [go])

  /** Corrects the address without adding a step to go back to. */
  const replace = useCallback((workspace: string | null) => {
    go({ workspace, topic: null }, true)
    setFocus(null)
  }, [go])

  return { route, focus, open, visited, replace, canGoBack: depth > 0, canGoForward: depth < maxDepth }
}
