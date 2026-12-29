export interface DiffLine {
  type: 'same' | 'added' | 'removed' | 'gap'
  text: string
}

const CONTEXT = 2
const MAX_CELLS = 4_000_000

/** Line-by-line difference, with long unchanged stretches replaced by a gap. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before === '' ? [] : before.replace(/\n$/, '').split('\n')
  const b = after === '' ? [] : after.replace(/\n$/, '').split('\n')
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  const same = (text: string): DiffLine => ({ type: 'same', text })
  const lines = [...a.slice(0, start).map(same), ...middle(a.slice(start, endA), b.slice(start, endB)), ...a.slice(endA).map(same)]

  // Keep only the unchanged lines close to a change.
  const near = new Set<number>()
  lines.forEach((l, i) => {
    if (l.type !== 'same') for (let k = i - CONTEXT; k <= i + CONTEXT; k++) near.add(k)
  })
  const out: DiffLine[] = []
  lines.forEach((l, i) => {
    if (l.type !== 'same' || near.has(i)) out.push(l)
    else if (out[out.length - 1]?.type !== 'gap') out.push({ type: 'gap', text: '' })
  })
  return out
}

/** Longest common subsequence over the part that differs. */
function middle(a: string[], b: string[]): DiffLine[] {
  const removed = (text: string): DiffLine => ({ type: 'removed', text })
  const added = (text: string): DiffLine => ({ type: 'added', text })
  if (a.length * b.length > MAX_CELLS) return [...a.map(removed), ...b.map(added)]
  const w = b.length + 1
  const len = new Uint32Array((a.length + 1) * w)
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      len[i * w + j] = a[i] === b[j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1])
    }
  }
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', text: a[i++] })
      j++
    } else if (len[(i + 1) * w + j] >= len[i * w + j + 1]) out.push(removed(a[i++]))
    else out.push(added(b[j++]))
  }
  while (i < a.length) out.push(removed(a[i++]))
  while (j < b.length) out.push(added(b[j++]))
  return out
}
