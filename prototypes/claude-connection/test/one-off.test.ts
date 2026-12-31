// A one-off on the shopping list made into a pantry item, or swapped for one (prototypes/pantry-app/src/one-off.ts).
import { describe, expect, it } from "vitest"
import { needOf, normalise, type Item } from "../../pantry-app/src/model"
import { keepOneOff, swapOneOff } from "../../pantry-app/src/one-off"
import { toItem, toRow, type Row } from "../../shared/src/rows"

const item = (i: Partial<Item> & { id: string }): Item => normalise({ name: i.id, type: "counted", target: 0, inStock: 0, categoryId: "", where: [], ...i })
const hand = (qty: number) => [{ source: { kind: "hand" as const }, qty }]
const candles = item({ id: "oneoff-1", name: "Candles", oneOff: true, entries: hand(3) })

describe("making a one-off a pantry item", () => {
  it("keeps its id and what's to buy, and doesn't add a second item", () => {
    const next = keepOneOff({ [candles.id]: candles }, { ...candles, name: "Birthday candles", location: "cupboard" })
    expect(Object.keys(next)).toEqual(["oneoff-1"])
    expect(next["oneoff-1"]).toMatchObject({ name: "Birthday candles", location: "cupboard", oneOff: undefined })
    expect(needOf(next["oneoff-1"])).toBe(3)
  })
  it("uses the amount on the list now, not when the form opened", () => {
    const now = { ...candles, entries: hand(5), ordered: true }
    const next = keepOneOff({ [candles.id]: now }, { ...candles, location: "cupboard" })
    expect(needOf(next["oneoff-1"])).toBe(5)
    expect(next["oneoff-1"].ordered).toBe(true)
  })
  it("leaves the amount to buy alone when you already have some", () => {
    const next = keepOneOff({ [candles.id]: candles }, { ...candles, inStock: 2 })
    expect(next["oneoff-1"].inStock).toBe(2)
    expect(needOf(next["oneoff-1"])).toBe(3)
  })
  it("is saved to Supabase as a pantry item", () => {
    const row = toRow(keepOneOff({ [candles.id]: candles }, { ...candles, location: "cupboard" })["oneoff-1"], new Set())
    expect(row).toMatchObject({ id: "oneoff-1", one_off: false, location: "cupboard" })
    expect(toItem({ ...row, list_entries: [] } as unknown as Row).oneOff).toBeUndefined()
  })
})

describe("using a pantry item in a one-off's place", () => {
  it("moves the amount over and removes the one-off", () => {
    const next = swapOneOff({ [candles.id]: { ...candles, ordered: true }, c: item({ id: "c", name: "Candle", inStock: 1 }) }, "oneoff-1", "c")
    expect(Object.keys(next)).toEqual(["c"])
    expect(needOf(next.c)).toBe(3)
    expect(next.c).toMatchObject({ inStock: 1, ordered: true })
  })
  it("keeps both amounts when the item is already on the list", () => {
    const next = swapOneOff({ [candles.id]: { ...candles, ordered: true }, c: item({ id: "c", entries: hand(1) }) }, "oneoff-1", "c")
    expect(needOf(next.c)).toBe(4)
    expect(next.c.ordered).toBeUndefined()
  })
})
