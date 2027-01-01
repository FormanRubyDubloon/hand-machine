// The pantry app's data model and the pure functions that derive everything shown on screen.
// Items, recipes, stores and aisles share their shape with the shopping app: see
// prototypes/shared/src/pantry.ts. Rules follow prototypes/shopping-list/intent.md.
import type {
  Category, ListEntry, ListSource, Location, SharedIngredient, SharedItem, SharedRecipe, SharedStore,
} from "../../shared/src/pantry"

export type { Category, ListEntry, ListSource, Location }
export type Item = SharedItem
export type Items = Record<string, Item>
export type Recipe = SharedRecipe
export type Ingredient = SharedIngredient
export type Store = SharedStore

export type Who = "you" | "claude" | "phone"

/** What an item or recipe looked like before a change. null means it didn't exist. */
export type Snapshot = {
  items?: Record<string, Item | null>
  recipes?: Record<string, Recipe | null>
  /** Categories and stores before the change, when they changed (removing a category). */
  categories?: Category[]
  stores?: Store[]
}

export type HistoryEntry = {
  id: string
  at: string
  who: Who
  title: string
  detail?: string
  itemIds?: string[]
  recipeId?: string
  /** Puts things back the way they were. Only today's changes can be undone. */
  undo?: Snapshot
  undone?: boolean
  /** What the undo overwrote, saved when Undo is pressed, so Revert can put the change back. */
  redo?: Snapshot
  /** Consecutive changes with the same key (tapping a stepper) merge into one entry. */
  key?: string
  /** What the change means for Insights: bought, used, threw out, cooked (history.facts, 27 Nov 2026). */
  facts?: Fact[]
}

// ---------- facts, for Insights (27 Nov 2026, claude/insights-plan.md) ----------

/**
 * A dated record of what happened, carried on a History entry. Undone entries don't count. `pence` is the line's
 * total at the time (the item's price × qty), left out when the item has no price. A bought qty can be negative: a
 * tick-off taken back later.
 */
export type Fact =
  | { kind: "bought"; itemId: string; qty: number; pence?: number; estimate?: boolean; storeId?: string; shopId?: string }
  | { kind: "used"; itemId: string; qty: number }
  | { kind: "threw"; itemId: string; qty: number; pence?: number; estimate?: boolean }
  | { kind: "cooked"; recipeId: string }
  | Corrected

/**
 * A purchase put right by hand in History's Spending tab (31 Dec 2026). It stands in for what the entries in `of`
 * say was bought of the item, including earlier corrections of it, so nothing already written is changed and undoing
 * it brings back what was there. `on` is when it was bought; a null store is one that isn't known. `factsIn` in
 * insights-model.ts turns it into a bought fact. `unit` is what this purchase was counted in, when that was put right
 * too: null for the thing itself, unset for the item's own unit.
 */
export type Corrected = { kind: "corrected"; itemId: string; of: string[]; on: string; qty: number; pence?: number; estimate?: boolean; storeId: string | null; shopId?: string; unit?: [string, string] | null }

/**
 * How a change counts, for the actions that do. The facts come from each item's stock before and after, so a run
 * of taps merged into one History entry nets out (+1 then −1 is nothing).
 * - shop: a tick-off on the phone; any change is bought (taking a tick back is a negative buy).
 * - stock: a stepper, a tile or the item panel; more is bought, less is used.
 * - threw: less is thrown out.
 * `cooked` adds a cooked fact (the stock it used counts as used).
 */
export type Counts = { as: "shop" | "stock" | "threw"; storeId?: string; shopId?: string; cooked?: string }

export function factsOf(before: Record<string, Item | null | undefined> | undefined, after: Items, c: Counts): Fact[] {
  const out: Fact[] = []
  if (c.cooked) out.push({ kind: "cooked", recipeId: c.cooked })
  for (const [id, was] of Object.entries(before ?? {})) {
    const now = after[id]
    // New to the pantry (null before) counts only as a tick-off; anywhere else it's stock you already had.
    if ((!was && c.as !== "shop") || !now || now.oneOff) continue
    const d = now.inStock - (was?.inStock ?? 0)
    if (!d) continue
    const price = now.price ? { pence: Math.round(now.price * Math.abs(d)) * Math.sign(d), estimate: now.priceEstimate || undefined } : {}
    if (c.as === "shop" || (c.as === "stock" && d > 0)) {
      out.push({ kind: "bought", itemId: id, qty: d, ...price, storeId: c.storeId, shopId: c.shopId })
    } else if (d < 0 && c.as === "threw") {
      out.push({ kind: "threw", itemId: id, qty: -d, ...(now.price ? { pence: Math.round(now.price * -d), estimate: now.priceEstimate || undefined } : {}) })
    } else if (d < 0) out.push({ kind: "used", itemId: id, qty: -d })
  }
  return out
}

/** An item that changed here and on the phone since the phone's last sync. */
export type Conflict = {
  itemId: string
  here: number
  hereNote: string
  phone: number
  phoneNote: string
}

export type Db = {
  categories: Category[]
  stores: Store[]
  recipes: Recipe[]
  history: HistoryEntry[]
  conflicts: Conflict[]
  signedIn: boolean
  email: string
  defaultStoreId: string
  claudeConnected: boolean
  /** The items as they were at the last sync with Supabase. Undefined until the first sync. */
  syncedItems?: Items
  /** The categories as they were at the last sync with Supabase. */
  syncedCategories?: Category[]
  /** The stores, with their aisle numbers, as they were at the last sync with Supabase. */
  syncedStores?: Store[]
  /** The recipes as they were at the last sync with Supabase. */
  syncedRecipes?: Recipe[]
  /** The History entries as they were at the last sync, by id: a fingerprint of each. */
  syncedHistory?: Record<string, string>
  /** When this computer last synced with Supabase. */
  syncedAt?: string
}

export const locations: { value: Location; label: string }[] = [
  { value: "fridge", label: "Fridge" },
  { value: "freezer", label: "Freezer" },
  { value: "cupboard", label: "Cupboard" },
  { value: "counter", label: "Counter" },
  // Stored as "household" (the database's value), shown as Other since 21 Nov 2026.
  { value: "household", label: "Other" },
]
export const locationLabel = (l?: Location) => locations.find((x) => x.value === l)?.label ?? "No location"

// ---------- stock ----------

export const isStaple = (i: Item) => i.target > 0
export const isBulk = (i: Item) => i.type === "bulk"

/** Bulk: an open pack you've marked as running low (27 Nov 2026). */
export const isOpenLow = (i: Item) => isBulk(i) && !!i.openLow && (i.open ?? 0) > 0
/**
 * Whole packs that count towards the minimum. An open pack doesn't, unless the item says it does; a pack
 * marked running low never does.
 */
export const fullOf = (i: Item, total = i.inStock) =>
  !isBulk(i) ? total : Math.max(0, total - (i.openCounts ? (isOpenLow(i) ? 1 : 0) : i.open ?? 0))
/** An open pack running low with no full pack to follow it: one goes on the list, Staple or not. */
export const lowAndLast = (i: Item) => isOpenLow(i) && i.inStock - (i.open ?? 0) <= 0
/** How many a Staple is short of its minimum. */
export const shortfall = (i: Item) => Math.max(0, i.target - fullOf(i))
export const entryTotal = (i: Item) => (i.entries ?? []).reduce((n, e) => n + e.qty, 0)
/** How many to buy: a Staple's shortfall, or what's on the list for it, whichever is more (and one for a last pack running low). */
export const needOf = (i: Item) => Math.max(shortfall(i), entryTotal(i), lowAndLast(i) ? 1 : 0)

export type Stock = "out" | "low" | null
/** Low means half the minimum or fewer. Between half and the minimum it's below minimum, but not Low. */
export const LOW_AT = 0.5
/** Staples are Out or Low by their counts. Any bulk item is Low when its last pack is open and running low. */
export const stockOf = (i: Item): Stock =>
  isStaple(i) && i.inStock <= 0 ? "out" : (isStaple(i) && fullOf(i) <= i.target * LOW_AT) || lowAndLast(i) ? "low" : null

export function unitText(i: Item, n: number) {
  if (!i.unit) return String(n)
  return `${n} ${n === 1 ? i.unit[0] : i.unit[1]}`
}
export const unitWord = (i: Item, n: number) => (i.unit ? (n === 1 ? i.unit[0] : i.unit[1]) : "")

const singular = (name: string) => name.replace(/oes$/i, "o").replace(/([^s])s$/i, "$1")
/** "1 lemon", "2 eggs", "1 bottle of whole milk". */
export function amountOf(i: Item, n: number) {
  if (i.unit) return `${unitText(i, n)} of ${lower(i.name)}`
  return `${n} ${lower(n === 1 ? singular(i.name) : i.name)}`
}

/** What you have, the way you'd say it: "2 bags · 1 open", "1 bag · open". */
export function haveText(i: Item, sep = " · ") {
  if (i.inStock === 0 && !i.unit) return "0"
  const base = unitText(i, i.inStock)
  if (!i.open) return base
  return i.inStock === 1 ? `${base}${sep}open` : `${base}${sep}${i.open} open`
}

/** "5 units in stock", "2 bags in stock · 1 open", "none in stock". For labels; sentences use haveText. */
export function inStockText(i: Item, sep = " · ") {
  if (i.inStock === 0) return "none in stock"
  const base = `${unitText(i, i.inStock)} in stock`
  if (!i.open) return base
  return i.inStock === 1 ? `${base}${sep}open` : `${base}${sep}${i.open} open`
}

/** Keeps use-by dates and open packs in step with the stock. Dates are soonest first. */
export function normalise(i: Item): Item {
  // Counted units can be open too (1 Jan 2027). Theirs is left out when there are none, as before.
  const open = isBulk(i) ? Math.min(i.open ?? 0, i.inStock) : Math.min(i.open ?? 0, i.inStock) || undefined
  // Things that never go off keep no dates at all.
  // Every unit has its own date (since 21 Nov 2026; before, a minimum of 1 or less kept one date).
  const want = i.noExpiry ? 0 : i.inStock
  const dates = i.noExpiry ? [] : [...(i.useBy ?? [])].slice(0, want)
  while (dates.length < want) dates.push(null)
  const opened = [...(i.openedAt ?? [])].slice(0, open ?? 0)
  while (opened.length < (open ?? 0)) opened.push(null)
  // New (made from a recipe, not bought yet) until some arrives. Ordered until it's off the list.
  return { ...i, open, useBy: dates, openedAt: isBulk(i) || open ? opened : undefined, openLow: (isBulk(i) && i.openLow && (open ?? 0) > 0) || undefined, review: i.review && i.inStock <= 0 ? true : undefined, ordered: i.ordered && needOf(i) > 0 ? true : undefined }
}

/** Sets stock. Using takes open ones first, then the soonest date; buying adds an undated unit at the end. */
export function withStock(i: Item, n: number): Item {
  const next = Math.max(0, n)
  const dates = [...(i.useBy ?? [])]
  if (next < i.inStock) dates.splice(0, Math.min(dates.length, i.inStock - next))
  let open = i.open ?? 0
  if (next < i.inStock) open = Math.max(0, open - (i.inStock - next))
  return normalise({ ...i, inStock: next, useBy: dates, open, openedAt: i.openedAt?.slice(i.openedAt.length - open) })
}

// ---------- units ----------

/** One unit or pack in stock. */
export type Unit = { open: boolean; useBy: string | null; openedAt: string | null }

/** The units in stock, in the item's order: open packs first, then by use-by. */
export function unitsOf(i: Item): Unit[] {
  const open = Math.min(i.open ?? 0, i.inStock)
  return Array.from({ length: i.inStock }, (_, k) => ({
    open: k < open,
    useBy: i.noExpiry ? null : i.useBy?.[k] ?? null,
    openedAt: k < open ? i.openedAt?.[k] ?? null : null,
  }))
}

const byUseBy = (a: Unit, b: Unit) => (a.useBy ?? "9999").localeCompare(b.useBy ?? "9999")

/** Writes units back: open ones first, then soonest use-by, undated last. */
export function withUnits(i: Item, units: Unit[]): Item {
  const sorted = [...units].sort((a, b) => Number(b.open) - Number(a.open) || byUseBy(a, b))
  const open = sorted.filter((u) => u.open).length
  return normalise({
    ...i,
    inStock: sorted.length,
    open,
    useBy: i.noExpiry ? [] : sorted.map((u) => u.useBy),
    openedAt: sorted.slice(0, open).map((u) => u.openedAt),
  })
}

/** Dates in the item's order: the open ones stay first, where they are, and the rest go soonest first. */
export const sortDates = (dates: (string | null)[], open = 0) =>
  [...dates.slice(0, open), ...dates.slice(open).sort((a, b) => (a ?? "9999").localeCompare(b ?? "9999"))]

const addDays = (iso: string, days: number) => {
  const [y, m, d] = iso.split("-").map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + days))
  return t.toISOString().slice(0, 10)
}

/** A pack's use-by once opened today: the printed date, or today plus "use within", whichever is sooner. */
export function openedUseBy(i: Item, printed: string | null, today = todayIso()) {
  if (i.noExpiry) return null
  // Use within is a Bulk setting: a Counted item can still carry one from when it was Bulk.
  if (!isBulk(i) || !i.useWithinWeeks) return printed
  const limit = addDays(today, i.useWithinWeeks * 7)
  return !printed || limit < printed ? limit : printed
}

/**
 * Opens a pack, or one of a Counted item (it still counts towards the minimum until it's used): the one at `index` in unitsOf, or the soonest full one. Returns the item and the
 * pack's new use-by when opening moved it.
 */
export function openUnit(i: Item, index?: number): { item: Item; movedTo: string | null } {
  const units = unitsOf(i)
  const k = index ?? units.findIndex((u) => !u.open)
  const u = units[k]
  if (!u || u.open) return { item: i, movedTo: null }
  const today = todayIso()
  const useBy = openedUseBy(i, u.useBy, today)
  units[k] = { open: true, useBy, openedAt: today }
  return { item: withUnits(i, units), movedTo: useBy !== u.useBy ? useBy : null }
}

/** Bought more: list entries are settled by what came in, oldest first. */
export function settle(entries: ListEntry[] | undefined, bought: number): ListEntry[] | undefined {
  if (!entries?.length || bought <= 0) return entries
  let left = bought
  const out: ListEntry[] = []
  for (const e of entries) {
    if (left >= e.qty) left -= e.qty
    else {
      out.push({ ...e, qty: e.qty - left })
      left = 0
    }
  }
  return out
}

// ---------- dates ----------

const DAY = 86_400_000
const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
export const daysUntil = (iso: string) => Math.round((startOf(new Date(iso)) - startOf(new Date())) / DAY)
export const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10)

/** "Today", "Tomorrow", "17 Nov", or "Mar 2027" when it's months away. */
export function dateText(iso: string | null | undefined) {
  if (!iso) return "–"
  const n = daysUntil(iso)
  if (n === 0) return "Today"
  if (n === 1) return "Tomorrow"
  const d = new Date(iso)
  if (n > 120 || n < -300) return d.toLocaleDateString("en-GB", { month: "short", year: "numeric" })
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
}
export function inDaysText(iso: string | null | undefined) {
  if (!iso) return ""
  const n = daysUntil(iso)
  if (n < 0) return `${plural(-n, "day")} ago`
  if (n === 0) return "Today"
  if (n === 1) return "Tomorrow"
  // Far-off dates don't need a countdown.
  return n > 30 ? "" : `In ${plural(n, "day")}`
}
/** The soonest use-by date for something you have. */
export const soonest = (i: Item) => (i.inStock > 0 && !i.noExpiry ? [...(i.useBy ?? [])].filter((d): d is string => !!d).sort()[0] ?? null : null)

/** "Just now", "12 min ago", "Today, 09:14", "Yesterday, 11:05", "Thu 12 Nov". */
export function whenText(iso: string) {
  const d = new Date(iso)
  const mins = Math.round((Date.now() - d.getTime()) / 60_000)
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
  if (mins >= 0 && mins < 1) return "Just now"
  if (mins >= 0 && mins < 60) return `${mins} min ago`
  const days = Math.round((startOf(new Date()) - startOf(d)) / DAY)
  if (days === 0) return `Today, ${time}`
  if (days === 1) return `Yesterday, ${time}`
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })
}
export const isToday = (iso: string) => startOf(new Date(iso)) === startOf(new Date())
export const timeText = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" })

/** Who added a recipe, as it reads in a sentence. */
export const addedByName = (by: Recipe["addedBy"]) => (by === "claude" ? "Claude" : by === "collca" ? "Collca" : "you")
/** When a recipe was added: "today", or a short date. */
export const addedWhen = (iso: string) => (isToday(iso) ? "today" : shortDate(iso))

// ---------- text ----------

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
/** 285 as "2.85", for a price field; nothing for no price. */
export const penceText = (p?: number) => (p ? (p / 100).toFixed(2) : "")
export function parsePence(text: string) {
  const v = parseFloat(text.replace(/[£,\s]/g, ""))
  return Number.isFinite(v) && v > 0 ? Math.round(v * 100) : undefined
}
export const money = (pence: number) => `£${(pence / 100).toFixed(2)}`
/** "a", "a and b", "a, b and c". */
export function nameList(names: string[]) {
  if (names.length <= 1) return names.join("")
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
}
export const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Why a Staple is where it is, as a sentence for the item panel. */
export function stockSentence(i: Item) {
  const need = needOf(i)
  const listed = need > 0 ? `so ${need} ${need === 1 ? "is" : "are"} on the shopping list.` : "so nothing's on the shopping list."
  if (lowAndLast(i) && shortfall(i) === 0) return `The open ${unitNames(i)[0]} is running low and there's no full one, so 1 is on the shopping list.`
  if (!isStaple(i)) {
    const e = entryTotal(i)
    return e ? `Not a Staple. ${e} on the shopping list.` : "Not a Staple, so it only goes on the list when you add it."
  }
  if (isBulk(i) && i.open && !i.openCounts) {
    return `${cap(haveText(i, ", "))}. An open ${i.unit?.[0] ?? "pack"} counts as less than a full one, ${listed}`
  }
  const s = shortfall(i)
  if (s === 0) return `At or above its minimum, ${listed}`
  return `${s} below minimum, ${listed}`
}

/** An item's unit names, singular and plural: its own, or "pack" for Bulk and "item" otherwise. */
export const unitNames = (i: Item): [string, string] => i.unit ?? (isBulk(i) ? ["pack", "packs"] : ["item", "items"])

export type ListBox = { on: boolean; head: string; reason: string }

/** Who or what put entries on the list: "for Lamb vindaloo and by you". */
function entrySources(i: Item) {
  const out: string[] = []
  for (const e of i.entries ?? []) {
    const t = e.source.kind === "recipe" ? `for ${e.source.recipe}` : e.source.kind === "claude" ? "by Claude" : "by you"
    if (!out.includes(t)) out.push(t)
  }
  return nameList(out)
}

/** The item panel's shopping-list box: whether it's on the list and why, in a sentence. */
export function listBox(i: Item): ListBox {
  const [, many] = unitNames(i)
  const t = i.target
  const short = shortfall(i)
  const listed = entryTotal(i)
  const full = fullOf(i)
  const opensDontCount = isBulk(i) && !i.openCounts && (i.open ?? 0) > 0
  if (short > 0) {
    const need = needOf(i)
    let reason = i.inStock === 0
      ? `None left, and your minimum is ${t}.`
      : opensDontCount
        ? `Open ${many} don't count towards your minimum of ${t}. You have ${full} full, so ${short} ${short === 1 ? "is" : "are"} on the list.`
        : `You have ${full}, below your minimum of ${t}.`
    if (listed > short) reason += ` ${listed} ${listed === 1 ? "was" : "were"} added ${entrySources(i)}.`
    return { on: true, head: `${need} on the shopping list`, reason }
  }
  if (lowAndLast(i) && listed === 0) {
    return { on: true, head: "1 on the shopping list", reason: `The open ${unitNames(i)[0]} is running low and there's no full one to follow it.` }
  }
  if (listed > 0) {
    const why = isStaple(i) ? `It meets your minimum of ${t}.` : "It isn't a Staple, so it only goes on the list when you or a recipe adds it."
    return { on: true, head: `${listed} on the shopping list`, reason: `Added ${entrySources(i)}. ${why}` }
  }
  if (!isStaple(i)) return { on: false, head: "Not on the shopping list", reason: "It isn't a Staple, so it only goes on the list if you add it yourself." }
  const has = isBulk(i) && !i.openCounts ? `${full} full ${full === 1 ? unitNames(i)[0] : many} ${full === 1 ? "meets" : "meet"}` : `You have ${full}, which meets`
  return { on: false, head: "Not on the shopping list", reason: `${has} your minimum of ${t}. It goes on the list when that drops below ${t}.` }
}

/** The same box while adding an item, before it exists. */
export function addListBox(i: Item): ListBox {
  const [, many] = unitNames(i)
  const bulk = isBulk(i)
  const open = bulk && !i.openCounts ? i.open ?? 0 : 0
  const full = fullOf(i)
  if (!isStaple(i)) return { on: false, head: "Not a Staple", reason: "It won't go on the shopping list by itself. Set a minimum under Stock rules to change that." }
  const adding = `You're adding ${full}${bulk ? " full" : ""}`
  if (full < i.target) {
    const need = i.target - full
    return { on: true, head: `A Staple, and ${need} will go straight on the shopping list`, reason: `${open ? `Open ${many} don't count. ` : ""}${adding}, below your minimum of ${i.target}.` }
  }
  return { on: false, head: "A Staple, not on the shopping list yet", reason: `${adding}, which meets your minimum of ${i.target}.` }
}

// ---------- matching ----------

const norm = (s: string) => s.toLowerCase().trim().replace(/(es|s)$/, "")
export const namesOf = (i: Item) => [i.name, ...(i.otherNames ?? [])]
export const matchesName = (i: Item, q: string) => namesOf(i).some((n) => norm(n) === norm(q))
export const containsText = (s: string, q: string) => s.toLowerCase().includes(q.trim().toLowerCase())

/** Edit distance, for "Did you mean". */
export function distance(a: string, b: string) {
  const m = a.length
  const n = b.length
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)])
  for (let j = 1; j <= n; j++) d[0][j] = j
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[m][n]
}

// ---------- shopping list ----------

export type Reason =
  | { kind: "staple"; stock: Stock }
  /** Not short of a minimum, but the last pack is open and running low. */
  | { kind: "low" }
  | { kind: "recipe"; recipe: string }
  | { kind: "claude"; at?: string }
  | { kind: "hand" }

export type ListRow = { item: Item; qty: number; reasons: Reason[]; group: "staples" | "recipes" | "added" }

export function listRows(items: Items): ListRow[] {
  return Object.values(items)
    .filter((i) => needOf(i) > 0)
    .map((i) => {
      const reasons: Reason[] = []
      if (shortfall(i) > 0) reasons.push({ kind: "staple", stock: stockOf(i) })
      else if (lowAndLast(i)) reasons.push({ kind: "low" })
      for (const e of i.entries ?? []) {
        if (e.source.kind === "recipe") reasons.push({ kind: "recipe", recipe: e.source.recipe })
        else if (e.source.kind === "claude") reasons.push({ kind: "claude", at: e.at })
        else reasons.push({ kind: "hand" })
      }
      const first = reasons[0]?.kind
      return { item: i, qty: needOf(i), reasons, group: first === "staple" || first === "low" ? "staples" : first === "recipe" ? "recipes" : "added" }
    })
}

/**
 * The shopping list's estimated total, from each item's price each times how many to buy. Rows with
 * no price aren't in the figure, so they're counted; so are rows whose price is an estimate. The
 * figure is approximate when either count is above 0.
 */
export function listTotal(rows: ListRow[]) {
  let pence = 0
  let unpriced = 0
  let estimated = 0
  for (const r of rows) {
    if (!r.item.price) { unpriced++; continue }
    pence += r.item.price * r.qty
    if (r.item.priceEstimate) estimated++
  }
  return { pence, unpriced, estimated, approximate: unpriced > 0 || estimated > 0 }
}

/** A category's aisle number in a store; null when it has none, or the store has no aisle numbers. */
export const aisleNumber = (store: Store, categoryId: string): number | null => (store.noAisleNumbers ? null : store.aisles[categoryId] ?? null)

/** Whether a store sells a category: it has an aisle number there, or (with no aisle numbers) it's ticked. */
export const sells = (store: Store, categoryId: string) =>
  store.noAisleNumbers ? (store.sells ?? []).includes(categoryId) : aisleNumber(store, categoryId) !== null

/**
 * Whether an item goes on a store's list. "Any store" (no store chosen) means every store's list, in
 * that store's aisle if it has one, otherwise at the end (Isaac's call, 21 Nov 2026). An item tied to
 * stores is on theirs only.
 */
export function soldAt(i: Item, store: Store) {
  return i.where.length === 0 || i.where.includes(store.id)
}

/** Categories A to Z, for every list and menu that isn't in walking order. */
export const categoriesAtoZ = (categories: Category[]) => [...categories].sort((a, b) => a.name.localeCompare(b.name))

/** A store's aisles in walking order. Categories with no number go at the end, A to Z. With no aisle numbers, all A to Z. */
export function aisleOrder(store: Store, categories: Category[]) {
  return categoriesAtoZ(categories).sort((a, b) => (aisleNumber(store, a.id) ?? 999) - (aisleNumber(store, b.id) ?? 999))
}
export const numberedAisles = (store: Store) => (store.noAisleNumbers ? 0 : new Set(Object.values(store.aisles).filter((n) => n !== null)).size)

// ---------- aisles on items (Batch 4, 24 Nov 2026) ----------
// Aisles belong to stores and sit on each item: a number or a named place, blank until set. Tags don't set
// them, but they suggest them (guessAisle, 27 Nov 2026). A store walks No aisle first, then the numbers in order, then its named places in their own order.

export type { AisleValue } from "../../shared/src/pantry"
type Aisle = number | string

/** An item's aisle in a store, or null when it has none there (or the store has no aisle numbers). */
export const itemAisle = (i: Item, store: Store | undefined): Aisle | null =>
  !store || store.noAisleNumbers ? null : (i.aisleAt?.[store.id] ?? null)

/** "Aisle 4", "Freezer" or "No aisle". */
export const aisleTitle = (a: Aisle | null) => (a === null ? "No aisle" : typeof a === "number" ? `Aisle ${a}` : a)

/** The key an aisle's label is kept under: its number, or a place name in lower case. */
export const aisleKey = (a: Aisle) => (typeof a === "number" ? String(a) : a.trim().toLowerCase())

/** A store's label for one of its aisles ("Dairy and eggs"), if it has one. */
export const aisleLabel = (store: Store | undefined, a: Aisle | null) => (a === null ? undefined : store?.aisleLabels?.[aisleKey(a)] || undefined)

/** Where an aisle comes in a store's walk: No aisle, the numbers, the store's places, then any other place A to Z. */
export function aisleRank(store: Store | undefined, a: Aisle | null): [number, number, string] {
  if (a === null) return [0, 0, ""]
  if (typeof a === "number") return [1, a, ""]
  const k = (store?.places ?? []).findIndex((p) => p.toLowerCase() === a.toLowerCase())
  return k >= 0 ? [2, k, ""] : [3, 0, a.toLowerCase()]
}
export function compareAisles(store: Store | undefined, a: Aisle | null, b: Aisle | null) {
  const [x1, x2, x3] = aisleRank(store, a)
  const [y1, y2, y3] = aisleRank(store, b)
  return x1 - y1 || x2 - y2 || x3.localeCompare(y3)
}

/** Sets (or, with null, clears) an item's aisle in one store. */
export function withAisle(i: Item, storeId: string, a: Aisle | null): Item {
  const aisleAt = { ...(i.aisleAt ?? {}) }
  if (a === null || a === "") delete aisleAt[storeId]
  else aisleAt[storeId] = typeof a === "string" ? a.trim() : a
  return { ...i, aisleAt: Object.keys(aisleAt).length ? aisleAt : undefined }
}

/** The aisles a store has used so far, in walking order, each with its items (A to Z). For fixing mistakes. */
export function storeAisles(store: Store, items: Item[]): { aisle: Aisle; items: Item[] }[] {
  const groups = new Map<string, { aisle: Aisle; items: Item[] }>()
  for (const i of items) {
    const a = i.aisleAt?.[store.id]
    if (a === undefined || a === null || a === "") continue
    const key = typeof a === "number" ? `n${a}` : `p${a.toLowerCase()}`
    const g = groups.get(key) ?? { aisle: a, items: [] }
    g.items.push(i)
    groups.set(key, g)
  }
  return [...groups.values()]
    .sort((x, y) => compareAisles(store, x.aisle, y.aisle))
    .map((g) => ({ ...g, items: g.items.sort((x, y) => x.name.localeCompare(y.name)) }))
}

/** The highest aisle number a store has used (0 when none). */
export const highestAisle = (store: Store, items: Item[]) =>
  Math.max(0, ...items.map((i) => i.aisleAt?.[store.id]).filter((a): a is number => typeof a === "number"))

/** Number tiles when asking for an aisle unless the store says otherwise (Isaac's change, 24 Nov 2026). */
export const DEFAULT_AISLES = 20

/**
 * How many number tiles to show for a store: its number of aisles when set in its settings, otherwise 20, or as far as
 * the store has already gone if that's more. Anything higher is typed in.
 */
export const aisleTiles = (store: Store, items: Item[]) => store.aisleCount ?? Math.max(DEFAULT_AISLES, highestAisle(store, items))

// ---------- aisle guesses from tags (Isaac's idea, 27 Nov 2026) ----------
// The app learns where things go from the items you've placed: in each store, each tag's placed items vote for
// their aisles. A tag whose items mostly share one aisle (Tinned) counts for a lot; one with under half its items
// in any one aisle (Staples) doesn't count. It guesses only when the vote is clear, since a wrong guess is worse than none.

/** A guessed aisle for an item in one store, with the tag that says most for it ("4 of your 5 Tinned items"). */
export type AisleGuess = { itemId: string; storeId: string; aisle: Aisle; tagId: string; agree: number; of: number }

/** At least this many placed items must agree with a guess. */
export const GUESS_MIN_AGREE = 2
/** A tag votes only when at least this share of its placed items are in one aisle. */
export const GUESS_MIN_TAG = 1 / 2
/** The winning aisle's share of the weighted vote. */
export const GUESS_MIN_SHARE = 2 / 3

type TagAisles = { total: number; top: number; aisles: Map<string, { aisle: Aisle; n: number }> }

/** Each tag's placed items in a store, counted by aisle. */
function tagAisles(store: Store, items: Item[]): Map<string, TagAisles> {
  const byTag = new Map<string, TagAisles>()
  if (store.noAisleNumbers) return byTag
  for (const i of items) {
    const a = i.aisleAt?.[store.id]
    if (a === undefined || a === null || a === "") continue
    for (const t of tagsOf(i)) {
      const g = byTag.get(t) ?? { total: 0, top: 0, aisles: new Map() }
      const k = aisleKey(a)
      const e = g.aisles.get(k) ?? { aisle: a, n: 0 }
      e.n++
      g.aisles.set(k, e)
      g.total++
      g.top = Math.max(g.top, e.n)
      byTag.set(t, g)
    }
  }
  return byTag
}

function guessFrom(byTag: Map<string, TagAisles>, store: Store, item: Item): AisleGuess | null {
  if (store.noAisleNumbers || itemAisle(item, store) !== null) return null
  // Each tag with two or more placed items spreads a vote across its aisles, weighted by how often its items share one.
  const score = new Map<string, { aisle: Aisle; s: number; best?: { tagId: string; s: number; n: number; of: number } }>()
  let sum = 0
  for (const t of tagsOf(item)) {
    const g = byTag.get(t)
    if (!g || g.total < 2) continue
    // Less than half in any one aisle: the tag is spread across the shop and says nothing about where this goes.
    const weight = g.top / g.total
    if (weight < GUESS_MIN_TAG) continue
    for (const [k, e] of g.aisles) {
      const s = weight * (e.n / g.total)
      const v = score.get(k) ?? { aisle: e.aisle, s: 0 }
      v.s += s
      if (!v.best || s > v.best.s) v.best = { tagId: t, s, n: e.n, of: g.total }
      score.set(k, v)
      sum += s
    }
  }
  let win: { aisle: Aisle; s: number; best?: { tagId: string; s: number; n: number; of: number } } | undefined
  for (const v of score.values()) if (!win || v.s > win.s) win = v
  if (!win?.best || sum === 0 || win.s / sum < GUESS_MIN_SHARE || win.best.n < GUESS_MIN_AGREE) return null
  return { itemId: item.id, storeId: store.id, aisle: win.aisle, tagId: win.best.tagId, agree: win.best.n, of: win.best.of }
}

/** A guess for one item's aisle in a store from its tags, or null when it has an aisle there or the vote isn't clear. */
export const guessAisle = (store: Store, items: Item[], item: Item) => guessFrom(tagAisles(store, items), store, item)

/** Why a guess: "4 of your 5 Tinned items are in aisle 7", "Both your Dairy items are at the Tills". */
export function aisleGuessReason(g: AisleGuess, tagName: string) {
  const where = typeof g.aisle === "number" ? `in aisle ${g.aisle}` : `at ${g.aisle}`
  const items = `${tagName} items`
  if (g.agree === g.of) return `${g.of === 2 ? "Both" : `All ${g.of} of`} your ${items} are ${where}`
  return `${g.agree} of your ${g.of} ${items} are ${where}`
}

/** Guesses for every item with no aisle in a store (one-off items left out), A to Z. */
export function guessAisles(store: Store, items: Item[]): AisleGuess[] {
  const byTag = tagAisles(store, items)
  return items
    .filter((i) => !i.oneOff)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((i) => guessFrom(byTag, store, i))
    .filter((g): g is AisleGuess => g !== null)
}

/** An item's tags (what the code calls categories), in order. Items from before Batch 4b have only categoryId. */
export const tagsOf = (i: Item): string[] => i.tagIds ?? (i.categoryId ? [i.categoryId] : [])

/** Whether an item has a tag. */
export const hasTag = (i: Item, tagId: string) => tagsOf(i).includes(tagId)

/** Gives an item these tags. categoryId follows the first, for apps that know one tag. */
export const withTags = (i: Item, tags: string[]): Item => {
  const unique = [...new Set(tags.filter(Boolean))]
  return { ...i, tagIds: unique, categoryId: unique[0] ?? "" }
}

// ---------- recipes ----------

/** have: enough. some: an open pack, maybe not enough. listed: on the list. short: neither. little: more than your packs hold. */
export type IngredientStatus = "have" | "some" | "listed" | "short" | "little" | "unlinked"

export type IngredientRow = {
  ing: Ingredient
  item: Item | undefined
  status: IngredientStatus
  /** Counted: how many the recipe needs at these servings. */
  need: number
  /** Short by this many (counted). */
  missing: number
  /** Bulk with a pack size: how much is needed and the most your packs could hold. */
  required?: number
  capacity?: number
  text: string
}

/** Scales the first number in the wording: "200 g linguine" × 2 → "400 g linguine". */
export function scaleText(text: string, factor: number) {
  if (factor === 1) return text
  const fractions: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 }
  return text.replace(/(\d+(?:\.\d+)?)?\s?([½¼¾⅓⅔])?/, (m, num, frac) => {
    if (!num && !frac) return m
    const value = (num ? parseFloat(num) : 0) + (frac ? fractions[frac] : 0)
    const scaled = Math.round(value * factor * 100) / 100
    const whole = Math.floor(scaled)
    const rest = scaled - whole
    const fracOut = Object.entries(fractions).find(([, v]) => Math.abs(v - rest) < 0.02)?.[0]
    const out = rest < 0.02 ? String(whole) : fracOut ? `${whole || ""}${fracOut}` : String(scaled)
    return m.endsWith(" ") ? `${out} ` : out
  })
    // 1200 g reads better as 1.2 kg.
    .replace(/^(\d+(?:\.\d+)?) (g|ml)\b/, (m, n, unit) => (parseFloat(n) >= 1000 ? `${parseFloat(n) / 1000} ${unit === "g" ? "kg" : "l"}` : m))
    // "1 jar" scaled up becomes "4 jars", not "4 jar".
    .replace(/^(\d+(?:\.\d+)?|[½¼¾⅓⅔]) (jar|tin|clove|bulb|bunch|pack|bag|slice|fillet|lemon|chilli|pepper|aubergine|box|bottle|spring onion|egg)\b(?!s)/, (m, n, word) =>
      parseFloat(n) > 1 ? `${n} ${/(ch|x)$/.test(word) ? `${word}es` : `${word}s`}` : m)
}

export function measureText(n: number, measure: "g" | "ml") {
  if (n >= 1000) return `${Math.round(n / 100) / 10} ${measure === "g" ? "kg" : "l"}`
  return `${n} ${measure}`
}

/**
 * Plain water: "250ml water", "boiling water", "a splash of water", "water, to cover". Always to hand, so it never
 * needs a pantry item and never goes on the list. Kelp, coconut, rose and sparkling water are real ingredients.
 */
export function isWater(text: string) {
  const name = text.toLowerCase().split(/[,(]| to | for | as | or /)[0].trim()
  return /^(?:about |approx\.? |around |roughly )?(?:(?:a |an )?(?:splash|little|dash|drop|drizzle|glass|cup|jug|bit)(?:s)? of |some |extra )?(?:[\d½¼¾⅓⅔.\/\s-]+\s*(?:ml|l|litres?|liters?|cups?|tbsp|tsp|tablespoons?|teaspoons?|pints?|fl ?oz|g)?\.?\s+(?:of\s+)?)?(?:(?:cold|warm|hot|boiling|just-boiled|freshly boiled|boiled|tap|lukewarm|tepid|ice|iced|ice-cold|filtered|fresh)\s+)*water$/.test(name)
}

export function ingredientRow(ing: Ingredient, items: Items, factor = 1): IngredientRow {
  const item = ing.itemId ? items[ing.itemId] : undefined
  const text = scaleText(ing.text, factor)
  const need = ing.partial ? 1 : Math.max(1, Math.ceil(ing.need * factor))
  if (!item) return { ing, item, status: isWater(ing.text) ? "have" : "unlinked", need, missing: 0, text }
  if (isBulk(item) && item.packSize && ing.uses) {
    const required = Math.round(ing.uses * factor)
    const capacity = item.inStock * item.packSize.amount
    if (item.inStock > 0 && required > capacity) return { ing, item, status: "little", need, missing: 0, required, capacity, text }
  }
  if (isBulk(item) || ing.partial) {
    if (item.inStock > 0) return { ing, item, status: isBulk(item) && item.open ? "some" : "have", need, missing: 0, text }
  } else if (item.inStock >= need) return { ing, item, status: "have", need, missing: 0, text }
  const missing = isBulk(item) || ing.partial ? 1 : need - item.inStock
  return { ing, item, status: needOf(item) > 0 ? "listed" : "short", need, missing, text }
}

export type RecipeInfo = {
  rows: IngredientRow[]
  /** Not in stock (whether or not it's on the list), packs that are too small, and ingredients with no pantry item. */
  short: IngredientRow[]
  canCook: boolean
  /** The ingredient in stock that goes off first, if within two weeks. */
  usesUp: { item: Item; date: string } | null
  /** Needed ingredients you have. */
  have: number
  /** Ingredients that aren't optional. */
  needed: number
}

export function recipeInfo(recipe: Recipe, items: Items, factor = 1): RecipeInfo {
  const rows = recipe.ingredients.map((ing) => ingredientRow(ing, items, factor))
  // An ingredient with no pantry item is short too: you don't have it, and the app can't add it to the list.
  // Optional ones never count as missing.
  const short = rows.filter((r) => !r.ing.optional && (r.status === "short" || r.status === "listed" || r.status === "little" || r.status === "unlinked"))
  let usesUp: RecipeInfo["usesUp"] = null
  for (const r of rows) {
    if (!r.item || r.status === "short" || r.status === "listed") continue
    const d = soonest(r.item)
    if (d && daysUntil(d) <= 14 && (!usesUp || d < usesUp.date)) usesUp = { item: r.item, date: d }
  }
  const have = rows.filter((r) => !r.ing.optional && (r.status === "have" || r.status === "some")).length
  const needed = rows.filter((r) => !r.ing.optional).length
  return { rows, short, canCook: short.length === 0, usesUp, have, needed }
}

/** How many of this item the list holds for this recipe. */
export function recipeQty(row: IngredientRow, recipe: Recipe) {
  if (!row.item) return 0
  return (row.item.entries ?? []).filter((e) => e.source.kind === "recipe" && e.source.recipe === recipe.name).reduce((n, e) => n + e.qty, 0)
}

/** On the list: this recipe's entry for the item, or anything else that has it listed. */
export const isListedItem = (row: IngredientRow, recipe: Recipe) => !!row.item && (recipeQty(row, recipe) > 0 || needOf(row.item) > 0)

/**
 * Positions of the ingredients still to sort out: not linked to a pantry item, or short and not on the shopping list.
 * The same ones Want to cook adds. Optional ones are left out.
 */
export const toSortOut = (info: RecipeInfo, recipe: Recipe) =>
  info.rows.flatMap((r, k) => (!r.ing.optional && (r.status === "unlinked" || ((r.status === "short" || r.status === "little") && !isListedItem(r, recipe))) ? [k] : []))

export const shortNames = (info: RecipeInfo, max = 3) => {
  const names = info.short.map((r) => (r.item ? r.item.name : r.text))
  const shown = names.slice(0, max).map((n, i) => (i === 0 ? n : lower(n)))
  return names.length > max ? `${shown.join(", ")} +${names.length - max}` : shown.join(", ")
}

export const usesUpText = (u: RecipeInfo["usesUp"]) =>
  u ? `Uses ${lower(u.item.name)}, use by ${daysUntil(u.date) <= 1 ? lower(dateText(u.date)) : dateText(u.date)}` : null

/** Recipes that use what goes off soonest come first. */
export function byUseFirst(a: { info: RecipeInfo; recipe: Recipe }, b: { info: RecipeInfo; recipe: Recipe }) {
  const da = a.info.usesUp?.date ?? "9999"
  const db = b.info.usesUp?.date ?? "9999"
  return da < db ? -1 : da > db ? 1 : a.recipe.name.localeCompare(b.recipe.name)
}

export const recipesUsing = (recipes: Recipe[], itemId: string) => recipes.filter((r) => r.ingredients.some((i) => i.itemId === itemId))

export const minutesBand = (m: number) => (m <= 0 ? "unknown" : m < 20 ? "under20" : m <= 40 ? "20to40" : "over40")
export const recipeTags = (r: Recipe) => [...(r.tags ?? []), ...(r.meal ? [r.meal] : [])]

// ---------- ingredients that aren't in the pantry ----------

const UNIT_WORDS = "g|kg|ml|l|litres?|tsp|tbsp|teaspoons?|tablespoons?|cups?|handfuls?|bunch(?:es)?|pinch(?:es)?|tins?|cans?|packs?|packets?|bags?|jars?|cloves?|slices?|sprigs?|large|small|medium|big|a|an|some|of"

/**
 * A name for a pantry item from the recipe's wording: "15g Parmesan, finely grated, plus extra" becomes
 * "Parmesan". A guess, for the shopping list; it can be changed when the item is reviewed.
 */
export function ingredientName(text: string) {
  const base = text.split(",")[0].replace(/\(.*?\)/g, " ").replace(/\b(plus|to serve|to taste|optional)\b.*$/i, " ")
  let t = base.trim()
  for (;;) {
    const next = t.replace(new RegExp(`^(?:[\\d½¼¾⅓⅔./-]+\\s*)?(?:${UNIT_WORDS})\\b\\s*`, "i"), "").replace(/^[\d½¼¾⅓⅔./-]+\s*/, "")
    if (next === t) break
    t = next
  }
  return cap(t.trim() || text.trim())
}

/** Category and location for a new item, taken from the pantry item whose name shares the most words with it. */
export function guessPlace(name: string, items: Items): { categoryId: string; location?: Item["location"] } {
  const words = lower(name).split(/\s+/).filter((w) => w.length > 2)
  let best: Item | undefined
  let score = 0
  for (const i of Object.values(items)) {
    if (i.oneOff || !i.categoryId) continue
    const theirs = lower(i.name).split(/\s+/)
    const n = words.filter((w) => theirs.includes(w)).length
    if (n > score) (score = n), (best = i)
  }
  return best ? { categoryId: best.categoryId, location: best.location } : { categoryId: "" }
}
