import { describe, expect, it } from "vitest"
import { demoState } from "../src/data/demo"
import type { PhoneState } from "../src/data/state"
import { chooseStore, clearShop, skip, skipRows, unskipAll } from "../src/logic/actions"
import { elsewhereRows, filtersOn, leftAfter, NO_FILTER, refreshShop, rowsOf, shopGroups, shownRows, whereNext } from "../src/logic/list"

const start = (): PhoneState => {
  const s = demoState()
  return { ...s, shop: refreshShop(null, s.items) }
}
const other = (s: PhoneState) => s.stores.find((x) => x.id !== s.storeId)!.id

describe("The store's list (31 Dec 2026)", () => {
  const set = (s: PhoneState, where: Record<string, string[]>): PhoneState =>
    ({ ...s, items: { ...s.items, ...Object.fromEntries(Object.entries(where).map(([id, w]) => [id, { ...s.items[id], where: w }])) } })
  const ids = (s: PhoneState) => shownRows(s).map((r) => r.id)

  it("shows items with the store among theirs and items with none, and hides other stores' items", () => {
    const s = start()
    const t = set(s, { eggs: [s.storeId, other(s)], rice: [other(s)] })
    expect(ids(t)).toEqual(expect.arrayContaining(["eggs", "sardines"]))
    expect(ids(t)).not.toContain("rice")
    expect(shopGroups(t).flatMap((g) => g.rows.map((r) => r.id))).not.toContain("rice")
    // At the other store: all three.
    expect(ids(chooseStore(t, other(t)))).toEqual(expect.arrayContaining(["eggs", "rice", "sardines"]))
  })

  it("counts what's hidden as still to get, and Where next offers its store", () => {
    const s = start()
    const t = set(s, { rice: [other(s)] })
    expect(elsewhereRows(t).map((r) => r.id)).toEqual(["rice"])
    expect(leftAfter(skip(t, "eggs")).map((r) => r.id).sort()).toEqual(["eggs", "rice"])
    expect(whereNext(t).map((n) => [n.store.id, n.rows.map((r) => r.id)])).toEqual([[other(s), ["rice"]]])
    // Ordered, it's coming, so there's nothing left to get.
    expect(elsewhereRows({ ...t, items: { ...t.items, rice: { ...t.items.rice, ordered: true } } })).toEqual([])
  })
})

describe("Only items for this store", () => {
  it("shows only what's set to this store: another store's and any store's items are hidden", () => {
    const s = start()
    const eggs = { ...s.items.eggs, where: [other(s)] }
    const rice = { ...s.items.rice, where: [s.storeId] }
    const t = { ...s, items: { ...s.items, eggs, rice }, filter: { ...NO_FILTER, thisStore: true } }
    const ids = shownRows(t).map((r) => r.id)
    expect(ids).not.toContain("eggs")
    expect(ids).toContain("rice")
    // An item for any store (no store chosen) is hidden too (Isaac's change, 26 Nov 2026).
    expect(ids).not.toContain(rowsOf(t).find((r) => r.item.where.length === 0)!.id)
    expect(ids).toEqual(["rice"])
    expect(filtersOn(t.filter)).toBe(1)
    // Off, items for any store come back; another store's stay hidden.
    const off = shownRows({ ...t, filter: undefined }).map((r) => r.id)
    expect(off).toContain(rowsOf(t).find((r) => r.item.where.length === 0)!.id)
    expect(off).not.toContain("eggs")
  })
})

describe("Skip all", () => {
  it("skips every row given, and undoing brings them all back", () => {
    const s = start()
    const t = skipRows(s, ["eggs", "rice"])
    expect(shownRows(t).map((r) => r.id)).not.toEqual(expect.arrayContaining(["eggs"]))
    expect(rowsOf(t).filter((r) => r.skipped).map((r) => r.id).sort()).toEqual(["eggs", "rice"])
    expect(rowsOf(skipRows(t, ["eggs", "rice"], false)).some((r) => r.skipped)).toBe(false)
  })
})

describe("Skip this shop", () => {
  it("takes it off the list without touching the pantry", () => {
    const s = start()
    const t = skip(s, "eggs")
    expect(shownRows(t).map((r) => r.id)).not.toContain("eggs")
    expect(rowsOf(t).find((r) => r.id === "eggs")!.skipped).toBe(true)
    expect(t.items).toBe(s.items)
  })

  it("stays skipped when the item changes elsewhere", () => {
    const t = skip(start(), "eggs")
    const items = { ...t.items, eggs: { ...t.items.eggs, target: t.items.eggs.target + 2 } }
    const shop = refreshShop(t.shop, items)
    expect(shop.rows.eggs.skipped).toBe(true)
    expect(shop.rows.eggs.need).toBeGreaterThan(t.shop!.rows.eggs.need)
  })

  it("comes back when you change store, bring it back, or start a new list", () => {
    const t = skip(start(), "eggs")
    expect(shownRows(chooseStore(t, other(t))).map((r) => r.id)).toContain("eggs")
    // Choosing the store you're already in keeps it skipped.
    expect(shownRows(chooseStore(t, t.storeId)).map((r) => r.id)).not.toContain("eggs")
    expect(shownRows({ ...t, shop: unskipAll(t.shop!) }).map((r) => r.id)).toContain("eggs")
    expect(shownRows(clearShop(t)).map((r) => r.id)).toContain("eggs")
  })

  it("can be undone", () => {
    const t = skip(skip(start(), "eggs"), "eggs", false)
    expect(shownRows(t).map((r) => r.id)).toContain("eggs")
  })
})
