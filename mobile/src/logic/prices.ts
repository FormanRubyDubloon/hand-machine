// Asking for a missing price when something's ticked off (Isaac, 31 Dec 2026). Pure, so it's tested (test/prices.test.ts).
//
// The price is asked for just after the tick, and by then the tick has usually been recorded, and often synced, with no
// price. So the phone remembers which ticks in this shop had none (`unpriced`), and giving the price fills it in on
// them, so Insights counts it on the day and at the store it was bought. A tick still waiting to sync is changed where
// it is; one already sent has its facts sent again (`factFixes`).
import { normalise, type Fact, type Item } from "../../../prototypes/pantry-app/src/model"
import type { HistoryEntry, PhoneState } from "../data/state"

/** The facts of a History entry, by its id: what a change bought, and for how much. */
export type EntryFacts = { id: string; facts: Fact[] }

/** Typed text as pence: "1.2", "£1.20" or "1,20" are 120. Undefined for nothing, 0 or anything else. */
export function toPence(text: string): number | undefined {
  const m = text.replace(/[£\s]/g, "").replace(",", ".").match(/^(\d*)(?:\.(\d{0,2}))?$/)
  if (!m || (!m[1] && !m[2])) return undefined
  return Number(m[1] || 0) * 100 + Number((m[2] ?? "").padEnd(2, "0")) || undefined
}

/**
 * Whether ticking this item should ask for its price: it has none, not even an estimate, and the setting is on. A
 * one-off isn't asked about: it isn't kept in the pantry, and Insights doesn't count it.
 */
export const asksForPrice = (state: Pick<PhoneState, "noPricePrompt">, item: Item) => !item.price && !item.oneOff && !state.noPricePrompt

const unpricedBuy = (f: Fact) => f.kind === "bought" && f.pence === undefined

/** Remembers a tick-off that had something with no price in it. Ticks from an earlier shop are let go. */
export function rememberUnpriced(s: PhoneState, entry: HistoryEntry): PhoneState {
  const shopId = s.shop?.startedAt
  const kept = (s.unpriced ?? []).filter((e) => e.id !== entry.id && e.facts.some((f) => f.kind === "bought" && f.shopId === shopId))
  const add = entry.facts?.some((f) => unpricedBuy(f) && f.kind === "bought" && f.shopId === shopId) ? [{ id: entry.id, facts: entry.facts }] : []
  if (!add.length && kept.length === (s.unpriced ?? []).length) return s
  return { ...s, unpriced: [...kept, ...add] }
}

/**
 * Sets prices each, by item id (undefined takes one away again, for Undo), and fills them in on this shop's ticks.
 */
export function setPrices(s: PhoneState, prices: Record<string, number | undefined>): PhoneState {
  const items = { ...s.items }
  for (const [id, price] of Object.entries(prices)) {
    if (items[id]) items[id] = normalise({ ...items[id], price, priceEstimate: undefined, editedAt: new Date().toISOString() })
  }
  let { outbox, factFixes = [] } = s
  const unpriced = s.unpriced?.map((e) => {
    if (!e.facts.some((f) => f.kind === "bought" && f.itemId in prices)) return e
    const facts = e.facts.map((f): Fact => {
      if (f.kind !== "bought" || !(f.itemId in prices)) return f
      const { pence: _pence, estimate: _estimate, ...rest } = f
      const price = prices[f.itemId]
      return price ? { ...rest, pence: price * f.qty } : rest
    })
    if (outbox.some((h) => h.id === e.id)) outbox = outbox.map((h) => (h.id === e.id ? { ...h, facts } : h))
    else factFixes = [...factFixes.filter((x) => x.id !== e.id), { id: e.id, facts }]
    return { id: e.id, facts }
  })
  return { ...s, items, outbox, unpriced, factFixes }
}
