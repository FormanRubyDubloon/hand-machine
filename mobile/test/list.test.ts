import { describe, expect, it } from "vitest"
import { demoState } from "../src/data/demo"
import { clearShop, removeFromList, removeQuestion, restoreAll, restoreTicks, skip, tickAll, tickRows, tickOne, tickTo, untick, addNew } from "../src/logic/actions"
import { filtersOn, leftOf, matchesFilter, NO_FILTER, refreshShop, rowsOf, shopGroups, shownRows, tickedText, gotPopupText, whereNext, type Row } from "../src/logic/list"
import type { PhoneState } from "../src/data/state"

const start = (): PhoneState => {
  const s = demoState()
  // Shopping at Sainsbury's, with everything set to it.
  const items = Object.fromEntries(Object.entries(s.items).map(([id, i]) => [id, { ...i, where: ["sainsburys"] }]))
  return { ...s, items, shopAt: "sainsburys", shop: refreshShop(null, items) }
}

describe("the list", () => {
  it("has Staples below their minimum, with how many to buy", () => {
    const rows = rowsOf(start())
    const eggs = rows.find((r) => r.id === "eggs")!
    expect(eggs.need).toBe(2)
    // One open bag of rice with a minimum of 2 means buying 2 (only full packs count).
    expect(rows.find((r) => r.id === "rice")!.need).toBe(2)
    // Spinach isn't a Staple and isn't on the list.
    expect(rows.find((r) => r.id === "spinach")).toBeUndefined()
  })

  it("walks the store: No aisle first, then the numbers, then named places", () => {
    const s = start()
    const aisles = shopGroups(s)
    expect(aisles[0]).toMatchObject({ title: "No aisle", aisle: null })
    expect(aisles[0].rows.map((r) => r.id)).toEqual(expect.arrayContaining(["candles", "sardines"]))
    const titles = aisles.map((a) => a.title)
    expect(titles.indexOf("Aisle 1")).toBeLessThan(titles.indexOf("Aisle 9"))
    expect(titles[titles.length - 1]).toBe("Freezer")
    // Items sharing a number are one aisle, whatever their tags.
    expect(aisles.find((a) => a.title === "Aisle 9")!.rows.map((r) => r.id)).toEqual(expect.arrayContaining(["linguine", "rice"]))
  })

  it("ticking one adds to stock straight away, and the row stays on the list", () => {
    let s = tickOne(start(), "eggs")
    expect(s.items.eggs.inStock).toBe(5)
    const row = rowsOf(s).find((r) => r.id === "eggs")!
    expect([row.got, row.left, row.note]).toEqual([1, 1, "Got 1 of 2 · Below your minimum of 6"])
    s = tickOne(s, "eggs")
    expect(rowsOf(s).find((r) => r.id === "eggs")!).toMatchObject({ done: true, note: "Got 2 eggs" })
  })

  it("bulk: ticking adds a full pack", () => {
    const s = tickAll(start(), "rice")
    expect([s.items.rice.inStock, s.items.rice.open]).toEqual([3, 1])
  })

  it("un-ticking takes the stock back and restores the list entry and New mark", () => {
    let s = tickAll(start(), "parsley")
    expect(s.items.parsley.inStock).toBe(1)
    expect(s.items.parsley.review).toBeUndefined()
    expect(s.items.parsley.entries ?? []).toEqual([])
    s = untick(s, "parsley")
    expect(s.items.parsley.inStock).toBe(0)
    expect(s.items.parsley.review).toBe(true)
    expect(s.items.parsley.entries?.[0].source).toEqual({ kind: "recipe", recipe: "Sardine linguine" })
  })

  it("the got-all Undo puts back what was ticked before", () => {
    let s = tickOne(start(), "eggs")
    s = tickAll(s, "eggs")
    s = restoreTicks(s, "eggs", 1)
    expect(s.items.eggs.inStock).toBe(5)
    expect(rowsOf(s).find((r) => r.id === "eggs")!.got).toBe(1)
  })

  it("something new becomes a New pantry item on the list", () => {
    const { state, id } = addNew(start(), "feta", "dairy-and-eggs")
    expect(state.items[id]).toMatchObject({ name: "Feta", target: 0, inStock: 0, review: true, location: "fridge" })
    expect(rowsOf(state).find((r) => r.id === id)?.need).toBe(1)
  })

  it("starting a new list drops ticked rows and tidies one-offs", () => {
    let s = tickAll(start(), "candles")
    s = tickAll(s, "eggs")
    s = clearShop(s)
    expect(s.items.candles).toBeUndefined()
    expect(rowsOf(s).find((r) => r.id === "eggs")).toBeUndefined()
  })

  it("removing a Staple lowers its minimum so it doesn't come straight back", () => {
    const s = removeFromList(start(), "eggs")
    expect(s.items.eggs.target).toBe(4)
    expect(rowsOf({ ...s, shop: refreshShop(s.shop, s.items) }).find((r) => r.id === "eggs")).toBeUndefined()
  })

  // Eggs: 4 in stock, minimum 6, so 2 to get.
  const eggs = (s: ReturnType<typeof start>) => rowsOf({ ...s, shop: refreshShop(s.shop, s.items) }).find((r) => r.id === "eggs")!

  it("Got it with fewer than it needs leaves the rest on the list", () => {
    const s = tickTo(start(), "eggs", 1)
    expect(eggs(s)).toMatchObject({ got: 1, left: 1, done: false })
    expect(s.items.eggs.inStock).toBe(5)
    expect(eggs(tickTo(s, "eggs", 2))).toMatchObject({ got: 2, done: true })
  })

  it("Got it with more than it needs puts them all in stock and leaves the minimum alone", () => {
    const s = tickTo(start(), "eggs", 5)
    expect(eggs(s)).toMatchObject({ need: 5, got: 5, done: true })
    expect(s.items.eggs).toMatchObject({ inStock: 9, target: 6 })
    for (const back of [untick(s, "eggs"), restoreTicks(s, "eggs", 0)]) {
      expect(back.items.eggs.inStock).toBe(4)
      expect(eggs(back)).toMatchObject({ need: 2, got: 0 })
    }
    // Undo to one already ticked: one still to get, not four.
    const more = restoreTicks(tickTo(tickTo(start(), "eggs", 1), "eggs", 5), "eggs", 1)
    expect(eggs(more)).toMatchObject({ need: 2, got: 1, left: 1 })
    expect(more.items.eggs.inStock).toBe(5)
  })

  it("a store with no aisle numbers lists everything A to Z under one heading", () => {
    const s = start()
    const t = { ...s, stores: s.stores.map((x) => (x.id === s.shopAt ? { ...x, noAisleNumbers: true } : x)) }
    const aisles = shopGroups(t)
    expect(aisles.map((a) => a.title)).toEqual(["A to Z"])
  })
})

describe("the toast after a tick", () => {
  const row = (over: Partial<Row["item"]>, need: number, got = 0) =>
    ({ id: "x", item: { id: "x", name: "Eggs", unit: null, ...over }, need, got, left: need - got, done: got >= need }) as unknown as Row

  it("counts what this run of taps got, and what's left", () => {
    expect(tickedText(row({}, 6), 1)).toBe("Eggs: got 1, 5 to get.")
    expect(tickedText(row({}, 6, 1), 3)).toBe("Eggs: got 2, 3 to get.")
  })
  it("uses the unit when the item has one", () => {
    expect(tickedText(row({ name: "Flour", unit: ["bag", "bags"] }, 3), 1)).toMatch(/^Flour: got 1 bag, 2 bags to get\.$/)
  })
  it("says got all on the last one", () => {
    expect(tickedText(row({}, 6, 5), 6)).toBe("Got all 6 eggs.")
    expect(tickedText(row({}, 1), 1)).toBe("Got eggs.")
  })
  it("says what you got in the item sheet's popup, without all or a full stop", () => {
    expect(gotPopupText(row({ name: "Bin bags" }, 2))).toBe("Got 2 bin bags")
    expect(gotPopupText(row({}, 1))).toBe("Got eggs")
    expect(gotPopupText(row({ name: "Flour", unit: ["bag", "bags"] }, 3))).toBe("Got 3 bags of flour")
    expect(gotPopupText(row({ name: "Flour", unit: ["bag", "bags"] }, 3), 1)).toBe("Got 1 bag of flour, 2 to get")
    expect(gotPopupText(row({ name: "Bin bags" }, 3), 1)).toBe("Bin bags: got 1, 2 to get")
    expect(gotPopupText(row({}, 1), 3)).toBe("Got 3 eggs")
  })
})

describe("the aisle counts", () => {
  it("drop with every tap, not only when a row is done", () => {
    const s = start()
    const aisle = (st: PhoneState) => shopGroups(st).find((a) => a.rows.some((r) => r.id === "sardines"))!
    const before = aisle(s)
    const after = aisle(tickOne(s, "sardines"))
    expect(after.left).toBe(before.left - 1)
    expect(after.total).toBe(before.total)
    expect(leftOf(rowsOf(tickOne(s, "sardines")))).toBe(leftOf(rowsOf(s)) - 1)
  })
})

describe("asking before Remove from list", () => {
  it("says a Staple's minimum will drop", () => {
    expect(removeQuestion(start(), "sardines")).toBe("Take sardines off the list? It's a Staple, so its minimum drops from 2 to 0, or it would come straight back.")
  })
  it("says something never bought goes altogether", () => {
    const { state, id } = addNew(start(), "Birthday candles", "household")
    expect(removeQuestion(state, id)).toBe("Take birthday candles off the list? It isn't in your pantry, so it goes altogether.")
  })
})

describe("the list filters", () => {
  it("groups rows as the pantry app does, and keeps a ticked row in its group and stock", () => {
    const s = start()
    const eggs = rowsOf(s).find((r) => r.id === "eggs")!
    expect(eggs.group).toBe("staples")
    // Ticking both eggs brings them to the minimum, but the row still counts as a Staple that was low or out.
    const after = rowsOf(tickAll(s, "eggs")).find((r) => r.id === "eggs")!
    expect([after.group, after.status]).toEqual([eggs.group, eggs.status])
  })

  it("shows only what matches, aisle by aisle, and clears when a new list starts", () => {
    const s: PhoneState = { ...start(), filter: { show: "staples", stock: "all" } }
    expect(shownRows(s).every((r) => r.group === "staples")).toBe(true)
    expect(shopGroups(s).flatMap((a) => a.rows).every((r) => r.group === "staples")).toBe(true)
    expect(matchesFilter(rowsOf(s)[0], NO_FILTER)).toBe(true)
    expect(filtersOn(s.filter)).toBe(1)
    expect(clearShop(s).filter).toBeUndefined()
  })
})

describe("Got all", () => {
  it("ticks off everything left on the rows given, and Undo puts each back as it was", () => {
    let s = tickOne(start(), "eggs")
    const before = s
    const ids = ["eggs", "rice"]
    const { state, before: was } = tickRows(s, ids)
    s = state
    for (const r of rowsOf(s).filter((r) => ids.includes(r.id))) expect(r.done).toBe(true)
    expect(was).toEqual({ eggs: 1, rice: 0 })
    expect(s.items.rice.inStock).toBeGreaterThan(before.items.rice.inStock)
    const undone = restoreAll(s, was)
    expect(rowsOf(undone).find((r) => r.id === "eggs")!.got).toBe(1)
    expect(rowsOf(undone).find((r) => r.id === "rice")!.got).toBe(0)
    expect(undone.items.eggs.inStock).toBe(before.items.eggs.inStock)
    expect(undone.items.rice.inStock).toBe(before.items.rice.inStock)
  })
})

describe("Show ordered items", () => {
  it("is on by default, and off hides ordered items", () => {
    const s = start()
    const t = { ...s, items: { ...s.items, eggs: { ...s.items.eggs, ordered: true } } }
    expect(shownRows(t).map((r) => r.id)).toContain("eggs")
    const off: PhoneState = { ...t, filter: { ...NO_FILTER, hideOrdered: true } }
    expect(shownRows(off).map((r) => r.id)).not.toContain("eggs")
    expect(shownRows(off).length).toBe(shownRows(t).length - 1)
    expect(filtersOn(off.filter)).toBe(1)
  })

  it("treats an Ordered stock choice saved before the switch as no stock filter", () => {
    const old = { show: "all", stock: "ordered" } as unknown as PhoneState["filter"]
    expect(filtersOn(old)).toBe(0)
    expect(shownRows({ ...start(), filter: old }).length).toBe(shownRows(start()).length)
  })
})

describe("shop done: where next", () => {
  it("lists the other stores by how many of the skipped things each sells, most first", () => {
    let s = start()
    s = { ...s, shopAt: "sainsburys", stores: [...s.stores, { id: "corner", name: "Corner shop", aisles: {} }] }
    s = { ...s, items: { ...s.items, eggs: { ...s.items.eggs, where: ["tesco"] }, rice: { ...s.items.rice, where: ["corner"] }, sardines: { ...s.items.sardines, where: [] } } }
    for (const id of ["eggs", "rice", "sardines"]) s = skip(s, id)
    const next = whereNext(s)
    // Sardines has no store, so it's under No store, last.
    expect(next.map((n) => [n.id, n.rows.map((r) => r.id).sort()])).toEqual([
      ["corner", ["rice"]],
      ["tesco", ["eggs"]],
      ["-", ["sardines"]],
    ])
    expect(next.find((n) => n.id === "tesco")!.names).toBe("Eggs × 2")
  })

  it("leaves out the store you're in and stores that sell none of it", () => {
    let s = start()
    s = { ...s, items: { ...s.items, eggs: { ...s.items.eggs, where: ["sainsburys", "tesco"] } } }
    expect(whereNext(s)).toEqual([])
    s = skip(s, "eggs")
    expect(whereNext(s).map((n) => n.id)).toEqual(["tesco"])
  })
})

describe("an open pack running low", () => {
  it("goes on the list with its reason when it's the last pack, and leaves once one is bought", async () => {
    const { setOpenLow, addOne } = await import("../src/logic/actions")
    let s = start()
    s = { ...s, items: { ...s.items, rice: { ...s.items.rice, target: 0, inStock: 1, open: 1 } } }
    s = { ...s, shop: refreshShop(s.shop, s.items) }
    expect(rowsOf(s).find((r) => r.id === "rice")).toBeUndefined()
    s = setOpenLow(s, "rice", true)
    const row = rowsOf(s).find((r) => r.id === "rice")!
    expect([row.need, row.note, row.group, row.status]).toEqual([1, "Open bag running low", "staples", "low"])
    s = addOne(s, "rice")
    expect(s.items.rice.openLow).toBe(true)
    expect(rowsOf({ ...s, shop: refreshShop(null, s.items) }).find((r) => r.id === "rice")).toBeUndefined()
  })
})
