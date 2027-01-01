// Opening one unit of a Counted item (1 Jan 2027, Isaac).
import { describe, expect, it } from "vitest"
import { factsOf, fullOf, haveText, needOf, normalise, openUnit, soonest, unitsOf, withStock, type Item } from "../../pantry-app/src/model"
import { toItem, toRow } from "../../shared/src/rows"

const milk = (over: Partial<Item> = {}): Item =>
  normalise({ id: "milk", name: "Milk", type: "counted", target: 4, inStock: 4, unit: ["litre", "litres"], categoryId: "", where: [], ...over } as Item)
const roundTrip = (i: Item) => normalise(toItem({ ...toRow(i, new Set()), list_entries: [], created_at: "" } as unknown as Parameters<typeof toItem>[0]) as Item)

describe("an open unit of a counted item", () => {
  it("is one of the units, and still counts towards the minimum", () => {
    const { item } = openUnit(milk())
    expect(unitsOf(item).map((u) => u.open)).toEqual([true, false, false, false])
    expect(unitsOf(item)[0].openedAt).toBeTruthy()
    expect(haveText(item)).toBe("4 litres · 1 open")
    expect([fullOf(item), needOf(item)]).toEqual([4, 0])
    expect(factsOf({ milk: milk() }, { milk: item }, { as: "stock" }) ?? []).toEqual([])
  })
  it("is used first", () => {
    const next = withStock(openUnit(milk()).item, 3)
    expect([next.inStock, next.open]).toEqual([3, undefined])
  })
  it("keeps every date with its unit through Supabase, an undated open one included", () => {
    const item = openUnit(milk({ useBy: ["2027-01-20", "2027-01-22", null, null] }), 2).item
    expect(item.useBy).toEqual([null, "2027-01-20", "2027-01-22", null])
    expect(unitsOf(roundTrip(item))).toEqual(unitsOf(item))
    expect(soonest(item)).toBe("2027-01-20")
  })
  it("doesn't use a leftover use-within period from when the item was Bulk", () => {
    expect(openUnit(milk({ useWithinWeeks: 1, useBy: ["2028-01-01"] })).movedTo).toBeNull()
  })
  it("leaves no trace on a counted item with nothing open", () => {
    expect(milk().open).toBeUndefined()
    expect(milk().openedAt).toBeUndefined()
  })
})
