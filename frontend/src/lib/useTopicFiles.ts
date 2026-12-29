import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type TopicFile, type TopicFileName } from './api'
import { useFileEvents } from './events'

const SAVE_DELAY = 800
const NAMES: TopicFileName[] = ['content', 'notes', 'references']

export type SaveStatus = 'saved' | 'pending' | 'saving' | 'error' | 'conflict'

type PerFile<T> = Record<TopicFileName, T>
const perFile = <T,>(value: T): PerFile<T> => ({ content: value, notes: value, references: value })

/**
 * Loads the three study files of a topic and saves edits automatically.
 * Each save carries the version the edit started from; if the file changed on
 * disk meanwhile (an AI tool edited it), nothing is overwritten and the
 * conflict is reported so the user decides. A file changed on disk while it
 * has no unsaved edits is simply reloaded.
 */
export function useTopicFiles(workspaceId: string, topicId: string) {
  const [files, setFiles] = useState<PerFile<TopicFile> | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [status, setStatus] = useState<PerFile<SaveStatus>>(perFile('saved'))
  const [conflicts, setConflicts] = useState<PerFile<TopicFile | null>>(perFile(null))
  // Bumped when a file is replaced from disk, so its editor reloads the content.
  const [revision, setRevision] = useState<PerFile<number>>(perFile(0))

  const text = useRef<PerFile<string>>(perFile(''))
  const version = useRef<PerFile<string>>(perFile(''))
  const timers = useRef<PerFile<number | undefined>>(perFile(undefined))
  const inFlight = useRef<PerFile<Promise<void>>>(perFile(Promise.resolve()))
  const conflictsRef = useRef(conflicts)
  conflictsRef.current = conflicts
  const statusRef = useRef(status)
  statusRef.current = status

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

  const setStatusOf = (name: TopicFileName, value: SaveStatus) => {
    statusRef.current = { ...statusRef.current, [name]: value }
    setStatus((prev) => (prev[name] === value ? prev : { ...prev, [name]: value }))
  }

  const replaceFromDisk = (name: TopicFileName, file: TopicFile) => {
    text.current[name] = file.text
    version.current[name] = file.version
    setFiles((prev) => (prev ? { ...prev, [name]: file } : prev))
    setRevision((r) => ({ ...r, [name]: r[name] + 1 }))
  }

  // Reflect changes made outside the app (for example, by Claude Code).
  useFileEvents(async (events) => {
    const changed = new Set<TopicFileName>()
    for (const e of events) {
      if (e.type === 'resync') NAMES.forEach((n) => changed.add(n))
      if (e.type === 'file' && e.workspace === workspaceId && e.topic === topicId && NAMES.includes(e.file as TopicFileName))
        changed.add(e.file as TopicFileName)
    }
    if (changed.size === 0) return
    let data: PerFile<TopicFile>
    try {
      data = await api.getTopicFiles(workspaceId, topicId)
    } catch {
      return // topic removed or server offline; the map will catch up
    }
    for (const n of changed) {
      if (data[n].version === version.current[n]) continue
      // Unsaved edits are never replaced: the next save reports the conflict.
      if (statusRef.current[n] === 'saved' && timers.current[n] === undefined) replaceFromDisk(n, data[n])
    }
  })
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
            workspaceId, topicId, name, text.current[name], version.current[name], { force, keepalive },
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
        replaceFromDisk(name, current)
        setStatusOf(name, 'saved')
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
      return Promise.all(NAMES.map((n) => inFlight.current[n]))
    },
    [save],
  )

  /**
   * Replaces a file with the text of an earlier version. Pending edits are
   * saved first, so they stay in the history. Resolves to false if the file
   * could not be saved or changed on disk meanwhile.
   */
  const restore = useCallback(
    async (name: TopicFileName, value: string): Promise<boolean> => {
      await flush()
      if (statusRef.current[name] !== 'saved') return false
      let restored = false
      const run = inFlight.current[name].then(async () => {
        try {
          const result = await api.saveTopicFile(workspaceId, topicId, name, value, version.current[name], { restore: true })
          restored = result.ok
          replaceFromDisk(name, result.ok ? { text: value, version: result.version } : result.current)
        } catch {
          // The file keeps its current text; the caller reports it.
        }
      })
      inFlight.current[name] = run
      await run
      return restored
    },
    [flush, workspaceId, topicId],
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

  return { files, loadError, status, conflicts, revision, edit, flush, restore, resolveConflict }
}
