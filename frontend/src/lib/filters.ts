import type { TopicSummary } from './api'
import type { KnowledgeMap, Topic } from './types'

export type FilterId = 'no-content' | 'with-notes' | 'no-references' | 'suggested' | 'no-links'

export const FILTERS: { id: FilterId; label: string }[] = [
  { id: 'no-content', label: 'Sem conteúdo' },
  { id: 'with-notes', label: 'Com anotações minhas' },
  { id: 'no-references', label: 'Sem referências' },
  { id: 'no-links', label: 'Sem conexões' },
  { id: 'suggested', label: 'Sugestões da IA' },
]

/** IDs of the topics that pass the filter. */
export function matchingTopics(filter: FilterId, map: KnowledgeMap, summary: Record<string, TopicSummary>): Set<string> {
  const links = filter === 'suggested' ? map.links.filter((l) => l.suggested === true) : map.links
  const linked = new Set(links.flatMap((l) => [l.from, l.to]))
  const test = (t: Topic): boolean => {
    const s = summary[t.id]
    switch (filter) {
      case 'no-content':
        return s !== undefined && !s.content
      case 'with-notes':
        return s?.notes === true
      case 'no-references':
        return s !== undefined && !s.references
      case 'no-links':
        return !linked.has(t.id)
      case 'suggested':
        return t.suggested === true || linked.has(t.id)
    }
  }
  return new Set(map.topics.filter(test).map((t) => t.id))
}
