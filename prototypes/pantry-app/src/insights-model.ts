// Insights (27 Nov 2026, claude/insights-plan.md): the sums behind Home's Insights view, from the facts on History
// entries. Pure (no React, no browser), so it's tested in Node (claude-connection/test/insights.test.ts).
import { tagsOf, unitWord, type Corrected, type Fact, type HistoryEntry, type Item, type Items, type Who } from "./model"

/** A History entry, as far as Insights needs it. */
export type FactRow = { id: string; at: string; who?: Who; undone?: boolean; facts?: Fact[] | null }

export type Period = "week" | "month" | "year"

const DAY = 86_400_000

/** Midnight at the start of this week (Monday), month or year. */
export function periodStart(p: Period, now = new Date()): Date {
  if (p === "year") return new Date(now.getFullYear(), 0, 1)
  if (p === "month") return new Date(now.getFullYear(), now.getMonth(), 1)
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d
}

/** The period before: last week, last month, last year. */
export function previousStart(p: Period, now = new Date()): Date {
  const s = periodStart(p, now)
  if (p === "year") return new Date(s.getFullYear() - 1, 0, 1)
  if (p === "month") return new Date(s.getFullYear(), s.getMonth() - 1, 1)
  return new Date(s.getTime() - 7 * DAY)
}

type Dated<F> = F & { at: string }
/** `entries`: the History entries it comes from. A null store was set to not known by hand. */
type Bought = Dated<Omit<Extract<Fact, { kind: "bought" }>, "storeId"> & { storeId?: string | null; unit?: Corrected["unit"]; entries: string[] }>
type Threw = Dated<Extract<Fact, { kind: "threw" }>>

export type Insights = {
  /** When the first fact is: before then there's nothing to show. */
  since: string | null
  spent: { pence: number; before: number; estimated: boolean; unpriced: number }
  shops: { count: number; average: number; mostAt: string | null }
  cooked: { meals: number; recipes: number; first: number }
  thrown: { pence: number; qty: number; share: number; list: { itemId: string; qty: number; pence?: number; at: string }[] }
  /** Spend for each of the last eight weeks, oldest first; the last is this week. */
  weeks: { start: string; pence: number }[]
  /** Of the finished weeks only. */
  weekAverage: number
  /** Spend by an item's first tag, biggest first; null is no tag (or a deleted item). */
  byTag: { tagId: string | null; pence: number }[]
  usedMost: { itemId: string; qty: number }[]
  pace: { itemId: string; text: string }[]
}

type Other = Dated<Exclude<Fact, { kind: "bought" | "corrected" }>>

/**
 * All the facts from entries that aren't undone, each with its entry's time. A corrected purchase comes back as what
 * was bought, at its own date, in place of the ones it stands in for. The newest correction of a purchase wins, and one
 * whose tick-offs have all been undone goes with them.
 */
export function factsIn(rows: FactRow[]): (Bought | Other)[] {
  const key = (entry: string, itemId: string) => `${entry} ${itemId}`
  // Whether each entry's purchase still stands, for corrections to check.
  const live = new Map<string, boolean>()
  const corrections: { row: FactRow; fact: Corrected }[] = []
  for (const row of rows) for (const fact of row.facts ?? []) {
    if (fact.kind === "bought") live.set(key(row.id, fact.itemId), !row.undone)
    if (fact.kind === "corrected" && !row.undone) corrections.push({ row, fact })
  }
  const replaced = new Set<string>()
  const out: (Bought | Other)[] = []
  for (const { row, fact } of corrections.sort((a, b) => Date.parse(b.row.at) - Date.parse(a.row.at))) {
    const { kind: _kind, of, on, ...rest } = fact
    const keys = of.map((id) => key(id, fact.itemId))
    const stale = replaced.has(key(row.id, fact.itemId)) || keys.some((k) => replaced.has(k))
    for (const k of keys) replaced.add(k)
    const known = keys.filter((k) => live.has(k))
    if (stale || (known.length > 0 && !known.some((k) => live.get(k)))) continue
    // Removed by hand, or a pack that was never there: nothing was bought.
    if (!rest.qty && !rest.pence) continue
    out.push({ ...rest, kind: "bought", at: on, entries: [row.id, ...of] })
  }
  for (const row of rows) for (const fact of (!row.undone && row.facts) || []) {
    if (fact.kind === "corrected") continue
    if (fact.kind !== "bought") out.push({ ...fact, at: row.at })
    else if (!replaced.has(key(row.id, fact.itemId))) out.push({ ...fact, at: row.at, entries: [row.id] })
  }
  return out
}

/** Items the facts name that aren't in the pantry any more. */
export function goneItems(rows: FactRow[], items: Items): string[] {
  const ids = rows.flatMap((r) => (r.facts ?? []).flatMap((f) => (f.kind === "cooked" ? [] : [f.itemId])))
  return [...new Set(ids)].filter((id) => !items[id])
}

/**
 * What deleted items were last called (Isaac, 1 Jan 2027), from the copies History keeps for Undo, so it works for
 * ones deleted before this was built too. `entries` are newest first. One with no copy is left out.
 */
export function lastNames(ids: string[], entries: Pick<HistoryEntry, "undo">[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const id of ids) {
    const name = entries.find((h) => h.undo?.items?.[id]?.name)?.undo?.items?.[id]?.name
    if (name) out[id] = name
  }
  return out
}

/** For a deleted item History has no copy of. */
export const NO_NAME = "A removed item"

const between = (at: string, from: Date, to?: Date) => {
  const t = Date.parse(at)
  return t >= from.getTime() && (!to || t < to.getTime())
}
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

/**
 * "About 1 a day", "5 a week", "1 litre every 2 days", "A bag every 5 weeks". `perDay` is units a day. Bulk items
 * and items with a unit say it ("1 litre", "A bag").
 */
export function paceText(item: Item, perDay: number): string {
  const one = unitWord(item, 1)
  const a = one ? `${/^[aeiou]/i.test(one) ? "An" : "A"} ${one}` : "One"
  if (perDay >= 0.85) return `About ${Math.round(perDay)} a day`
  if (perDay * 7 >= 1.5) return `${Math.round(perDay * 7)} a week`
  const days = 1 / perDay
  if (days < 1.5) return `About 1 a day`
  if (days <= 13) return `${a} every ${Math.round(days)} days`
  return `${a} every ${Math.round(days / 7)} weeks`
}

/** At least this many uses before an item's pace is shown. */
export const PACE_MIN_USES = 3

/**
 * The average of a chart's finished weeks or months (Isaac, 1 Jan 2027). Bars are oldest first, and the last is the
 * present one, left out as it would pull the average down until it ends. Ones before the first fact are left out too,
 * so a new account isn't averaged with empty weeks. 0 until one has finished, which hides the line.
 */
export function finishedAverage(bars: { start: string; pence: number }[], since: string | null) {
  const counted = bars.slice(0, -1).filter((_, n) => since && Date.parse(bars[n + 1].start) > Date.parse(since))
  return counted.length ? Math.round(sum(counted.map((b) => b.pence)) / counted.length) : 0
}

export function insights(rows: FactRow[], items: Items, period: Period, now = new Date()): Insights {
  const all = factsIn(rows)
  const from = periodStart(period, now)
  const before = previousStart(period, now)
  const inPeriod = all.filter((f) => between(f.at, from))
  const bought = inPeriod.filter((f): f is Bought => f.kind === "bought")
  const threw = inPeriod.filter((f): f is Threw => f.kind === "threw")
  const spend = (fs: Bought[]) => sum(fs.map((f) => f.pence ?? 0))

  // Shops: the phone's tick-offs grouped by shop; the store is where most of its ticks were.
  const shops = new Map<string, { pence: number; stores: Map<string, number> }>()
  for (const f of bought) {
    if (!f.shopId) continue
    const s = shops.get(f.shopId) ?? { pence: 0, stores: new Map() }
    s.pence += f.pence ?? 0
    if (f.storeId) s.stores.set(f.storeId, (s.stores.get(f.storeId) ?? 0) + 1)
    shops.set(f.shopId, s)
  }
  const storeShops = new Map<string, number>()
  for (const s of shops.values()) {
    const top = [...s.stores].sort((a, b) => b[1] - a[1])[0]?.[0]
    if (top) storeShops.set(top, (storeShops.get(top) ?? 0) + 1)
  }

  // Cooked: meals, different recipes, and recipes cooked for the first time (as far as the facts go back).
  const cooked = all.filter((f): f is Dated<Extract<Fact, { kind: "cooked" }>> => f.kind === "cooked")
  const firstCooked = new Map<string, string>()
  for (const f of cooked) if (!firstCooked.has(f.recipeId) || f.at < firstCooked.get(f.recipeId)!) firstCooked.set(f.recipeId, f.at)
  const cookedNow = cooked.filter((f) => between(f.at, from))
  const recipesNow = new Set(cookedNow.map((f) => f.recipeId))

  // The last eight weeks, this one last.
  const thisWeek = periodStart("week", now)
  const weeks = Array.from({ length: 8 }, (_, n) => {
    // By date, not by hours: weeks across a clock change would start at 23:00 the day before.
    const monday = (weeksOn: number) => new Date(thisWeek.getFullYear(), thisWeek.getMonth(), thisWeek.getDate() - (7 - weeksOn) * 7)
    const [start, end] = [monday(n), monday(n + 1)]
    return { start: start.toISOString(), pence: spend(all.filter((f): f is Bought => f.kind === "bought" && between(f.at, start, end))) }
  })
  const firstAt = all.length ? all.reduce((a, f) => (f.at < a ? f.at : a), all[0].at) : null
  const weekAverage = finishedAverage(weeks, firstAt)

  const byTag = new Map<string | null, number>()
  for (const f of bought) {
    const tag = items[f.itemId] ? (tagsOf(items[f.itemId])[0] ?? null) : null
    byTag.set(tag, (byTag.get(tag) ?? 0) + (f.pence ?? 0))
  }

  const used = new Map<string, number>()
  for (const f of inPeriod) if (f.kind === "used") used.set(f.itemId, (used.get(f.itemId) ?? 0) + f.qty)

  // Pace: over the last 90 days, from the first use to now, for items used at least PACE_MIN_USES times.
  const recent = all.filter((f): f is Dated<Extract<Fact, { kind: "used" }>> => f.kind === "used" && between(f.at, new Date(now.getTime() - 90 * DAY)))
  const uses = new Map<string, { n: number; qty: number; first: string }>()
  for (const f of recent) {
    const u = uses.get(f.itemId) ?? { n: 0, qty: 0, first: f.at }
    uses.set(f.itemId, { n: u.n + 1, qty: u.qty + f.qty, first: f.at < u.first ? f.at : u.first })
  }
  const pace = [...uses]
    .filter(([id, u]) => items[id] && u.n >= PACE_MIN_USES)
    .sort((a, b) => b[1].n - a[1].n || items[a[0]].name.localeCompare(items[b[0]].name))
    .map(([id, u]) => ({ itemId: id, text: paceText(items[id], u.qty / Math.max(1, (now.getTime() - Date.parse(u.first)) / DAY)) }))

  // Things bought with no price, so not in the spend. By item, less any ticks taken back later.
  const unpriced = new Map<string, number>()
  for (const f of bought) if (f.pence === undefined) unpriced.set(f.itemId, (unpriced.get(f.itemId) ?? 0) + f.qty)

  const boughtPence = spend(bought)
  const thrownPence = sum(threw.map((f) => f.pence ?? 0))
  return {
    since: firstAt,
    spent: {
      pence: boughtPence,
      before: spend(all.filter((f): f is Bought => f.kind === "bought" && between(f.at, before, from))),
      estimated: bought.some((f) => f.estimate),
      unpriced: [...unpriced.values()].filter((qty) => qty > 0).length,
    },
    shops: { count: shops.size, average: shops.size ? Math.round(sum([...shops.values()].map((s) => s.pence)) / shops.size) : 0, mostAt: [...storeShops].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null },
    cooked: { meals: cookedNow.length, recipes: recipesNow.size, first: [...recipesNow].filter((id) => between(firstCooked.get(id)!, from)).length },
    thrown: {
      pence: thrownPence,
      qty: sum(threw.map((f) => f.qty)),
      share: boughtPence > 0 ? thrownPence / boughtPence : 0,
      list: threw.map((f) => ({ itemId: f.itemId, qty: f.qty, pence: f.pence, at: f.at })).sort((a, b) => b.at.localeCompare(a.at)),
    },
    weeks,
    weekAverage,
    byTag: [...byTag].map(([tagId, pence]) => ({ tagId, pence })).filter((t) => t.pence > 0).sort((a, b) => b.pence - a.pence),
    usedMost: [...used].map(([itemId, qty]) => ({ itemId, qty })).filter((u) => u.qty > 0).sort((a, b) => b.qty - a.qty).slice(0, 5),
    pace: pace.slice(0, 4),
  }
}

// ---------- History's Spending tab (31 Dec 2026) ----------

/** One thing bought on one trip. `qty` below 0 is a tick taken back when what it was for can't be found. */
export type SpendLine = {
  itemId: string
  /** When it was last bought on the trip. */
  at: string
  /** The History entries it comes from, and the phone's shop, for a correction. */
  entries: string[]
  shopId?: string
  /** What it was counted in, if put right by hand (null for the thing itself); otherwise it's the item's unit. */
  unit?: Corrected["unit"]
  qty: number
  pence: number
  /** The price of one, when every one cost the same. */
  each?: number
  estimate: boolean
  /** How many had no price, so aren't in `pence`. */
  unpriced: number
}
/** Things bought at one store within a few hours. `storeId` is null when the store isn't known. */
export type SpendTrip = { storeId: string | null; at: string; pence: number; estimated: number; unpriced: number; lines: SpendLine[] }
export type Spending = { pence: number; estimated: number; unpriced: number; days: { day: string; trips: SpendTrip[] }[] }

/** Something bought this long after the last thing from the same store starts a new trip. */
export const TRIP_GAP_MS = 3 * 3_600_000

/** Midnight on the 1st of the month of the first thing bought, or null when nothing has been. */
export function firstSpendMonth(rows: FactRow[]): Date | null {
  const first = factsIn(rows).filter((f) => f.kind === "bought").reduce<number | null>((a, f) => (a === null ? Date.parse(f.at) : Math.min(a, Date.parse(f.at))), null)
  return first === null ? null : periodStart("month", new Date(first))
}

/**
 * What was bought in a month, by day, newest first (Isaac, 31 Dec 2026). Under a day, things from the same store
 * within TRIP_GAP_MS of each other are one trip, with its lines in the order they were bought; a trip past midnight
 * stays on the day it began. The store is the one recorded at the time, or the item's only store. The total is the
 * same as Insights' spend for that month. A tick taken back comes off the line it was on.
 */
export function spending(rows: FactRow[], items: Items, month: Date): Spending {
  const from = new Date(month.getFullYear(), month.getMonth(), 1)
  const to = new Date(month.getFullYear(), month.getMonth() + 1, 1)
  const bought = factsIn(rows)
    .filter((f): f is Bought => f.kind === "bought" && between(f.at, from, to))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  type Line = SpendLine & { day: string; shops: Set<string>; rates: number[] }
  const trips: { storeId: string | null; at: string; last: number; lines: Line[] }[] = []
  for (const f of bought) {
    const where = items[f.itemId]?.where ?? []
    // Null is not known, set by hand, so the item's own store doesn't come into it.
    const storeId = f.storeId !== undefined ? f.storeId : (where.length === 1 ? where[0] : null)
    const time = Date.parse(f.at)
    const day = new Date(f.at).toDateString()
    // Taken back: off the newest line it could have come from, even if the store picked has changed since.
    let line = f.qty < 0
      ? trips.flatMap((t) => t.lines).filter((l) => l.itemId === f.itemId && l.qty > 0 && (l.day === day || (!!f.shopId && l.shops.has(f.shopId)))).at(-1)
      : undefined
    if (!line) {
      let trip = trips.filter((t) => t.storeId === storeId && time - t.last <= TRIP_GAP_MS).at(-1)
      if (!trip) trips.push((trip = { storeId, at: f.at, last: time, lines: [] }))
      trip.last = time
      line = trip.lines.find((l) => l.itemId === f.itemId && l.unit?.[0] === f.unit?.[0] && (l.unit === null) === (f.unit === null))
      if (!line) trip.lines.push((line = { itemId: f.itemId, at: f.at, entries: [], shopId: f.shopId, ...(f.unit !== undefined ? { unit: f.unit } : {}), day, qty: 0, pence: 0, estimate: false, unpriced: 0, shops: new Set(), rates: [] }))
    }
    line.qty += f.qty
    line.entries.push(...f.entries)
    if (f.qty > 0) line.at = f.at
    if (f.shopId) line.shops.add(f.shopId)
    if (f.pence === undefined) line.unpriced += f.qty
    else {
      line.pence += f.pence
      line.rates.push(f.pence / f.qty)
      if (f.estimate) line.estimate = true
    }
  }
  const days = new Map<string, SpendTrip[]>()
  let [pence, estimated, unpriced] = [0, 0, 0]
  for (const t of trips.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))) {
    // Bought and taken back leaves nothing to show. A price changed in between leaves pence, so that stays.
    const lines = t.lines.filter((l) => l.qty !== 0 || l.pence !== 0).map(({ day: _day, shops: _shops, rates, ...l }): SpendLine => {
      const same = !l.unpriced && rates.length > 0 && rates.every((r) => Math.abs(r - rates[0]) < 1)
      return { ...l, unpriced: Math.max(0, l.unpriced), ...(same ? { each: Math.round(rates[0]) } : {}) }
    })
    if (!lines.length) continue
    const trip = { storeId: t.storeId, at: t.at, pence: sum(lines.map((l) => l.pence)), estimated: lines.filter((l) => l.estimate).length, unpriced: lines.filter((l) => l.unpriced > 0).length, lines }
    pence += trip.pence
    estimated += trip.estimated
    unpriced += trip.unpriced
    const day = new Date(t.at).toDateString()
    days.set(day, [...(days.get(day) ?? []), trip])
  }
  return { pence, estimated, unpriced, days: [...days].map(([day, ts]) => ({ day, trips: ts })) }
}

/** What you can put right about a purchase. `day` is YYYY-MM-DD, local; `each` is the price of one, or none. `unit` is as in Corrected. */
export type PurchaseEdit = { storeId: string | null; day: string; qty: number; each?: number; unit?: Corrected["unit"] }

/**
 * For units that were never in the pantry (1 Jan 2027): a correction that takes `count` off the newest purchases of the
 * item still standing, or null when none was recorded. Stock isn't tied to purchases, so the newest is a best guess; a
 * pack opened on `openedAt` can't have been bought after that day. Nothing already written is changed. It's one fact
 * however many purchases it covers: the ones used up go, and it stands for what's left of the oldest it reached.
 */
export function unbought(rows: FactRow[], items: Items, itemId: string, { count = 1, openedAt }: { count?: number; openedAt?: string | null } = {}): { fact: Corrected; pence: number } | null {
  const months = new Set(factsIn(rows).filter((f) => f.kind === "bought" && f.itemId === itemId).map((f) => periodStart("month", new Date(f.at)).getTime()))
  const found = [...months]
    .flatMap((m) => spending(rows, items, new Date(m)).days)
    .flatMap((d) => d.trips.flatMap((t) => t.lines.map((line) => ({ line, storeId: t.storeId }))))
    .filter(({ line }) => line.itemId === itemId && line.qty > 0 && (!openedAt || dayOf(line.at) <= openedAt))
    .sort((a, b) => Date.parse(b.line.at) - Date.parse(a.line.at))
  const of = new Set<string>()
  let [toGo, pence] = [count, 0]
  let fact: Corrected | null = null
  for (const { line, storeId } of found) {
    if (toGo <= 0) break
    const n = Math.min(toGo, line.qty)
    // Ones with no price go first: they had nothing counted for them.
    const priced = line.qty - line.unpriced
    const off = priced > 0 ? Math.round((line.pence * Math.max(0, n - line.unpriced)) / priced) : 0
    const qty = line.qty - n
    const left = line.pence - off
    for (const id of line.entries) of.add(id)
    toGo -= n
    pence += off
    fact = {
      kind: "corrected", itemId, of: [...of], on: line.at, qty, storeId,
      // With none left there's nothing bought, so no total and no shop to count.
      ...(qty && left ? { pence: left, ...(line.estimate ? { estimate: true } : {}) } : {}),
      ...(qty && line.shopId ? { shopId: line.shopId } : {}),
      ...(line.unit !== undefined ? { unit: line.unit } : {}),
    }
  }
  return fact && { fact, pence }
}

/** Takes a purchase out of Spending and Insights (Isaac, 1 Jan 2027): a correction that says none were bought. */
export const removal = (line: SpendLine, storeId: string | null): Corrected => ({
  kind: "corrected", itemId: line.itemId, of: [...new Set(line.entries)], on: line.at, qty: 0, storeId,
})

const two = (n: number) => String(n).padStart(2, "0")
/** A time's local day, for a date field. */
export const dayOf = (at: string) => {
  const d = new Date(at)
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

/** A purchase as the form shows it. Ones bought at different prices show the average. */
export function editOf(line: SpendLine, storeId: string | null): PurchaseEdit {
  const priced = line.qty - line.unpriced
  return { storeId, day: dayOf(line.at), qty: line.qty, each: line.each ?? (line.pence && priced > 0 ? Math.round(line.pence / priced) : undefined), unit: line.unit }
}

/** The line's total for an edit: as it was when neither the price nor the number changed, so rounding can't move it. */
export function editTotal(line: SpendLine, edit: PurchaseEdit): number | undefined {
  const was = editOf(line, null)
  if (edit.each === was.each && edit.qty === was.qty && !line.unpriced) return line.pence
  return edit.each === undefined ? undefined : edit.each * edit.qty
}

/**
 * The correction for an edited purchase. It keeps its time of day on a new date, unless there's already a trip to that
 * store that day: then it joins it. A price set by hand isn't an estimate.
 */
export function correction(line: SpendLine, edit: PurchaseEdit, rows: FactRow[], items: Items, now = new Date()): Corrected {
  const was = editOf(line, null)
  let on = line.at
  if (edit.day !== was.day) {
    const [y, m, d] = edit.day.split("-").map(Number)
    const day = new Date(y, m - 1, d)
    const trip = spending(rows, items, day).days.find((x) => x.day === day.toDateString())?.trips.find((t) => t.storeId === edit.storeId)
    const t = new Date(line.at)
    const same = new Date(y, m - 1, d, t.getHours(), t.getMinutes(), t.getSeconds())
    on = trip?.at ?? new Date(Math.min(same.getTime(), now.getTime())).toISOString()
  }
  const pence = editTotal(line, edit)
  return {
    kind: "corrected", itemId: line.itemId, of: [...new Set(line.entries)], on, qty: edit.qty, storeId: edit.storeId,
    ...(pence !== undefined ? { pence } : {}),
    ...(pence !== undefined && line.estimate && edit.each === was.each ? { estimate: true } : {}),
    ...(line.shopId ? { shopId: line.shopId } : {}),
    ...(edit.unit !== undefined ? { unit: edit.unit } : {}),
  }
}
