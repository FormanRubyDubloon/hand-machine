import { describe, expect, it } from "vitest"
import { factsOf, needOf } from "../../prototypes/pantry-app/src/model"
import { demoState } from "../src/data/demo"
import type { PhoneState } from "../src/data/state"
import { addOneOffToPantry, clearShop, tickAll, tickOne, untick, putInstead } from "../src/logic/actions"
import { refreshShop, rowsOf } from "../src/logic/list"

// Birthday candles are the demo's one-off, here with 2 to buy.
const start = (): PhoneState => {
  const s = demoState()
  const items = { ...s.items, candles: { ...s.items.candles, entries: [{ source: { kind: "hand" as const }, qty: 2 }] } }
  return { ...s, items, shop: refreshShop(null, items) }
}
const row = (s: PhoneState, id: string) => rowsOf(s).find((r) => r.id === id)
const given = { name: "Candles", location: "cupboard" as const, target: 0 }

describe("adding a one-off to the pantry", () => {
  it("keeps its row and amount, and doesn't tick it off", () => {
    const s = addOneOffToPantry(start(), "candles", given)
    expect(s.items.candles).toMatchObject({ name: "Candles", location: "cupboard", inStock: 0, oneOff: undefined })
    expect(row(s, "candles")).toMatchObject({ need: 2, got: 0, done: false })
  })
  it("keeps ticks, and Undo still works", () => {
    const s = addOneOffToPantry(tickOne(start(), "candles"), "candles", given)
    expect(row(s, "candles")).toMatchObject({ need: 2, got: 1 })
    expect(s.items.candles.inStock).toBe(1)
    const back = untick(s, "candles")
    expect(back.items.candles.inStock).toBe(0)
    expect(needOf(back.items.candles)).toBe(2)
  })
  it("stays in the pantry when a new list starts, where a one-off would go", () => {
    expect(clearShop(tickAll(start(), "candles")).items.candles).toBeUndefined()
    expect(clearShop(addOneOffToPantry(tickAll(start(), "candles"), "candles", given)).items.candles.inStock).toBe(2)
  })
  it("a minimum above what's to buy raises the amount", () => {
    expect(row(addOneOffToPantry(start(), "candles", { ...given, target: 5 }), "candles")!.need).toBe(5)
  })
})

describe("using a pantry item in its place", () => {
  it("moves the amount over and drops the one-off", () => {
    const s = putInstead(start(), "candles", "spinach")
    expect(s.items.candles).toBeUndefined()
    expect(row(s, "candles")).toBeUndefined()
    expect(row(s, "spinach")).toMatchObject({ need: 2, got: 0 })
  })
  it("moves ticks over as bought", () => {
    const before = tickAll(start(), "candles")
    const s = putInstead(before, "candles", "spinach")
    expect(row(s, "spinach")).toMatchObject({ need: 2, got: 2, done: true })
    expect(s.items.spinach.inStock).toBe(before.items.spinach.inStock + 2)
    const facts = factsOf({ spinach: before.items.spinach, candles: before.items.candles }, s.items, { as: "shop" })
    expect(facts).toMatchObject([{ kind: "bought", itemId: "spinach", qty: 2 }])
  })
})
