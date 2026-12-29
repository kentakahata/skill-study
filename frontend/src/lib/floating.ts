import { getBezierPath, Position, type InternalNode } from '@xyflow/react'
import { sideOf, type Box, type Side } from './sides'

type XY = { x: number; y: number }

function box(node: InternalNode): Box {
  const { x, y } = node.internals.positionAbsolute
  return { x, y, w: node.measured.width ?? 0, h: node.measured.height ?? 0 }
}

/** Point where the line from the center of `a` towards the center of `b` leaves `a`. */
function intersection(a: Box, b: Box) {
  const cx = a.x + a.w / 2
  const cy = a.y + a.h / 2
  const dx = b.x + b.w / 2 - cx
  const dy = b.y + b.h / 2 - cy
  if (dx === 0 && dy === 0) return { x: cx, y: cy, side: Position.Right }
  // Scale the direction so it touches the nearest border of the box.
  const tx = dx !== 0 ? a.w / 2 / Math.abs(dx) : Infinity
  const ty = dy !== 0 ? a.h / 2 / Math.abs(dy) : Infinity
  const t = Math.min(tx, ty)
  const side = tx < ty ? (dx > 0 ? Position.Right : Position.Left) : dy > 0 ? Position.Bottom : Position.Top
  return { x: cx + dx * t, y: cy + dy * t, side }
}

const POSITIONS = { left: Position.Left, right: Position.Right, top: Position.Top, bottom: Position.Bottom }
const OPPOSITE = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' } as const

function middleOf(b: Box, side: Side): XY {
  return {
    x: side === 'left' ? b.x : side === 'right' ? b.x + b.w : b.x + b.w / 2,
    y: side === 'top' ? b.y : side === 'bottom' ? b.y + b.h : b.y + b.h / 2,
  }
}

/** Path from a topic to its child, whatever the side the child is on. */
export function treePath(parent: InternalNode, child: InternalNode): string {
  const a = box(parent)
  const b = box(child)
  const side = sideOf(a, b)
  const s = middleOf(a, side)
  const t = middleOf(b, OPPOSITE[side])
  return getBezierPath({
    sourceX: s.x,
    sourceY: s.y,
    sourcePosition: POSITIONS[side],
    targetX: t.x,
    targetY: t.y,
    targetPosition: POSITIONS[OPPOSITE[side]],
  })[0]
}

export interface LinkGeometry {
  path: string
  /** Where the label and the bend handle sit (the curve passes through it). */
  labelX: number
  labelY: number
  /** Same point for the default curve; a saved bend is an offset from here. */
  baseX: number
  baseY: number
}

/**
 * Geometry of a free link. Without `bend` the curve is automatic; with it the
 * curve passes through (default midpoint + bend), so the user can reshape it
 * and the shape follows when the topics move.
 */
export function linkGeometry(source: InternalNode, target: InternalNode, bend?: XY | null): LinkGeometry {
  const a = box(source)
  const b = box(target)
  const [defaultPath, baseX, baseY] = defaultLinkPath(a, b, source.data.side === 'left' && target.data.side === 'left')
  if (!bend || (bend.x === 0 && bend.y === 0)) {
    return { path: defaultPath, labelX: baseX, labelY: baseY, baseX, baseY }
  }
  const m = { x: baseX + bend.x, y: baseY + bend.y }
  const toward = { x: m.x, y: m.y, w: 0, h: 0 }
  const s = intersection(a, toward)
  const t = intersection(b, toward)
  // Quadratic curve whose point at t = 0.5 is m.
  const cx = 2 * m.x - (s.x + t.x) / 2
  const cy = 2 * m.y - (s.y + t.y) / 2
  return { path: `M ${s.x} ${s.y} Q ${cx} ${cy}, ${t.x} ${t.y}`, labelX: m.x, labelY: m.y, baseX, baseY }
}

/**
 * Automatic path: [svgPath, midX, midY].
 * Topics stacked in the same column (siblings, typically) are joined by an arc
 * on their outer side, so the link does not cross the topics between them.
 * Otherwise the curve joins the closest sides of the two topics.
 */
function defaultLinkPath(a: Box, b: Box, onLeft: boolean): [string, number, number] {
  const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  if (overlapX > Math.min(a.w, b.w) * 0.5) {
    const sx = onLeft ? a.x : a.x + a.w
    const sy = a.y + a.h / 2
    const tx = onLeft ? b.x : b.x + b.w
    const ty = b.y + b.h / 2
    const reach = 28 + Math.abs(ty - sy) * 0.18
    const bulge = onLeft ? Math.min(sx, tx) - reach : Math.max(sx, tx) + reach
    const path = `M ${sx} ${sy} C ${bulge} ${sy}, ${bulge} ${ty}, ${tx} ${ty}`
    // Point of the cubic at t = 0.5.
    return [path, (sx + 3 * bulge * 2 + tx) / 8, (sy + ty) / 2]
  }
  const s = intersection(a, b)
  const t = intersection(b, a)
  const [path, labelX, labelY] = getBezierPath({
    sourceX: s.x,
    sourceY: s.y,
    sourcePosition: s.side,
    targetX: t.x,
    targetY: t.y,
    targetPosition: t.side,
  })
  return [path, labelX, labelY]
}
