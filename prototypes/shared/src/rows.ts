// Turning Supabase rows into the shapes the apps use (and back). Pure, with no Supabase client, so
// the Claude connection's server (prototypes/claude-connection) can use the same mapping as the apps.
import type { ListEntry, ListSource, SharedItem, SharedRecipe } from "./pantry"
import { groupName, methodLines, readMethod } from "./subheadings"

/** One row of `list_entries`: an entry on the shopping list for an item. */
export type ListEntryRow = { position: number; kind: ListSource["kind"]; recipe: string | null; qty: number; at: string | null }

/** The columns to select from `items`, with each item's list entries. */
export const ITEM_SELECT = "*, list_entries(position, kind, recipe, qty, at)"

export const toEntry = (r: ListEntryRow): ListEntry => ({
  source: r.kind === "recipe" ? { kind: "recipe", recipe: r.recipe ?? "" } : { kind: r.kind },
  qty: Number(r.qty),
  // Supabase hands a time back in its own format; keep one format so a round trip isn't a change.
  ...(r.at ? { at: new Date(r.at).toISOString() } : {}),
})

export const toEntryRow = (e: ListEntry, position: number): ListEntryRow => ({
  position,
  kind: e.source.kind,
  recipe: e.source.kind === "recipe" ? e.source.recipe : null,
  qty: e.qty,
  at: e.at ? new Date(e.at).toISOString() : null,
})

export type Row = {
  id: string
  name: string
  category_id: string | null
  tag_ids?: string[] | null
  type: "counted" | "bulk"
  target: number | null
  in_stock: number | null
  unit: string | null
  notes: string | null
  location: SharedItem["location"] | null
  other_names: string[]
  open: number | null
  pack_size_amount: number | null
  pack_size_measure: "g" | "ml" | null
  price: number | null
  price_is_estimate?: boolean
  brand: string | null
  use_by: (string | null)[]
  no_expiry?: boolean
  open_counts?: boolean
  open_low?: boolean
  use_within_weeks?: number | null
  store_ids?: string[]
  aisles?: Record<string, number | string> | null
  bought_at?: string | null
  one_off: boolean
  ordered?: boolean
  needs_review?: boolean
  uses: number
  list_entries: ListEntryRow[] | null
  opened_at: (string | null)[]
  edited_at: string
  created_at?: string
}

/** Notion's unit is free text ("bag", "350 g", "kg"); the app wants [one, many]. A guess, for display. */
export function unitPair(u: string | null): [string, string] | undefined {
  if (!u) return undefined
  if (/\d|^(kg|g|ml|litres?|pound)$/i.test(u) || u.includes(" ")) return [u, u]
  // "boxes" → "box" (once read as "boxe"), "bags" → "bag", "glass" stays "glass".
  const one = /(ch|sh|x|ss)es$/i.test(u) ? u.slice(0, -2) : /[^s]s$/i.test(u) ? u.slice(0, -1) : u
  if (/(ch|sh|x|ss)$/i.test(one)) return [one, `${one}es`]
  // "loaf" → "loaves".
  if (/[^f]f$/i.test(one)) return [one, `${one.slice(0, -1)}ves`]
  return [one, `${one}s`]
}

/**
 * An item's tags from its row. category_id is kept as the first tag; an app that only knows one tag (the Claude
 * connection until Batch 4c, older phone builds) may change it without touching tag_ids, so a category_id that
 * isn't among the tags replaces the first one.
 */
function tagIdsOf(r: Pick<Row, "category_id" | "tag_ids">): string[] {
  const tags = r.tag_ids ?? []
  if (!r.category_id || tags.includes(r.category_id)) return tags.length || !r.category_id ? tags : [r.category_id]
  return [r.category_id, ...tags.slice(1)]
}

export function toItem(r: Row): SharedItem {
  return {
    id: r.id,
    name: r.name,
    type: r.type,
    target: r.target ?? 0,
    inStock: r.in_stock ?? 0,
    unit: unitPair(r.unit),
    notes: r.notes ?? undefined,
    categoryId: r.category_id ?? "",
    tagIds: tagIdsOf(r),
    where: r.store_ids ?? [],
    aisleAt: r.aisles && Object.keys(r.aisles).length ? r.aisles : undefined,
    boughtAt: r.bought_at ?? undefined,
    location: r.location ?? undefined,
    otherNames: r.other_names.length ? r.other_names : undefined,
    open: r.open ?? undefined,
    packSize: r.pack_size_amount && r.pack_size_measure ? { amount: r.pack_size_amount, measure: r.pack_size_measure } : undefined,
    price: r.price ?? undefined,
    priceEstimate: (r.price !== null && r.price_is_estimate) || undefined,
    brand: r.brand ?? undefined,
    useBy: r.use_by.length ? r.use_by : undefined,
    noExpiry: r.no_expiry || undefined,
    openCounts: r.open_counts || undefined,
    openLow: r.open_low || undefined,
    useWithinWeeks: r.use_within_weeks ?? undefined,
    oneOff: r.one_off || undefined,
    ordered: r.ordered || undefined,
    review: r.needs_review || undefined,
    uses: r.uses || undefined,
    entries: r.list_entries?.length ? [...r.list_entries].sort((a, b) => a.position - b.position).map(toEntry) : undefined,
    openedAt: r.opened_at?.length ? r.opened_at : undefined,
    editedAt: r.edited_at,
    addedAt: r.created_at,
  }
}

export type RecipeRow = {
  id: string
  name: string
  intro: string | null
  serves: number | null
  minutes: number | null
  prep: number | null
  cook: number | null
  source: string | null
  notes: string | null
  /** The steps, with a "# Sauce" line before the first step under each subheading (./subheadings.ts). */
  method: string[]
  tags: string[]
  meal: SharedRecipe["meal"] | null
  want_to_cook: boolean
  soon: string | null
  last_cooked: string | null
  added_by: "claude" | "you" | "collca"
  added_at: string
  edited_at?: string
  recipe_ingredients: { position: number; text: string; group_name?: string | null; item_id: string | null; need: number; buy: number; partial: boolean; optional?: boolean; uses: number | null }[]
}

/**
 * Unknown serves falls back to 2 (the app's default), unknown time to 0 ("No time"). Linked
 * ingredients from Notion are stored as partial (any stock will do; migration
 * 20261114180000_recipe_writes), so `partial` is read as it is.
 */
export function toRecipe(r: RecipeRow): SharedRecipe {
  return {
    id: r.id,
    name: r.name,
    minutes: r.minutes ?? 0,
    serves: r.serves ?? 2,
    wantToCook: r.want_to_cook,
    soon: r.soon ?? undefined,
    ingredients: [...r.recipe_ingredients]
      .sort((a, b) => a.position - b.position)
      .map((i) => ({ text: i.text, itemId: i.item_id ?? "", need: i.need, buy: i.buy, partial: i.partial || undefined, optional: i.optional || undefined, uses: i.uses ?? undefined, group: groupName(i.group_name) })),
    ...readMethod(r.method),
    prep: r.prep ?? undefined,
    cook: r.cook ?? undefined,
    tags: r.tags,
    meal: r.meal ?? undefined,
    source: r.source ?? undefined,
    notes: [r.intro, r.notes].filter(Boolean).join("\n\n") || undefined,
    lastCooked: r.last_cooked,
    addedBy: r.added_by,
    addedAt: r.added_at,
    editedAt: r.edited_at,
  }
}

/** The database keeps one free-text unit ("bag"); the app guesses the plural back (see unitPair). */
/**
 * Dates line up with units by their place, so an undated one before a dated one is kept as null (1 Jan 2027; it was
 * dropped, which moved the next unit's date onto an undated open one). Undated ones at the end are left off.
 */
const datesInPlace = (dates: (string | null)[] = []) => dates.slice(0, dates.findLastIndex((d) => !!d) + 1)

const unitText = (u: SharedItem["unit"]) => u?.[0] ?? null

/** An item's tags, as Supabase can store them (tags it has). */
const tagsKnown = (i: SharedItem, known: Set<string>) => (i.tagIds ?? (i.categoryId ? [i.categoryId] : [])).filter((t) => known.has(t))

/** An item as an `items` row. A tag Supabase doesn't have is left out. List entries are their own table. */
export function toRow(i: SharedItem, knownCategories: Set<string>) {
  return {
    id: i.id,
    name: i.name,
    category_id: tagsKnown(i, knownCategories)[0] ?? null,
    tag_ids: tagsKnown(i, knownCategories),
    type: i.type,
    target: i.target,
    in_stock: i.inStock,
    unit: unitText(i.unit),
    notes: i.notes ?? null,
    location: i.location ?? null,
    other_names: i.otherNames ?? [],
    open: i.open ?? null,
    pack_size_amount: i.packSize?.amount ?? null,
    pack_size_measure: i.packSize?.measure ?? null,
    price: i.price ?? null,
    price_is_estimate: i.price !== undefined && !!i.priceEstimate,
    brand: i.brand ?? null,
    use_by: i.noExpiry ? [] : datesInPlace(i.useBy),
    no_expiry: !!i.noExpiry,
    open_counts: !!i.openCounts,
    open_low: !!i.openLow,
    use_within_weeks: i.useWithinWeeks ?? null,
    store_ids: i.where ?? [],
    aisles: i.aisleAt ?? {},
    bought_at: i.boughtAt ?? null,
    opened_at: datesInPlace(i.openedAt),
    one_off: !!i.oneOff,
    ordered: !!i.ordered,
    needs_review: !!i.review,
    uses: i.uses ?? 0,
    edited_at: i.editedAt ?? new Date().toISOString(),
  }
}

/**
 * The app keeps one Notes field; Supabase keeps Notion's opening paragraph (intro) apart. If the
 * notes still start with the intro, it stays the intro; otherwise it's all notes.
 */
function splitNotes(notes: string | undefined, before: RecipeRow | undefined) {
  const intro = before?.intro
  if (!notes) return { intro: null, notes: null }
  if (intro && notes.startsWith(intro)) return { intro, notes: notes.slice(intro.length).replace(/^\s+/, "") || null }
  return { intro: null, notes }
}

/**
 * Each line's subheading. A line that doesn't say (saved before the apps knew about subheadings) keeps the one it
 * had, found by its wording, or takes the one of the line above it.
 */
function groupsFor(r: SharedRecipe, before: RecipeRow | undefined): (string | null)[] {
  const old = [...(before?.recipe_ingredients ?? [])].sort((a, b) => a.position - b.position)
  const used = new Set<number>()
  let last: string | null = null
  return r.ingredients.map((g) => {
    if (g.group !== undefined) return (last = groupName(g.group))
    const k = old.findIndex((o, n) => !used.has(n) && o.text === g.text)
    if (k >= 0) {
      used.add(k)
      last = old[k].group_name ?? null
    }
    return last
  })
}

/**
 * Recipes as `recipes` rows and their ingredients as `recipe_ingredients` rows. Columns the app
 * doesn't have (emoji, source link, Notion id) aren't in the rows, so an upsert leaves them as they
 * are. A link to an item not in `items` is dropped.
 */
export function recipeRows(recipes: SharedRecipe[], before: Record<string, RecipeRow>, items: Set<string>) {
  const rows = recipes.map((r) => ({
    id: r.id,
    name: r.name,
    ...splitNotes(r.notes, before[r.id]),
    serves: r.serves,
    minutes: r.minutes || null,
    prep: r.prep ?? null,
    cook: r.cook ?? null,
    source: r.source ?? null,
    method: methodLines(r),
    tags: r.tags ?? [],
    meal: r.meal ?? null,
    want_to_cook: r.wantToCook,
    soon: r.soon ?? null,
    last_cooked: r.lastCooked ?? null,
    added_by: r.addedBy ?? "you",
    added_at: r.addedAt ?? new Date().toISOString(),
    edited_at: r.editedAt ?? r.addedAt ?? new Date().toISOString(),
  }))
  const lines = recipes.flatMap((r) => {
    const groups = groupsFor(r, before[r.id])
    return r.ingredients.map((g, position) => ({
      recipe_id: r.id,
      position,
      text: g.text,
      group_name: groups[position],
      item_id: g.itemId && items.has(g.itemId) ? g.itemId : null,
      need: g.need,
      buy: g.buy,
      partial: !!g.partial,
      optional: !!g.optional,
      uses: g.uses ?? null,
    }))
  })
  return { rows, lines }
}

/** A store row's "no aisle numbers" setting, as the apps keep it: left out when off, ticks kept either way. */
export const storeExtras = (r: { no_aisle_numbers?: boolean | null; sells?: string[] | null; places?: string[] | null; aisle_count?: number | null; aisle_labels?: Record<string, string> | null }) => ({
  ...(r.no_aisle_numbers ? { noAisleNumbers: true, sells: r.sells ?? [] } : r.sells?.length ? { sells: r.sells } : {}),
  ...(r.places?.length ? { places: r.places } : {}),
  ...(r.aisle_count ? { aisleCount: r.aisle_count } : {}),
  ...(r.aisle_labels && Object.keys(r.aisle_labels).length ? { aisleLabels: r.aisle_labels } : {}),
})
