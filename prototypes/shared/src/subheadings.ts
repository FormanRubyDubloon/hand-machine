// Subheadings in a recipe's ingredients and method ("Meatballs", "Sauce", "To serve"; Isaac, 1 January 2027).
// An ingredient carries its own (`group`). A step's is beside it in `methodGroups`, so `method` holds only steps and
// nothing that counts, numbers or times them has to know about subheadings. Where the method is one list of text
// (Supabase's `recipes.method`, the web's editor, the Claude connection) a subheading is a line starting with "#".
// Pure: the apps and the Claude connection share it.

const HEADING = /^#+\s*(.*)$/

/** A subheading as it's kept: trimmed, and null for none. */
export const groupName = (s: string | null | undefined): string | null => s?.trim() || null

/** Lines of a method, with "# Sauce" lines among them, as steps and each step's subheading. */
export function readMethod(lines: string[]): { method: string[]; methodGroups?: (string | null)[] } {
  const method: string[] = []
  const groups: (string | null)[] = []
  let group: string | null = null
  for (const line of lines) {
    const heading = line.trim().match(HEADING)
    if (heading) {
      // A bare "#" heads nothing: the steps after it have no subheading.
      group = groupName(heading[1])
      continue
    }
    method.push(line)
    groups.push(group)
  }
  return groups.some(Boolean) ? { method, methodGroups: groups } : { method }
}

/** The other way: the steps with a "# Sauce" line wherever the subheading changes. */
export function methodLines(r: { method: string[]; methodGroups?: (string | null)[] }): string[] {
  let last: string | null = null
  return r.method.flatMap((step, k) => {
    const group = groupName(r.methodGroups?.[k])
    if (group === last) return [step]
    last = group
    return [group ? `# ${group}` : "#", step]
  })
}

/** Splits a list, in its order, wherever the subheading changes. A list with none is one part. */
export function byHeading<T>(list: T[], of: (x: T, k: number) => string | null | undefined): { heading: string | null; rows: T[] }[] {
  const parts: { heading: string | null; rows: T[] }[] = []
  list.forEach((x, k) => {
    const heading = groupName(of(x, k))
    const last = parts[parts.length - 1]
    if (last && last.heading === heading) last.rows.push(x)
    else parts.push({ heading, rows: [x] })
  })
  return parts
}
