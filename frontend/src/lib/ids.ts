/** Same rule as the Go store: "Inteligência Artificial" -> "inteligencia-artificial". */
export function slugify(title: string): string {
  const s = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')
  return s || 'item'
}

/** A topic ID derived from the title, unique among existing IDs. IDs never change after creation. */
export function uniqueId(title: string, existing: Set<string>): string {
  const base = slugify(title)
  let id = base
  for (let n = 2; existing.has(id); n++) id = `${base}-${n}`
  return id
}
