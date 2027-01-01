import { describe, expect, it } from "vitest"
import type { Item } from "../../prototypes/pantry-app/src/model"
import { parseSize, unitFrom } from "../../prototypes/pantry-app/src/stock-rules"
import { emptyState } from "../src/data/state"
import { datesOf, openOne, setHasUseBy, setOpenLow, setRules, setType, typeOf } from "../src/logic/actions"

const flour: Item = {
  id: "flour", name: "Flour", type: "bulk", unit: ["bag", "bags"], target: 2, inStock: 2, open: 1, openedAt: ["2027-01-01"],
  useBy: ["2027-02-01", "2027-06-01"], categoryId: "", where: [], location: "cupboard",
}
const state = (i: Item = flour) => ({ ...emptyState(), items: { [i.id]: i } })

describe("stock rules on the phone", () => {
  it("counts open packs as whole once Counted, and Undo puts them back", () => {
    const low = setOpenLow(state(), "flour", true)
    const counted = setType(low, "flour", "counted")
    expect(counted.items.flour).toMatchObject({ type: "counted", inStock: 2, useBy: flour.useBy })
    expect(counted.items.flour.open).toBeUndefined()
    expect(counted.items.flour.openLow).toBeUndefined()
    // Two whole bags meet the minimum of 2; with one open, one was to buy.
    expect(low.shop?.rows.flour?.need).toBe(1)
    expect(counted.shop?.rows.flour?.need ?? 0).toBe(0)
    const back = setRules(counted, "flour", typeOf(low.items.flour))
    expect(back.items.flour).toMatchObject({ type: "bulk", open: 1, openedAt: ["2027-01-01"], openLow: true })
  })

  it("starts Bulk with every pack full, and does nothing when the type is the same", () => {
    const tins = { ...flour, type: "counted" as const, open: undefined, openedAt: undefined }
    expect(setType(state(tins), "flour", "bulk").items.flour).toMatchObject({ type: "bulk", open: 0 })
    const s = state()
    expect(setType(s, "flour", "bulk")).toBe(s)
  })

  it("drops the dates with use-by off, and Undo puts them back", () => {
    const off = setHasUseBy(state(), "flour", false)
    expect(off.items.flour).toMatchObject({ noExpiry: true, useBy: [], inStock: 2 })
    expect(setHasUseBy(off, "flour", true).items.flour.useBy).toEqual([null, null])
    expect(setRules(off, "flour", datesOf(flour)).items.flour.useBy).toEqual(flour.useBy)
  })

  it("uses the weeks set when a pack is opened", () => {
    const full = { ...flour, inStock: 1, open: 0, openedAt: [], useBy: ["2099-01-01"] }
    const s = openOne(setRules(state(full), "flour", { useWithinWeeks: 8 }), "flour")
    expect(s.items.flour.useBy![0]! < "2099-01-01").toBe(true)
  })

  it("reads sizes and units as typed", () => {
    expect(parseSize("1.5kg")).toEqual({ amount: 1500, measure: "g" })
    expect(parseSize("500 ml")).toEqual({ amount: 500, measure: "ml" })
    expect(parseSize("big")).toBeNull()
    expect(unitFrom(" Box ")).toEqual(["box", "boxes"])
    expect(unitFrom(" ")).toBeUndefined()
  })
})
