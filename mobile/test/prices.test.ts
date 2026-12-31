import { describe, expect, it } from "vitest"
import { factsOf, type Fact } from "../../prototypes/pantry-app/src/model"
import { insights } from "../../prototypes/pantry-app/src/insights-model"
import { demoState } from "../src/data/demo"
import type { HistoryEntry, PhoneState } from "../src/data/state"
import { clearShop, tickOne } from "../src/logic/actions"
import { refreshShop } from "../src/logic/list"
import { asksForPrice, rememberUnpriced, setPrices, toPence } from "../src/logic/prices"

const start = () => {
  const s = demoState()
  return { ...s, shop: refreshShop(null, s.items) }
}
/** A tick as the store records it (src/data/store.tsx). */
const tick = (s: PhoneState, id: string, entryId: string): PhoneState => {
  const after = tickOne(s, id)
  const entry: HistoryEntry = {
    id: entryId, at: new Date().toISOString(), who: "phone", title: `Got ${id}`, key: `shop:${id}`,
    facts: factsOf({ [id]: s.items[id] }, after.items, { as: "shop", storeId: "tesco", shopId: after.shop!.startedAt }),
  }
  return rememberUnpriced({ ...after, outbox: [...after.outbox, entry] }, entry)
}
const pence = (facts: Fact[] | undefined) => facts?.map((f) => (f.kind === "bought" ? f.pence : null))

describe("a typed price", () => {
  it("reads pounds and pence", () => {
    expect(["1.2", "£1.20", "1,20", "1.", ".85", "12", "1.15"].map(toPence)).toEqual([120, 120, 120, 100, 85, 1200, 115])
  })
  it("isn't a price when it's empty, nothing, or not a number", () => {
    expect(["", " ", "0", "0.00", ".", "abc", "1.234", "1.2.3", "-1"].map(toPence)).toEqual(Array(9).fill(undefined))
  })
})

describe("asking", () => {
  it("asks when there's no price, but not for an estimate, a one-off, or with the setting off", () => {
    const { eggs, candles } = demoState().items
    expect(asksForPrice({}, eggs)).toBe(true)
    expect(asksForPrice({}, { ...eggs, price: 30 })).toBe(false)
    expect(asksForPrice({}, { ...eggs, price: 30, priceEstimate: true })).toBe(false)
    expect(asksForPrice({}, candles)).toBe(false)
    expect(asksForPrice({ noPricePrompt: true }, eggs)).toBe(false)
  })
})

describe("a price given after the tick", () => {
  it("fills in a tick still waiting to sync, and saves it on the item", () => {
    const s = setPrices(tick(start(), "eggs", "h1"), { eggs: 30 })
    expect(s.items.eggs.price).toBe(30)
    expect(pence(s.outbox[0].facts)).toEqual([30])
    expect(s.factFixes).toEqual([])
  })

  it("queues the facts of ticks already sent, every one in this shop", () => {
    let s: PhoneState = { ...tick(start(), "eggs", "h1"), outbox: [] }
    s = tick(s, "eggs", "h2")
    s = setPrices(s, { eggs: 30 })
    expect(s.factFixes?.map((f) => [f.id, pence(f.facts)])).toEqual([["h1", [30]]])
    expect(pence(s.outbox[0].facts)).toEqual([30])
  })

  it("counts in Insights, which then has nothing without a price", () => {
    const at = new Date()
    const entry = (s: PhoneState) => s.outbox.map((h) => ({ id: h.id, at: h.at, who: "phone" as const, undone: false, facts: h.facts! }))
    const before = tick(start(), "eggs", "h1")
    const run = (s: PhoneState) => insights(entry(s), s.items, "week", at)
    expect(run(before).spent.pence).toBe(0)
    expect(run(setPrices(before, { eggs: 30 })).spent.pence).toBe(30)
  })

  it("fills in only what it's given, and Undo takes it off again", () => {
    let s = tick(tick(start(), "eggs", "h1"), "sardines", "h2")
    s = setPrices(s, { sardines: 95 })
    expect(s.outbox.map((h) => pence(h.facts))).toEqual([[undefined], [95]])
    s = setPrices(s, { sardines: undefined })
    expect(s.items.sardines.price).toBeUndefined()
    expect(s.outbox.map((h) => pence(h.facts))).toEqual([[undefined], [undefined]])
  })

  it("leaves an earlier shop's ticks alone", () => {
    const old = tick(start(), "eggs", "h1")
    const next = clearShop({ ...old, outbox: [] })
    const s = tick({ ...next, shop: { ...next.shop!, startedAt: "2027-01-08T10:00:00.000Z" } }, "sardines", "h2")
    expect(s.unpriced?.map((e) => e.id)).toEqual(["h2"])
    expect(setPrices(s, { eggs: 30 }).factFixes).toEqual([])
  })
})
