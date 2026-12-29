import { nodeWidth, NODE_HEIGHT, ROOT_HEIGHT } from './layout'
import type { XY } from './types'

/** Where a topic is in relation to another one. */
export type Side = 'left' | 'right' | 'top' | 'bottom'

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

const MIN_GAP = 24
const GAP_X = 70
const GAP_Y = 60
const STEP_Y = 52

export const topicBox = (p: XY, title: string, isRoot = false): Box => ({
  ...p,
  w: nodeWidth(title, isRoot),
  h: isRoot ? ROOT_HEIGHT : NODE_HEIGHT,
})

/** Side of `from` that faces `to`: horizontal whenever there is room for the line between them. */
export function sideOf(from: Box, to: Box): Side {
  const dx = to.x + to.w / 2 - (from.x + from.w / 2)
  const dy = to.y + to.h / 2 - (from.y + from.h / 2)
  const gapX = Math.abs(dx) - (from.w + to.w) / 2
  const gapY = Math.abs(dy) - (from.h + to.h) / 2
  if (gapX >= MIN_GAP || gapY < 0) return dx < 0 ? 'left' : 'right'
  return dy < 0 ? 'top' : 'bottom'
}

/** The side where most of the children are, or null without children. */
export function mainSide(parent: Box, children: Box[]): Side | null {
  const count: Partial<Record<Side, number>> = {}
  let best: Side | null = null
  for (const c of children) {
    const s = sideOf(parent, c)
    count[s] = (count[s] ?? 0) + 1
    if (!best || count[s]! > count[best]!) best = s
  }
  return best
}

/**
 * Spot for a new child: next to its siblings, on the side where they are.
 * The first child continues in the direction its parent took (`direction`).
 */
export function childSpot(parent: Box, direction: Side, siblings: Box[], width: number): XY & { side: Side } {
  const side = mainSide(parent, siblings) ?? direction
  const sameSide = siblings.filter((s) => sideOf(parent, s) === side)
  if (side === 'left' || side === 'right') {
    return {
      side,
      x: side === 'right' ? parent.x + parent.w + GAP_X : parent.x - GAP_X - width,
      y: sameSide.length ? Math.max(...sameSide.map((s) => s.y)) + STEP_Y : parent.y,
    }
  }
  return {
    side,
    x: sameSide.length ? Math.max(...sameSide.map((s) => s.x + s.w)) + 20 : parent.x + (parent.w - width) / 2,
    y: side === 'bottom' ? parent.y + parent.h + GAP_Y : parent.y - GAP_Y - NODE_HEIGHT,
  }
}
