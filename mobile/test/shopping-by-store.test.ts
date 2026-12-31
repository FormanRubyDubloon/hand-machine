import { describe, expect, it } from "vitest"
import { demoState } from "../src/data/demo"
import { emptyState, type PhoneState } from "../src/data/state"
import { addNew, chooseStores, clearShop, removeStore, skip, skipRows, unskipAll } from "../src/logic/actions"
import { asksForAisle, elsewhereRows, elsewhereText, leftAfter, refreshShop, rowsOf, shopGroups, shownRows, whereNext } from "../src/logic/list"
import { boughtAtStore, NO_STORE, oneStore, toggleShopAt } from "../src/logic/shop-at"

const start = (): PhoneState => {
  const s = demoState()
  // Shopping at Sainsbury's, with everything set to it.
  const items = Object.fromEntries(Object.entries(s.items).map(([id, i]) => [id, { ...i, where: ["sainsburys"] }]))
  return { ...s, items, shopAt: ["sainsburys"], shop: refreshShop(null, items) }
}
const other = (s: PhoneState) => s.stores.find((x) => x.id !== s.shopAt[0])!.id

const set = (s: PhoneState, where: Record<string, string[]>): PhoneState =>
  ({ ...s, items: { ...s.items, ...Object.fromEntries(Object.entries(where).map(([id, w]) => [id, { ...s.items[id], where: w }])) } })
const ids = (s: PhoneState) => shownRows(s).map((r) => r.id)

describe("Shop at (31 Dec 2026)", () => {
  // Eggs at both stores, rice only at the other, sardines with no store.
  const both = () => {
    const s = start()
    return set(s, { eggs: ["sainsburys", "tesco"], rice: ["tesco"], sardines: [] })
  }

  it("opens on All stores, which shows everything, and so does a phone that had one store saved", () => {
    expect(emptyState().shopAt).toEqual([])
    const s = { ...both(), shopAt: [] }
    expect(ids(s).length).toBe(rowsOf(s).length)
    expect(elsewhereText(s)).toBe("")
  })

  it("shows only what's set to the stores picked, leaving out items with no store", () => {
    expect(ids(both())).toContain("eggs")
    expect(ids(both())).not.toEqual(expect.arrayContaining(["rice"]))
    expect(ids(both())).not.toContain("sardines")
    const two = chooseStores(both(), ["sainsburys", "tesco"])
    expect(ids(two)).toEqual(expect.arrayContaining(["eggs", "rice"]))
    expect(ids(two)).not.toContain("sardines")
  })

  it("has No store, picked on its own", () => {
    expect(toggleShopAt(["sainsburys", "tesco"], NO_STORE)).toEqual([NO_STORE])
    expect(toggleShopAt([NO_STORE], "tesco")).toEqual(["tesco"])
    expect(toggleShopAt(["tesco"], "sainsburys")).toEqual(["tesco", "sainsburys"])
    // The last one off is All stores again.
    expect(toggleShopAt(["tesco"], "tesco")).toEqual([])
    const s = chooseStores(both(), [NO_STORE])
    expect(ids(s)).toContain("sardines")
    expect(ids(s)).not.toContain("eggs")
  })

  it("says what's left out", () => {
    const s = set(both(), { candles: [] })
    const none = elsewhereRows(s).filter((r) => !r.item.where.length).length
    expect(elsewhereText(s)).toBe(`1 thing for other stores and ${none} with no store`)
  })

  it("walks the aisles and asks for them only with one store picked", () => {
    const one = both()
    expect(oneStore(one)!.id).toBe("sainsburys")
    expect(asksForAisle(one, one.items.sardines)).toBe(true)
    for (const at of [[], ["sainsburys", "tesco"], [NO_STORE]]) {
      const s = { ...one, shopAt: at }
      expect(oneStore(s)).toBeUndefined()
      expect(shopGroups(s).map((g) => g.title)).toEqual(["A to Z"])
      expect(asksForAisle(s, s.items.sardines)).toBe(false)
    }
    // With a single store in the pantry, All stores is that store.
    expect(oneStore({ ...one, stores: one.stores.slice(0, 1), shopAt: [] })!.id).toBe("sainsburys")
  })

  it("counts what's left out as still to get, and Where next offers where it is", () => {
    const s = both()
    expect(leftAfter(skip(s, "eggs")).map((r) => r.id)).toEqual(expect.arrayContaining(["eggs", "rice", "sardines"]))
    const next = whereNext(s)
    expect(next.map((n) => n.id)).toEqual(["tesco", NO_STORE])
    expect(next[0].rows.map((r) => r.id)).toEqual(["rice"])
    // Ordered, it's coming, so there's nothing left to get.
    expect(elsewhereRows({ ...s, items: { ...s.items, rice: { ...s.items.rice, ordered: true } } }).map((r) => r.id)).not.toContain("rice")
  })

  it("gives something new the stores picked, so it shows on the list it was added to", () => {
    const one = addNew(both(), "Samphire", "")
    expect(one.state.items[one.id].where).toEqual(["sainsburys"])
    expect(ids(one.state)).toContain(one.id)
    const all = addNew({ ...both(), shopAt: [] }, "Samphire", "")
    expect(all.state.items[all.id].where).toEqual([])
  })

  it("lets go of a store that's removed, and is All stores again when it was the only one", () => {
    expect(removeStore(both(), "sainsburys").shopAt).toEqual([])
    expect(removeStore(chooseStores(both(), ["sainsburys", "tesco"]), "sainsburys").shopAt).toEqual(["tesco"])
  })

  it("counts a tick-off for the store you're in, or the only store the item is set to", () => {
    const s = both()
    expect(boughtAtStore(s, ["sardines"])).toBe("sainsburys")
    const all = { ...s, shopAt: [] }
    expect(boughtAtStore(all, ["rice"])).toBe("tesco")
    expect(boughtAtStore(all, ["eggs"])).toBeUndefined()
    expect(boughtAtStore(all, ["rice", "sardines"])).toBeUndefined()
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
    const t = skip(set(start(), { eggs: ["sainsburys", "tesco"] }), "eggs")
    expect(shownRows(chooseStores(t, [other(t)])).map((r) => r.id)).toContain("eggs")
    // Choosing the store you're already in keeps it skipped.
    expect(shownRows(chooseStores(t, [t.shopAt[0]])).map((r) => r.id)).not.toContain("eggs")
    expect(shownRows({ ...t, shop: unskipAll(t.shop!) }).map((r) => r.id)).toContain("eggs")
    expect(shownRows(clearShop(t)).map((r) => r.id)).toContain("eggs")
  })

  it("can be undone", () => {
    const t = skip(skip(start(), "eggs"), "eggs", false)
    expect(shownRows(t).map((r) => r.id)).toContain("eggs")
  })
})
