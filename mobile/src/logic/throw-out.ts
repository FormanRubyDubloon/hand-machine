// Throw out on Home's Use it up (1 Jan 2027, Isaac), as on the web: what's past its use-by date goes, the rest stays,
// and Insights counts it as thrown out. Which units those are is the web's rule (pantry-app/src/past-date.ts).
import { normalise, type Item } from "../../../prototypes/pantry-app/src/model"
import { withoutPast, withPastBack } from "../../../prototypes/pantry-app/src/past-date"
import type { PhoneState } from "../data/state"

const edit = (s: PhoneState, id: string, fn: (i: Item) => Item): PhoneState =>
  s.items[id] ? { ...s, items: { ...s.items, [id]: normalise({ ...fn(s.items[id]), editedAt: new Date().toISOString() }) } } : s

/** Not a use, so it doesn't count towards what you use most. */
export const throwOut = (s: PhoneState, id: string) => edit(s, id, withoutPast)

/**
 * Undo: puts them back, and the throw-out stops counting. Its History entry (`entryId`) loses its facts where it's
 * waiting to sync, or has them sent again as none if it has already gone.
 */
export function undoThrowOut(s: PhoneState, before: Item, entryId: string | undefined): PhoneState {
  const next = edit(s, before.id, (i) => withPastBack(i, before))
  if (!entryId) return next
  if (s.outbox.some((h) => h.id === entryId)) return { ...next, outbox: s.outbox.map((h) => (h.id === entryId ? { ...h, facts: undefined } : h)) }
  return { ...next, factFixes: [...(s.factFixes ?? []).filter((f) => f.id !== entryId), { id: entryId, facts: [] }] }
}
