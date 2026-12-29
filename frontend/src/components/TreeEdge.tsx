import { memo } from 'react'
import { BaseEdge, useInternalNode, type EdgeProps } from '@xyflow/react'
import { treePath } from '../lib/floating'

/** Hierarchy line. It leaves each topic by the side that faces the other one. */
export const TreeEdge = memo(function TreeEdge({ source, target, style }: EdgeProps) {
  const parent = useInternalNode(source)
  const child = useInternalNode(target)
  if (!parent || !child) return null
  return <BaseEdge path={treePath(parent, child)} style={style} />
})
