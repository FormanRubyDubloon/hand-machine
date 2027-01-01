// Throw out on Home's Use it up (1 Jan 2027, Isaac): only what's past its date goes, and it counts as thrown out.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { factsOf, normalise, unitsOf, type Item } from "../../pantry-app/src/model"
import { pastCount, withoutPast } from "../../pantry-app/src/past-date"

const item = (over: Partial<Item> = {}): Item =>
  normalise({ id: "yoghurt", name: "Yoghurt", type: "counted", target: 0, inStock: 4, categoryId: "", where: [], price: 150, useBy: ["2026-12-30", "2026-12-31", "2027-01-01", null], ...over } as Item)

beforeEach(() => void vi.useFakeTimers({ now: new Date("2027-01-01T12:00:00") }))
afterEach(() => void vi.useRealTimers())

describe("throwing out what's past its date", () => {
  it("keeps units dated today and undated ones", () => {
    expect(pastCount(item())).toBe(2)
    expect(unitsOf(withoutPast(item())).map((u) => u.useBy)).toEqual(["2027-01-01", null])
  })
  it("counts as thrown out, not used", () => {
    const before = item()
    expect(factsOf({ yoghurt: before }, { yoghurt: withoutPast(before) }, { as: "threw" })).toMatchObject([{ kind: "threw", itemId: "yoghurt", qty: 2, pence: 300 }])
  })
  it("takes an open pack past its date and leaves the full ones", () => {
    const left = withoutPast(item({ type: "bulk", open: 1, openedAt: ["2026-12-01"], inStock: 2, useBy: ["2026-12-30", "2027-02-01"] }))
    expect([left.inStock, left.open ?? 0, left.useBy]).toEqual([1, 0, ["2027-02-01"]])
  })
  it("leaves an item with use-by dates turned off alone", () => {
    expect(pastCount(item({ noExpiry: true }))).toBe(0)
  })
})
