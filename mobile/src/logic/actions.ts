// Every change the phone can make, as a pure function from one state to the next. The store (src/data/store.tsx)
// runs them, saves the result, writes a History entry and syncs. Rules from intent.md and the PROTO-1 handoff.
import {
  aisleKey, cap, DEFAULT_AISLES, guessPlace, ingredientName, withAisle, isBulk, isListedItem, isStaple, needOf, normalise, openUnit, recipeInfo, withStock,
  type AisleValue, type Category, type Item, type Items, type Location, type Recipe, type Store,
} from "../../../prototypes/pantry-app/src/model"
import { keepOneOff, swapOneOff } from "../../../prototypes/pantry-app/src/one-off"
import type { PhoneState, Shop, ShopRow } from "../data/state"
import { bought, refreshShop, unbought } from "./list"
import { forgetPlaces } from "./places"
import { keepShopAt, oneStore, pickedStore } from "./shop-at"

const now = () => new Date().toISOString()

/** A short random id, safe for Supabase's text keys. */
export const uid = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`

/** An id from a name ("World foods" → "world-foods"), made unique among `taken`. */
export function slugId(name: string, taken: (id: string) => boolean) {
  const base = name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item"
  let id = base
  for (let n = 2; taken(id); n++) id = `${base}-${n}`
  return id
}

const stamp = (i: Item): Item => ({ ...i, editedAt: now() })
const edit = (s: PhoneState, id: string, fn: (i: Item) => Item): PhoneState => {
  const i = s.items[id]
  return i ? { ...s, items: { ...s.items, [id]: normalise(stamp(fn(i))) } } : s
}

/** Where a new item probably lives, from its aisle: chilled things in the fridge, frozen in the freezer. */
export function locationFor(categoryId: string, categories: Category[], items: Items): Location {
  const name = categories.find((c) => c.id === categoryId)?.name.toLowerCase() ?? ""
  const same = Object.values(items).filter((i) => i.categoryId === categoryId && i.location)
  if (same.length) {
    const counts = new Map<Location, number>()
    for (const i of same) counts.set(i.location!, (counts.get(i.location!) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0]
  }
  if (/frozen|freez/.test(name)) return "freezer"
  if (/dairy|chill|meat|fish|deli|fruit|veg/.test(name)) return "fridge"
  if (/bath|kitchen|household|clean/.test(name)) return "household"
  return "cupboard"
}

// ---------- the list ----------

/** Ticks one more off. Stock goes up now; the shop keeps the row on screen. */
export function tickOne(s: PhoneState, id: string): PhoneState {
  const shop = refreshShop(s.shop, s.items)
  const row = shop.rows[id]
  const item = s.items[id]
  if (!row || !item || row.got >= row.need) return { ...s, shop }
  return { ...s, shop: { ...shop, rows: { ...shop.rows, [id]: { ...row, got: row.got + 1 } } }, items: { ...s.items, [id]: bought(item, 1) } }
}

/**
 * Got it on the item sheet (Isaac, 31 Dec 2026): makes what you've got of a row `n` in all. Fewer than it needs leaves the
 * rest on the list. More than it needs all goes into stock, and leaves the minimum and the list entries as they were;
 * the row remembers what it needed (`needed`), for Undo.
 */
export function tickTo(s: PhoneState, id: string, n: number): PhoneState {
  const shop = refreshShop(s.shop, s.items)
  const row = shop.rows[id]
  const item = s.items[id]
  if (!row || !item || n <= row.got) return { ...s, shop }
  const over = n > row.need ? { need: n, needed: row.needed ?? row.need } : {}
  return { ...s, shop: { ...shop, rows: { ...shop.rows, [id]: { ...row, ...over, got: n } } }, items: { ...s.items, [id]: bought(item, n - row.got) } }
}

/** Ticks off everything left on a row. */
export const tickAll = (s: PhoneState, id: string): PhoneState => tickTo(s, id, refreshShop(s.shop, s.items).rows[id]?.need ?? 0)

/** A row with its ticks taken back to `got`, needing what it did before you got more than that. */
const backTo = ({ needed, ...row }: ShopRow, got: number): ShopRow => ({ ...row, need: needed ?? row.need, got })

/** Un-ticks a whole row: what was ticked comes off stock again, and it's back on the list as it was. */
export function untick(s: PhoneState, id: string): PhoneState {
  const row = s.shop?.rows[id]
  const item = s.items[id]
  if (!s.shop || !row || !item || row.got === 0) return s
  return { ...s, shop: { ...s.shop, rows: { ...s.shop.rows, [id]: backTo(row, 0) } }, items: { ...s.items, [id]: unbought(item, row.got, row.entries, row.review, row.boughtAt) } }
}

/**
 * Got all (26 Nov 2026): ticks off everything left on these rows at once, as holding each one would. Returns what
 * each row had before, for Undo (`restoreAll`).
 */
export function tickRows(s: PhoneState, ids: string[]): { state: PhoneState; before: Record<string, number> } {
  const before: Record<string, number> = {}
  let next = s
  for (const id of ids) {
    const row = refreshShop(next.shop, next.items).rows[id]
    if (!row || row.got >= row.need) continue
    before[id] = row.got
    next = tickAll(next, id)
  }
  return { state: next, before }
}

/** Undoes a Got all: each row goes back to what it had. */
export const restoreAll = (s: PhoneState, before: Record<string, number>) =>
  Object.entries(before).reduce((x, [id, got]) => restoreTicks(x, id, got), s)

/** Puts the ticks back as they were before a "got all" (the toast's Undo). */
export function restoreTicks(s: PhoneState, id: string, got: number): PhoneState {
  const row = s.shop?.rows[id]
  const item = s.items[id]
  if (!s.shop || !row || !item || got >= row.got) return s
  const back = row.got - got
  const restored = got === 0 ? unbought(item, back, row.entries, row.review, row.boughtAt) : normalise({ ...item, inStock: Math.max(0, item.inStock - back), useBy: (item.useBy ?? []).slice(0, Math.max(0, (item.useBy ?? []).length - back)), editedAt: now() })
  return { ...s, shop: { ...s.shop, rows: { ...s.shop.rows, [id]: backTo(row, got) } }, items: { ...s.items, [id]: restored } }
}

/** After the amount changes, the shop row follows (keeping what's been ticked). */
function withShopRow(s: PhoneState, id: string): PhoneState {
  const shop = refreshShop(s.shop, s.items)
  const row = shop.rows[id]
  const item = s.items[id]
  if (!row || !item) return { ...s, shop }
  const need = Math.max(row.got, row.got + needOf(item))
  return { ...s, shop: { ...shop, rows: { ...shop.rows, [id]: { ...row, need: row.got ? need : needOf(item) } } } }
}

export function setListNote(s: PhoneState, id: string, note: string): PhoneState {
  return edit(s, id, (x) => ({ ...x, notes: note.trim() || undefined }))
}

/**
 * Takes it off the list. Hand and recipe entries go; a Staple below its minimum would come straight back, so
 * its minimum drops to what you have. Something added here and never bought leaves altogether.
 */
export function removeFromList(s: PhoneState, id: string): PhoneState {
  const i = s.items[id]
  if (!i) return s
  let next: PhoneState
  if ((i.oneOff || (i.review && i.inStock <= 0 && i.target === 0)) && !s.recipes.some((r) => r.ingredients.some((g) => g.itemId === id))) {
    const items = { ...s.items }
    delete items[id]
    next = { ...s, items }
  } else next = edit(s, id, (x) => ({ ...x, entries: [], target: isStaple(x) ? Math.min(x.target, Math.max(0, x.inStock - (x.open && !x.openCounts ? x.open : 0))) : x.target }))
  const rows = { ...(next.shop?.rows ?? {}) }
  delete rows[id]
  return { ...next, shop: next.shop ? { ...next.shop, rows } : null }
}

/**
 * The question before Remove from list, saying what removing will really do. Worked out by running
 * removeFromList, so it can't drift from it.
 */
export function removeQuestion(s: PhoneState, id: string): string {
  const before = s.items[id]
  if (!before) return ""
  const name = before.name.toLowerCase()
  const after = removeFromList(s, id).items[id]
  if (!after) return `Take ${name} off the list? It isn't in your pantry, so it goes altogether.`
  if (after.target < before.target) return `Take ${name} off the list? It's a Staple, so its minimum drops from ${before.target} to ${after.target}, or it would come straight back.`
  return `Take ${name} off the list?`
}

/** Puts one more of a pantry item on the list, added by hand. */
export function addToList(s: PhoneState, id: string, qty = 1): PhoneState {
  const next = edit(s, id, (x) => ({ ...x, entries: [...(x.entries ?? []), { source: { kind: "hand" }, qty, at: now() }] }))
  return withShopRow(next, id)
}

/**
 * "Already got it" when adding: ticks off the amount just added, so it's in stock and shows as got on the list,
 * struck through, until a new list starts. Only that amount: a Staple's own shortfall stays to get.
 */
export function gotNow(s: PhoneState, id: string, qty: number): PhoneState {
  let next = s
  for (let k = 0; k < qty; k++) next = tickOne(next, id)
  return next
}

/**
 * Something that isn't in the pantry. It becomes a pantry item now (minimum 0, none in stock, marked New), so
 * Collca on the web and Claude see it, and it's in stock once you tick it off. Its location is a guess. Added
 * from an aisle, it's in that aisle in the store you're in; added from a tag, it has that tag.
 */
export function addNew(s: PhoneState, name: string, categoryId: string, qty = 1, aisle: AisleValue | null = null): { state: PhoneState; id: string } {
  const id = slugId(name, (x) => !!s.items[x])
  const store = oneStore(s)
  const item = normalise({
    id, name: cap(name.trim()), type: "counted", target: 0, inStock: 0, categoryId, where: pickedStore(s) ? [s.shopAt] : [],
    aisleAt: aisle !== null && store && !store.noAisleNumbers ? { [store.id]: aisle } : undefined,
    location: locationFor(categoryId, s.categories, s.items), review: true, editedAt: now(),
    entries: [{ source: { kind: "hand" }, qty: Math.max(1, qty), at: now() }],
  })
  return { state: withShopRow({ ...s, items: { ...s.items, [id]: item } }, id), id }
}

/**
 * Add to pantry on a one-off (Isaac, 31 Dec 2026): it becomes a pantry item under the same id, so its row, amount and
 * ticks stay as they are. The rules are the web's (pantry-app/src/one-off.ts).
 */
export function addOneOffToPantry(s: PhoneState, id: string, given: { name: string; location: Location; target: number }): PhoneState {
  const i = s.items[id]
  if (!i?.oneOff) return s
  return withShopRow({ ...s, items: keepOneOff(s.items, { ...i, ...given }) }, id)
}

/** The pantry had it already: that item goes on the list in the one-off's place, with whatever was ticked off. */
export function putInstead(s: PhoneState, oneOffId: string, itemId: string): PhoneState {
  if (!s.items[oneOffId]?.oneOff || !s.items[itemId]) return s
  const got = s.shop?.rows[oneOffId]?.got ?? 0
  // Unticked first, so what's to buy moves over whole; then the same number is ticked off the pantry item.
  const back = untick(s, oneOffId)
  const next = withShopRow({ ...back, items: swapOneOff(back.items, oneOffId, itemId) }, itemId)
  return got ? tickTo(next, itemId, (next.shop?.rows[itemId]?.got ?? 0) + got) : next
}

/**
 * The stores an item is bought at, as Collca on the web's item panel sets them: any number, or none (No store)
 * (one store until 31 Dec 2026). They're kept in the stores' own order and sync as `store_ids`.
 */
export function setStores(s: PhoneState, id: string, storeIds: string[]): PhoneState {
  const i = s.items[id]
  const where = s.stores.filter((x) => storeIds.includes(x.id)).map((x) => x.id)
  if (!i || JSON.stringify(i.where) === JSON.stringify(where)) return s
  return edit(s, id, (x) => ({ ...x, where }))
}

/** Starts a new list: ticked rows go, and things added here that were only ever one-offs are tidied away. */
export function clearShop(s: PhoneState): PhoneState {
  const items = { ...s.items }
  for (const [id, r] of Object.entries(s.shop?.rows ?? {})) if (r.got >= r.need && items[id]?.oneOff) delete items[id]
  return { ...s, items, shop: refreshShop(null, items), aisle: 0, filter: undefined }
}

// ---------- recipes ----------

const mine = (recipe: Recipe) => (e: { source: { kind: string; recipe?: string } }) => e.source.kind === "recipe" && e.source.recipe === recipe.name

/** How many of an ingredient this recipe has put on the list. Below 1 takes it off. */
export function setIngredientQty(s: PhoneState, recipe: Recipe, itemId: string, qty: number): PhoneState {
  const next = edit(s, itemId, (x) => {
    const rest = (x.entries ?? []).filter((e) => !mine(recipe)(e))
    const was = (x.entries ?? []).filter(mine(recipe))
    if (qty < 1) return { ...x, entries: rest }
    return { ...x, entries: [...rest, { source: { kind: "recipe", recipe: recipe.name }, qty, at: was[0]?.at ?? now() }] }
  })
  return qty < 1 ? { ...next, shop: refreshShop(next.shop, next.items) } : withShopRow(next, itemId)
}

/**
 * Puts one ingredient on the list, 1 pack or unit. One that isn't in the pantry becomes a pantry item first
 * (minimum 0, New, aisle and location guessed), linked to the recipe line.
 */
export function addIngredient(s: PhoneState, recipe: Recipe, position: number, qty = 1): PhoneState {
  const ing = recipe.ingredients[position]
  if (!ing) return s
  const linked = ing.itemId ? s.items[ing.itemId] : undefined
  if (linked) {
    const already = (linked.entries ?? []).filter(mine(recipe)).reduce((n, e) => n + e.qty, 0)
    return setIngredientQty(s, recipe, linked.id, already + qty)
  }
  const name = ingredientName(ing.text)
  const place = guessPlace(name, s.items)
  const id = slugId(name, (x) => !!s.items[x])
  const item = normalise({
    id, name, type: "counted", target: 0, inStock: 0, categoryId: place.categoryId, where: [],
    location: place.location ?? locationFor(place.categoryId, s.categories, s.items), review: true, editedAt: now(),
    entries: [{ source: { kind: "recipe", recipe: recipe.name }, qty, at: now() }],
  })
  const recipes = s.recipes.map((r) => (r.id === recipe.id ? { ...r, editedAt: now(), ingredients: r.ingredients.map((g, k) => (k === position ? { ...g, itemId: id } : g)) } : r))
  return withShopRow({ ...s, items: { ...s.items, [id]: item }, recipes }, id)
}

/** "Add all missing": 1 of every ingredient you're short of that isn't on the list yet. Returns how many went on. */
export function addAllMissing(s: PhoneState, recipe: Recipe, factor = 1): { state: PhoneState; added: number } {
  const info = recipeInfo(recipe, s.items, factor)
  let next = s
  let added = 0
  info.rows.forEach((r, k) => {
    if (r.ing.optional) return
    if (!(r.status === "short" || r.status === "little" || r.status === "unlinked")) return
    if (r.item && isListedItem(r, recipe)) return
    if (r.status === "unlinked" && /water/i.test(r.text) && !r.ing.itemId) return
    const current = next.recipes.find((x) => x.id === recipe.id) ?? recipe
    next = addIngredient(next, current, k, 1)
    added++
  })
  return { state: next, added }
}

/**
 * "Want to cook": marks the recipe and puts what you're short of on the list: the shortfall for counted
 * things, 1 of anything else, skipping what's already there. Tapping again only takes the mark off.
 */
export function toggleWant(s: PhoneState, recipe: Recipe, factor = 1): { state: PhoneState; added: number } {
  const want = !recipe.wantToCook
  let next: PhoneState = { ...s, recipes: s.recipes.map((r) => (r.id === recipe.id ? { ...r, wantToCook: want } : r)) }
  if (!want) return { state: next, added: 0 }
  const info = recipeInfo(recipe, s.items, factor)
  let added = 0
  info.rows.forEach((r, k) => {
    if (r.ing.optional) return
    if (!(r.status === "short" || r.status === "little" || r.status === "unlinked")) return
    if (r.item && isListedItem(r, recipe)) return
    const current = next.recipes.find((x) => x.id === recipe.id) ?? recipe
    const qty = r.item && !isBulk(r.item) && !r.ing.partial ? Math.max(1, r.missing) : 1
    next = addIngredient(next, current, k, qty)
    added++
  })
  return { state: next, added }
}

/**
 * Cooked it: counted amounts come off stock, each ticked bulk ingredient loses one pack (an open one first),
 * the recipe's entries leave the list and it's no longer a Want to cook.
 */
export function cooked(s: PhoneState, recipe: Recipe, counts: Record<string, number>, finished: string[]): PhoneState {
  let next: PhoneState = { ...s, recipes: s.recipes.map((r) => (r.id === recipe.id ? { ...r, lastCooked: now(), wantToCook: false } : r)) }
  for (const [id, n] of Object.entries(counts)) if (n > 0) next = edit(next, id, (x) => ({ ...withStock(x, x.inStock - n), uses: (x.uses ?? 0) + 1 }))
  for (const id of finished) next = edit(next, id, (x) => ({ ...withStock(x, x.inStock - 1), uses: (x.uses ?? 0) + 1 }))
  for (const i of Object.values(next.items)) {
    if (i.entries?.some(mine(recipe))) next = edit(next, i.id, (x) => ({ ...x, entries: x.entries!.filter((e) => !mine(recipe)(e)) }))
  }
  return { ...next, shop: refreshShop(next.shop, next.items) }
}

// ---------- the pantry ----------

/** Used one (counted) or finished one (bulk: an open pack goes first). */
export const usedOne = (s: PhoneState, id: string) => edit(s, id, (x) => ({ ...withStock(x, x.inStock - 1), uses: (x.uses ?? 0) + 1 }))
export const usedAll = (s: PhoneState, id: string) => edit(s, id, (x) => ({ ...withStock(x, 0), uses: (x.uses ?? 0) + 1 }))
/** Add one more (a full pack, for bulk). */
export const addOne = (s: PhoneState, id: string) => edit(s, id, (x) => bought(x, 1))
/** Opens the soonest full pack. With "use within, once open" set, its use-by moves no later than that. */
export const openOne = (s: PhoneState, id: string) => edit(s, id, (x) => openUnit(x).item)
/** Marks the open pack as running low, or not (27 Nov 2026). A last pack running low puts one on the list. */
export const setOpenLow = (s: PhoneState, id: string, on: boolean) => withShopRow(edit(s, id, (x) => ({ ...x, openLow: on || undefined })), id)

export const setMin = (s: PhoneState, id: string, n: number) => withShopRow(edit(s, id, (x) => ({ ...x, target: Math.max(0, n) })), id)
/**
 * An item's stock rules, as the web's item panel sets them (1 Jan 2027): Counted or Bulk, its unit, the size of each,
 * whether it has use-by dates, and the weeks to use a pack within once open. Going to Counted makes open packs whole,
 * and turning use-by dates off drops the ones it had; `typeOf` and `datesOf`
 * keep what Undo puts back.
 */
export type StockRules = Pick<Item, "type" | "unit" | "packSize" | "noExpiry" | "useWithinWeeks" | "open" | "openedAt" | "openLow" | "useBy">
export const setRules = (s: PhoneState, id: string, patch: Partial<StockRules>) => withShopRow(edit(s, id, (x) => ({ ...x, ...patch })), id)
export const setType = (s: PhoneState, id: string, type: Item["type"]) =>
  s.items[id]?.type === type ? s : setRules(s, id, { type, open: type === "bulk" ? 0 : undefined, openedAt: undefined, openLow: undefined })
export const setHasUseBy = (s: PhoneState, id: string, on: boolean) => setRules(s, id, on ? { noExpiry: undefined } : { noExpiry: true, useBy: [] })
/** What a change of type, or turning use-by dates off, loses. Undo puts it back. */
export const typeOf = (i: Item): Partial<StockRules> => ({ type: i.type, open: i.open, openedAt: i.openedAt, openLow: i.openLow, useBy: i.useBy })
export const datesOf = (i: Item): Partial<StockRules> => ({ noExpiry: i.noExpiry, useBy: i.useBy })

export const setLocation = (s: PhoneState, id: string, location: Location) => edit(s, id, (x) => ({ ...x, location }))
export const setCategory = (s: PhoneState, id: string, categoryId: string) => edit(s, id, (x) => ({ ...x, categoryId }))
export const setNotes = (s: PhoneState, id: string, notes: string) => edit(s, id, (x) => ({ ...x, notes: notes.trim() || undefined }))
/** One use-by date for the item (the soonest; the handoff keeps one date per item on the phone for now). */
export const setUseBy = (s: PhoneState, id: string, iso: string | null) =>
  edit(s, id, (x) => {
    const dates = [...(x.useBy ?? [])]
    if (dates.length === 0) dates.push(iso)
    else dates[0] = iso
    return { ...x, useBy: dates.sort((a, b) => (a ?? "9").localeCompare(b ?? "9")), noExpiry: iso ? undefined : x.noExpiry }
  })
/** "Looks right, save it": it's no longer New. */
export const approve = (s: PhoneState, id: string) => edit(s, id, (x) => ({ ...x, review: undefined }))

// ---------- stores and aisles ----------

/** Picks what Shop at shows: a store, ALL_STORES or NO_STORE. A different choice puts what you skipped back on the list. */
export const chooseStore = (s: PhoneState, shopAt: string): PhoneState =>
  shopAt === s.shopAt ? { ...s, aisle: 0 } : { ...s, shopAt, aisle: 0, shop: s.shop ? unskipAll(s.shop) : s.shop }

/**
 * Skip this shop (Batch 3, 24 Nov 2026): the row leaves the list while you shop here. Nothing changes in the
 * pantry, so it still needs buying and comes back when you change store or start a new list. Only on this phone.
 */
export function skip(s: PhoneState, id: string, on = true): PhoneState {
  const shop = refreshShop(s.shop, s.items)
  const row = shop.rows[id]
  if (!row || !!row.skipped === on) return { ...s, shop }
  return { ...s, shop: { ...shop, rows: { ...shop.rows, [id]: { ...row, skipped: on || undefined } } } }
}

/** Skip all (26 Nov 2026): skips these rows this shop. Undo with `skipRows(s, ids, false)`. */
export function skipRows(s: PhoneState, ids: string[], on = true): PhoneState {
  return ids.reduce((x, id) => skip(x, id, on), s)
}

/** Brings back everything skipped this shop. */
export function unskipAll(shop: Shop): Shop {
  if (!Object.values(shop.rows).some((r) => r.skipped)) return shop
  return { ...shop, rows: Object.fromEntries(Object.entries(shop.rows).map(([id, r]) => [id, { ...r, skipped: undefined }])) }
}

export function renameStore(s: PhoneState, storeId: string, name: string): PhoneState {
  // Same name: no change, so saving twice (on blur and on Done) makes one History entry.
  if (!name.trim() || s.stores.find((x) => x.id === storeId)?.name === name.trim()) return s
  return { ...s, stores: s.stores.map((x) => (x.id === storeId ? { ...x, name: name.trim() } : x)) }
}

/**
 * Sets an item's aisle in one store (Batch 4, 24 Nov 2026): a number, a named place, or null to clear it. A place
 * the store doesn't have yet is added to its places, after the others.
 */
export function setItemAisle(s: PhoneState, id: string, storeId: string, a: AisleValue | null): PhoneState {
  const i = s.items[id]
  if (!i) return s
  const value = typeof a === "string" ? a.trim() || null : a !== null && a > 0 ? Math.round(a) : null
  if ((i.aisleAt?.[storeId] ?? null) === value) return s
  const next = edit(s, id, (x) => withAisle(x, storeId, value))
  return typeof value === "string" ? addPlace(next, storeId, value) : next
}

/** Sets how many numbered aisles a store has (the aisle question's tiles). 20, the default, is stored as unset. */
export function setAisleCount(s: PhoneState, storeId: string, n: number): PhoneState {
  const count = Math.max(1, Math.min(200, Math.round(n)))
  const value = count === DEFAULT_AISLES ? undefined : count
  if ((s.stores.find((x) => x.id === storeId)?.aisleCount ?? undefined) === value) return s
  return { ...s, stores: s.stores.map((x) => (x.id === storeId ? { ...x, aisleCount: value } : x)) }
}

/** Labels one of a store's aisles ("Dairy and eggs"). An empty label removes it. */
export function setAisleLabel(s: PhoneState, storeId: string, a: AisleValue, label: string): PhoneState {
  const store = s.stores.find((x) => x.id === storeId)
  if (!store) return s
  const key = aisleKey(a)
  const clean = label.trim()
  if ((store.aisleLabels?.[key] ?? "") === clean) return s
  const labels = { ...(store.aisleLabels ?? {}) }
  if (clean) labels[key] = clean
  else delete labels[key]
  return { ...s, stores: s.stores.map((x) => (x.id === storeId ? { ...x, aisleLabels: Object.keys(labels).length ? labels : undefined } : x)) }
}

/** Adds a named place (Freezer, Tills…) to a store, after the others. Nothing changes if it already has it. */
export function addPlace(s: PhoneState, storeId: string, name: string): PhoneState {
  const clean = cap(name.trim())
  const store = s.stores.find((x) => x.id === storeId)
  if (!clean || !store || (store.places ?? []).some((p) => p.toLowerCase() === clean.toLowerCase())) return s
  return { ...s, stores: s.stores.map((x) => (x.id === storeId ? { ...x, places: [...(x.places ?? []), clean] } : x)) }
}

/** Removes a named place from a store. Items in it go back to No aisle there. */
export function removePlace(s: PhoneState, storeId: string, name: string): PhoneState {
  const same = (a: unknown) => typeof a === "string" && a.toLowerCase() === name.toLowerCase()
  const items = { ...s.items }
  for (const i of Object.values(s.items)) if (same(i.aisleAt?.[storeId])) items[i.id] = { ...withAisle(i, storeId, null), editedAt: now() }
  const drop = (labels: Record<string, string> | undefined) => {
    if (!labels) return labels
    const next = { ...labels }
    delete next[aisleKey(name)]
    return Object.keys(next).length ? next : undefined
  }
  return { ...s, items, stores: s.stores.map((x) => (x.id === storeId ? { ...x, places: (x.places ?? []).filter((p) => !same(p)), aisleLabels: drop(x.aisleLabels) } : x)) }
}

/**
 * Adds a tag (what the code calls a category). Only a new tag: giving items tags stays in Collca on the web
 * (Isaac's decision, 24 Nov 2026). Returns null when a tag already has that name.
 */
export function addTag(s: PhoneState, name: string): { state: PhoneState; id: string } | null {
  const clean = name.trim()
  if (!clean || s.categories.some((c) => c.name.toLowerCase() === clean.toLowerCase())) return null
  const id = slugId(clean, (x) => s.categories.some((c) => c.id === x))
  // Stores still keep a (retired) number per category, so the old web app sees the new tag too.
  const stores = s.stores.map((x) => ({ ...x, aisles: { ...x.aisles, [id]: null } }))
  return { state: { ...s, categories: [...s.categories, { id, name: clean }], stores }, id }
}

export function addStore(s: PhoneState, name: string): { state: PhoneState; id: string } | null {
  const clean = name.trim()
  if (!clean) return null
  const id = slugId(clean, (x) => s.stores.some((st) => st.id === x))
  const store: Store = { id, name: clean, aisles: Object.fromEntries(s.categories.map((c) => [c.id, null])) }
  return { state: { ...s, stores: [...s.stores, store] }, id }
}

/** Removes a store. The last store can't go. Items lose their store and their aisle there. */
export function removeStore(s: PhoneState, storeId: string): PhoneState {
  if (s.stores.length <= 1) return s
  const stores = s.stores.filter((x) => x.id !== storeId)
  // Items bought at this store lose it; one with no others has no store.
  const items = { ...s.items }
  for (const i of Object.values(s.items)) {
    if (i.where.includes(storeId) || i.aisleAt?.[storeId] !== undefined) items[i.id] = { ...withAisle(i, storeId, null), where: i.where.filter((x) => x !== storeId), editedAt: now() }
  }
  return { ...forgetPlaces(s, storeId), items, stores, shopAt: keepShopAt(s.shopAt, stores), aisle: s.shopAt === storeId ? 0 : s.aisle }
}
