// Spending on the phone (Isaac, 1 Jan 2027): the chart on Home and the purchases by day behind it. The sums are the
// web's own (prototypes/pantry-app/src/insights-model.ts), so both apps show the same figures. This adds what only the
// phone needs. Pure, so it's tested (test/spending.test.ts).
import { factsIn, insights, spending, type FactRow, type SpendTrip } from "../../../prototypes/pantry-app/src/insights-model"
import { money, shortDate } from "../../../prototypes/pantry-app/src/model"
import type { PhoneState } from "../data/state"

/**
 * History's facts as last read from Supabase, with what this phone hasn't sent yet on top, so a tick counts straight
 * away and with no signal. An entry whose taps net out has no facts left, so it stops counting.
 */
export function withLocal(rows: FactRow[], s: Pick<PhoneState, "outbox" | "factFixes">): FactRow[] {
  if (!s.outbox.length && !s.factFixes?.length) return rows
  const byId = new Map(rows.map((r) => [r.id, r]))
  for (const h of s.outbox) {
    if (h.facts?.length || byId.has(h.id)) byId.set(h.id, { id: h.id, at: h.at, who: h.who, undone: h.undone, facts: h.facts ?? null })
  }
  for (const f of s.factFixes ?? []) {
    const row = byId.get(f.id)
    if (row) byId.set(f.id, { ...row, facts: f.facts })
  }
  return [...byId.values()]
}

/** £186 for whole pounds from £100, £4.20 under, as the web's Insights. */
export const pounds = (pence: number) => (Math.abs(pence) >= 10000 ? `£${Math.round(pence / 100)}` : money(pence))
/** To the penny, with a proper minus for a tick taken back. */
export const exact = (pence: number) => (pence < 0 ? `−${money(-pence)}` : money(pence))

/** The chart's weeks, oldest first, and the line under the figure for the one picked. */
export function weeklySpend(rows: FactRow[], items: PhoneState["items"], now = new Date()) {
  const i = insights(rows, items, "week", now)
  const last = i.weeks.length - 1
  return {
    /** False until something has been bought, with or without a price. */
    any: factsIn(rows).some((f) => f.kind === "bought" && f.qty > 0),
    weeks: i.weeks,
    average: i.weekAverage,
    unpriced: i.spent.unpriced,
    name: (n: number) => (n === last ? "This week" : n === last - 1 ? "Last week" : `Week of ${shortDate(i.weeks[n].start)}`),
    /** "£8.20 less than the week before". Nothing for the first bar, or when the week before had no spend. */
    versus: (n: number) => {
      const before = i.weeks[n - 1]?.pence
      if (!before) return ""
      const diff = i.weeks[n].pence - before
      const than = n === last ? "last week" : "the week before"
      return diff === 0 ? `The same as ${than}` : `${pounds(Math.abs(diff))} ${diff < 0 ? "less" : "more"} than ${than}`
    },
  }
}

/** The newest trip, for the row under the chart. Null when nothing has been bought. */
export function latestTrip(rows: FactRow[], items: PhoneState["items"]): SpendTrip | null {
  const at = factsIn(rows).reduce((a, f) => (f.kind === "bought" && f.qty > 0 ? Math.max(a, Date.parse(f.at)) : a), 0)
  return at ? (spending(rows, items, new Date(at)).days[0]?.trips[0] ?? null) : null
}

/** "Today", "Yesterday", "Monday 28 December". */
export function dayName(at: string, now = new Date()) {
  const d = new Date(at)
  const same = (back: number) => d.toDateString() === new Date(now.getFullYear(), now.getMonth(), now.getDate() - back).toDateString()
  return same(0) ? "Today" : same(1) ? "Yesterday" : d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", "")
}

export const storeName = (stores: PhoneState["stores"], id: string | null) =>
  id === null ? "Store not known" : (stores.find((s) => s.id === id)?.name ?? "A removed store")
