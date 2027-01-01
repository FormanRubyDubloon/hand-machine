// Open packs of a Bulk item beside grouped full ones (1 Jan 2027, Isaac). Counted items have no open units.
import { describe, expect, it } from "vitest"
import { haveText, normalise, openUnit, soonest, unitsOf, type Item } from "../../pantry-app/src/model"
import { itemLine } from "../src/text"
import { toItem, toRow } from "../../shared/src/rows"

const flour = (over: Partial<Item> = {}): Item =>
  ({ id: "flour", name: "Flour", type: "bulk", target: 2, inStock: 4, open: 0, unit: ["bag", "bags"], categoryId: "", where: [], ...over }) as Item
const roundTrip = (i: Item) => normalise(toItem({ ...toRow(i, new Set()), list_entries: [], created_at: "" } as unknown as Parameters<typeof toItem>[0]) as Item)

describe("open packs", () => {
  it("keep every date with its pack through Supabase, an undated open one included", () => {
    const item = openUnit(normalise(flour({ useBy: ["2027-01-20", "2027-01-22", null, null] })), 2).item
    expect(item.useBy).toEqual([null, "2027-01-20", "2027-01-22", null])
    expect(unitsOf(roundTrip(item))).toEqual(unitsOf(item))
  })
  it("don't hide an earlier date on a full pack", () => {
    expect(soonest(openUnit(normalise(flour({ useBy: ["2027-01-20", "2027-01-22"], inStock: 2 })), 1).item)).toBe("2027-01-20")
  })
})

describe("a counted item saved with an open unit, possible for a few minutes on 1 Jan 2027", () => {
  it("shows all its units as whole ones", () => {
    const milk = flour({ type: "counted", open: 1, openedAt: ["2027-01-01"] })
    expect(unitsOf(milk).some((u) => u.open)).toBe(false)
    expect(haveText(milk)).toBe("4 bags")
    expect(itemLine(milk, [])).not.toContain("open")
    expect([normalise(milk).open, normalise(milk).openedAt, normalise(milk).inStock]).toEqual([undefined, undefined, 4])
    expect(openUnit(milk).item).toBe(milk)
  })
})
