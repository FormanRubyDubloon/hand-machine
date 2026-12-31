// A one-off on the shopping list (typed in, not a pantry item) becoming a pantry item (Isaac, 31 Dec 2026).
// Pure, so it's tested (claude-connection/test/one-off.test.ts).
import { normalise, todayIso, type Item, type Items } from "./model"

/**
 * Saves the add form's `draft` over the one-off it was opened from. The id stays, so its row on the list (here and
 * on the phone) carries on, with what's to buy as it is now rather than when the form opened. Stock given in the
 * form is what you already have, as for any new item, so it doesn't take anything off the amount to buy.
 */
export function keepOneOff(items: Items, draft: Item): Items {
  const now = items[draft.id] ?? draft
  const at = new Date().toISOString()
  const item = normalise({
    ...draft, oneOff: undefined, entries: now.entries, ordered: now.ordered,
    boughtAt: draft.inStock > 0 ? todayIso() : draft.boughtAt, editedAt: at, addedAt: draft.addedAt ?? at,
  })
  return { ...items, [draft.id]: item }
}

/** Puts a pantry item on the list in a one-off's place. If the item was already on the list, both amounts are kept. */
export function swapOneOff(items: Items, oneOffId: string, itemId: string): Items {
  const gone = items[oneOffId]
  const item = items[itemId]
  if (!gone?.oneOff || !item) return items
  const listed = !!item.entries?.length
  const next = { ...items }
  delete next[oneOffId]
  next[itemId] = normalise({
    ...item, entries: [...(item.entries ?? []), ...(gone.entries ?? [])],
    ordered: item.ordered || (!listed && gone.ordered) || undefined, editedAt: new Date().toISOString(),
  })
  return next
}
