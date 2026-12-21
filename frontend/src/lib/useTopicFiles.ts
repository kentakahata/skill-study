import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type TopicFile, type TopicFileName } from './api'

const SAVE_DELAY = 800
const NAMES: TopicFileName[] = ['content', 'notes', 'references']

export type SaveStatus = 'saved' | 'pending' | 'saving' | 'error' | 'conflict'

type PerFile<T> = Record<TopicFileName, T>
const perFile = <T,>(value: T): PerFile<T> => ({ content: value, notes: value, references: value })

/**
 * Loads the three study files of a topic and saves edits automatically.
 * Each save carries the version the edit started from; if the file changed on
 * disk meanwhile (an AI tool edited it), nothing is overwritten and the
 * conflict is reported so the user decides.
 */
export function useTopicFiles(workspaceId: string, topicId: string) {
  const [files, setFiles] = useState<PerFile<TopicFile> | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [status, setStatus] = useState<PerFile<SaveStatus>>(perFile('saved'))
  const [conflicts, setConflicts] = useState<PerFile<TopicFile | null>>(perFile(null))
  // Bumped when a file is replaced from disk, so editors reload their content.
  const [revision, setRevision] = useState(0)

  const text = useRef<PerFile<string>>(perFile(''))
  const version = useRef<PerFile<string>>(perFile(''))
  const timers = useRef<PerFile<number | undefined>>(perFile(undefined))
  const inFlight = useRef<PerFile<Promise<void>>>(perFile(Promise.resolve()))
  const conflictsRef = useRef(conflicts)
  conflictsRef.current = conflicts

  useEffect(() => {
    let cancelled = false
    api
      .getTopicFiles(workspaceId, topicId)
      .then((data) => {
        if (cancelled) return
        for (const n of NAMES) {
          text.current[n] = data[n].text
          version.current[n] = data[n].version
        }
        setFiles(data)
      })
      .catch((e: Error) => !cancelled && setLoadError(e.message))
    return () => {
      cancelled = true
    }
  }, [workspaceId, topicId])

  const setStatusOf = (name: TopicFileName, value: SaveStatus) =>
    setStatus((prev) => (prev[name] === value ? prev : { ...prev, [name]: value }))
  const setConflictOf = (name: TopicFileName, value: TopicFile | null) =>
    setConflicts((prev) => (prev[name] === value ? prev : { ...prev, [name]: value }))

  const save = useCallback(
    (name: TopicFileName, { force = false, keepalive = false } = {}) => {
      window.clearTimeout(timers.current[name])
      timers.current[name] = undefined
      // One save per file at a time, so each one starts from the latest version.
      const run = inFlight.current[name].then(async () => {
        setStatusOf(name, 'saving')
        try {
          const result = await api.saveTopicFile(
            workspaceId, topicId, name, text.current[name], version.current[name], force, keepalive,
          )
          if (result.ok) {
            version.current[name] = result.version
            if (timers.current[name] === undefined) setStatusOf(name, 'saved')
          } else {
            setConflictOf(name, result.current)
            setStatusOf(name, 'conflict')
          }
        } catch {
          setStatusOf(name, 'error')
        }
      })
      inFlight.current[name] = run
      return run
    },
    [workspaceId, topicId],
  )

  const edit = useCallback(
    (name: TopicFileName, value: string) => {
      text.current[name] = value
      setFiles((prev) => (prev ? { ...prev, [name]: { ...prev[name], text: value } } : prev))
      if (conflictsRef.current[name]) return // wait for the user to resolve it
      setStatusOf(name, 'pending')
      window.clearTimeout(timers.current[name])
      timers.current[name] = window.setTimeout(() => save(name), SAVE_DELAY)
    },
    [save],
  )

  /** "mine" overwrites the disk with the app's text; "theirs" takes the disk version. */
  const resolveConflict = useCallback(
    (name: TopicFileName, choice: 'mine' | 'theirs') => {
      const current = conflictsRef.current[name]
      if (!current) return
      setConflictOf(name, null)
      if (choice === 'mine') {
        save(name, { force: true })
      } else {
        text.current[name] = current.text
        version.current[name] = current.version
        setFiles((prev) => (prev ? { ...prev, [name]: current } : prev))
        setStatusOf(name, 'saved')
        setRevision((r) => r + 1)
      }
    },
    [save],
  )

  /** Saves right away whatever is still waiting for the delay. */
  const flush = useCallback(
    (keepalive = false) => {
      for (const n of NAMES) {
        if (timers.current[n] !== undefined) save(n, { keepalive })
      }
    },
    [save],
  )

  // Leaving the topic or closing the tab must not lose the last keystrokes.
  useEffect(() => {
    const onUnload = () => flush(true)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      flush(true)
    }
  }, [flush])

  return { files, loadError, status, conflicts, revision, edit, flush, resolveConflict }
}
