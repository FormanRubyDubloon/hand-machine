// Shop at (Isaac, 31 Dec 2026): whose items the list shows. One choice at a time on the phone: All stores (the
// default), one store, or No store (items with no store set). Collca on the web can pick several stores together; the
// phone could for a few hours. Pure, so it's tested (test/shopping-by-store.test.ts).
import type { Item, Store } from "../../../prototypes/pantry-app/src/model"
import type { PhoneState } from "../data/state"

/** What `shopAt` holds for All stores and No store; otherwise it's a store's id. */
export const ALL_STORES = ""
export const NO_STORE = "-"

type At = Pick<PhoneState, "stores" | "shopAt">

/** The store picked. Undefined for All stores and No store. */
export const pickedStore = (s: At): Store | undefined => s.stores.find((x) => x.id === s.shopAt)

/**
 * The store you're in, which is what gives the list its aisle order and lets it ask for aisles: the one picked, or,
 * under All stores, the only store in the pantry when there's just one.
 */
export const oneStore = (s: At): Store | undefined => pickedStore(s) ?? (s.shopAt === ALL_STORES && s.stores.length === 1 ? s.stores[0] : undefined)

/** Whether an item shows for this choice. An item with no store shows only under All stores and No store, as on the web. */
export const showsAt = (i: Item, shopAt: string) =>
  shopAt === ALL_STORES || (shopAt === NO_STORE ? !i.where.length : i.where.includes(shopAt))

/** The choice in words: "All stores", "Tesco" or "No store". */
export const shopAtText = (s: At) => (s.shopAt === NO_STORE ? "No store" : (pickedStore(s)?.name ?? "All stores"))

/** Lets go of a store that has gone: it's All stores again. */
export const keepShopAt = (shopAt: string, stores: Store[]) =>
  shopAt === NO_STORE || stores.some((x) => x.id === shopAt) ? shopAt : ALL_STORES

/**
 * Shop at as saved on the phone. Build 17 (31 Dec 2026) could pick several stores and saved a list: one choice is kept,
 * and several become All stores, so nothing is hidden. Older builds saved none.
 */
export const savedShopAt = (saved: unknown): string =>
  typeof saved === "string" ? saved : Array.isArray(saved) && saved.length === 1 ? String(saved[0]) : ALL_STORES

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
