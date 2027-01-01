// Everything the phone keeps. It's saved on the phone (AsyncStorage) after every change, so the app opens and
// works with no signal, and it's synced with Supabase by itself whenever there's signal (src/data/sync.ts).
//
// The shapes are the pantry's own (prototypes/shared/src/pantry.ts), so the phone, Collca on the web and the
// Claude connection all read and write the same items, recipes, categories and stores.
import type { Category, HistoryEntry, Item, Items, ListEntry, Recipe, Store } from "../../../prototypes/pantry-app/src/model"
import type { GroupBy, ListFilter } from "../logic/list"
import type { PantryView } from "../logic/pantry"
import type { Place, Spot } from "../logic/places"
import type { EntryFacts } from "../logic/prices"
import type { SpendBy } from "../logic/spending"
import type { Timer } from "../logic/timers"
import type { ColourTheme } from "../../../prototypes/shared/src/colour-theme"
import type { RecipeFilter } from "../logic/recipes"
import type { RecipeSort } from "../logic/sort"

export type { Category, HistoryEntry, Item, Items, ListEntry, Recipe, Store }

export type Theme = "light" | "dark" | "system"

/** One row of the shop in progress: how many were needed when it joined the list, and how many you've got. */
export type ShopRow = {
  need: number
  /** What it needed, when you got more than that (`need` is then what you got). */
  needed?: number
  got: number
  /** The item's list entries before anything was ticked, so "Not got it" can put them back. */
  entries?: ListEntry[]
  /** Whether it was New before anything was ticked. */
  review?: boolean
  /** Its bought date before anything was ticked, so "Not got it" puts it back. */
  boughtAt?: string
  /** Skipped this shop: off the list until you change stores or start a new list. Still needs buying. */
  skipped?: boolean
}

/**
 * The shop in progress. Ticking adds stock straight away (and it syncs), so a ticked item would drop off a
 * plain shopping list. The shop remembers what was on the list, so ticked things stay on screen, struck
 * through, until you start a new list.
 */
export type Shop = { startedAt: string; rows: Record<string, ShopRow> }

/** An item changed on this phone and somewhere else, in the same field, since the last sync. */
export type Conflict = {
  itemId: string
  /** The fields that clash, e.g. ["inStock"]. */
  fields: string[]
  /** The other side's version, as Supabase has it. */
  remote: Item
  /** When the other side changed it. */
  remoteAt?: string
}

/** What was in Supabase at the last sync. A difference from it is a change made on this phone. */
export type Synced = { items: Items; categories: Category[]; stores: Store[]; recipes: Recipe[] }

export type PhoneState = {
  v: 1
  /** The signed-in account this pantry belongs to. */
  owner: { id: string; email: string } | null
  items: Items
  categories: Category[]
  stores: Store[]
  recipes: Recipe[]
  /** Null until the first sync after signing in. */
  synced: Synced | null
  /** History entries for changes made here, waiting to go to Collca's History. */
  outbox: HistoryEntry[]
  /** This shop's tick-offs of things that had no price, so one given afterwards counts (src/logic/prices.ts). */
  unpriced?: EntryFacts[]
  /** Ticks already sent whose price came later: their facts, waiting to go up. */
  factFixes?: EntryFacts[]
  conflicts: Conflict[]
  /**
   * Shop at (31 Dec 2026): whose items the list shows: a store's id, "" for All stores, or NO_STORE for items with no
   * store (src/logic/shop-at.ts). Kept on this phone, not synced. It replaced `storeId`, the one store you were in.
   */
  shopAt: string
  /** "Suggest the store I'm in" turned on (31 Dec 2026). Kept on this phone, not synced. */
  suggestStore?: boolean
  /**
   * Where each store is, by store id, learned from where things were ticked off, and spots you've said aren't it
   * (src/logic/places.ts). Kept on this phone, never synced.
   */
  places?: Record<string, Place[]>
  notPlaces?: Record<string, Spot[]>
  /** Which heading the list is showing: an index into its aisles (or tags), or "all" for everything A to Z. */
  aisle: number | "all"
  /** Shopping by aisle (the default) or by tag (Batch 4). Kept on this phone, not synced. */
  groupBy?: GroupBy
  /**
   * Aisle guesses you said no to (27 Nov 2026), "storeId:itemId" to the guessed aisle's key, so they don't come back.
   * A different guess for the same item shows again. Kept on this phone, not synced.
   */
  aisleNo?: Record<string, string>
  /** "Ask for the aisle after ticking off" turned off (Batch 4). Kept on this phone, not synced. */
  noAislePrompt?: boolean
  /** "Ask for a missing price after ticking off" turned off (31 Dec 2026). Kept on this phone, not synced. */
  noPricePrompt?: boolean
  /** Home's spending chart by month; unset is by week (1 Jan 2027). Kept on this phone, not synced. */
  spendBy?: SpendBy
  /** What you've searched for, newest first (Batch 5). Kept on this phone, not synced. */
  recentSearches?: string[]
  /** Recipe timers running or finished and not yet dismissed (Batch 6). Kept on this phone, not synced. */
  timers?: Timer[]
  shop: Shop | null
  /** The list filters. Kept through a shop; cleared when a new list starts. */
  filter?: ListFilter
  /** The pantry's "In stock only" switch turned off: show everything. Kept on this phone, not synced. */
  pantryAll?: boolean
  /** All items' sort and filters (its Filters sheet). Kept on this phone, not synced. */
  pantryView?: PantryView
  /** The recipe lists' filters and sort (their Filters sheet, 26 Nov 2026). Kept on this phone, not synced. */
  recipeFilter?: RecipeFilter
  recipeSort?: RecipeSort
  theme: Theme
  /**
   * The colour theme (Walnut or Thyme) and when it was chosen. Saved on the account so the web matches;
   * this copy lets the phone start in the right theme offline. `unsent` until the account has it.
   */
  colourTheme?: { theme: ColourTheme; at?: string; unsent?: boolean }
  syncedAt?: string
}

export const emptyState = (): PhoneState => ({
  v: 1,
  owner: null,
  items: {},
  categories: [],
  stores: [],
  recipes: [],
  synced: null,
  outbox: [],
  conflicts: [],
  shopAt: "",
  aisle: 0,
  shop: null,
  theme: "system",
})
