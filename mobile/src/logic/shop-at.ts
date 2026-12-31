// Shop at (Isaac, 31 Dec 2026): which stores' items the list shows, by the same rules as Shop at in Collca on the web.
// None picked is All stores (the default), any number of stores can be picked together, and No store (items with no
// store set) is picked on its own. Pure, so it's tested (test/shopping-by-store.test.ts).
import type { Item, Store } from "../../../prototypes/pantry-app/src/model"
import type { PhoneState } from "../data/state"

/** Shop at's No store, kept in `shopAt` by itself. */
export const NO_STORE = "-"

type At = Pick<PhoneState, "stores" | "shopAt">

/** The stores picked, in their own order. Empty for All stores and No store. */
export const pickedStores = (s: At): Store[] => s.stores.filter((x) => s.shopAt.includes(x.id))

export const onlyNoStore = (s: Pick<PhoneState, "shopAt">) => s.shopAt.includes(NO_STORE)

/**
 * The one store you're in, which is what gives the list its aisle order and lets it ask for aisles. Undefined for
 * several stores, No store and All stores, except that with a single store in the pantry All stores is that store.
 */
export function oneStore(s: At): Store | undefined {
  if (onlyNoStore(s)) return undefined
  const from = s.shopAt.length ? pickedStores(s) : s.stores
  return from.length === 1 ? from[0] : undefined
}

/** Whether an item shows for this choice. An item with no store shows only under All stores and No store, as on the web. */
export const showsAt = (i: Item, shopAt: string[]) =>
  !shopAt.length || shopAt.some((id) => (id === NO_STORE ? !i.where.length : i.where.includes(id)))

/** Shop at after tapping a choice: a store joins or leaves the others; No store is on its own, and so replaces them. */
export function toggleShopAt(shopAt: string[], id: string): string[] {
  if (shopAt.includes(id)) return shopAt.filter((x) => x !== id)
  return id === NO_STORE ? [NO_STORE] : [...shopAt.filter((x) => x !== NO_STORE), id]
}

/** The choice in words: "All stores", "Tesco", "Tesco and Lidl", "3 stores" or "No store". */
export function shopAtText(s: At): string {
  if (onlyNoStore(s)) return "No store"
  const names = pickedStores(s).map((x) => x.name)
  return !names.length ? "All stores" : names.length > 2 ? `${names.length} stores` : names.join(" and ")
}

/** Drops stores that have gone. If they were all that was picked, it's All stores again. */
export const keepShopAt = (shopAt: string[], stores: Store[]) => {
  const kept = shopAt.filter((id) => id === NO_STORE || stores.some((x) => x.id === id))
  return kept.length === shopAt.length ? shopAt : kept
}

/**
 * The store a tick-off counts for in Insights: the one you're in, or, shopping from a longer list, the only store
 * every item ticked is set to. Otherwise it isn't known.
 */
export function boughtAtStore(s: At & Pick<PhoneState, "items">, itemIds: string[]): string | undefined {
  const one = oneStore(s)
  if (one) return one.id
  const where = new Set(itemIds.map((id) => (s.items[id]?.where.length === 1 ? s.items[id].where[0] : "")))
  return where.size === 1 ? [...where][0] || undefined : undefined
}
