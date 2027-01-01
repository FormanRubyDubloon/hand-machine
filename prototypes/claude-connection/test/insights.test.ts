// Insights (27 Nov 2026): the facts a change leaves on its History entry, and the sums Home's Insights view shows.
import { describe, expect, it } from "vitest"
import { factsOf, normalise, type Item } from "../../pantry-app/src/model"
import { finishedAverage, correction, editOf, firstSpendMonth, insights, goneItems, lastNames, paceText, periodStart, removal, spending, unbought, type FactRow } from "../../pantry-app/src/insights-model"

const item = (over: Partial<Item> = {}): Item =>
  normalise({ id: "eggs", name: "Eggs", type: "counted", target: 6, inStock: 6, categoryId: "dairy", where: [], price: 30, ...over })

describe("factsOf", () => {
  it("counts a tick-off as bought, with the line's price, store and shop", () => {
    const facts = factsOf({ eggs: item() }, { eggs: item({ inStock: 8 }) }, { as: "shop", storeId: "s1", shopId: "shop1" })
    expect(facts).toEqual([{ kind: "bought", itemId: "eggs", qty: 2, pence: 60, estimate: undefined, storeId: "s1", shopId: "shop1" }])
  })

  it("nets out ticks taken back, and makes a negative buy when they're taken back later", () => {
    expect(factsOf({ eggs: item() }, { eggs: item() }, { as: "shop" })).toEqual([])
    expect(factsOf({ eggs: item({ inStock: 8 }) }, { eggs: item() }, { as: "shop" })[0]).toMatchObject({ kind: "bought", qty: -2, pence: -60 })
  })

  it("counts less stock as used, more as bought, for steppers and the item panel", () => {
    expect(factsOf({ eggs: item() }, { eggs: item({ inStock: 5 }) }, { as: "stock" })).toEqual([{ kind: "used", itemId: "eggs", qty: 1 }])
    expect(factsOf({ eggs: item() }, { eggs: item({ inStock: 7 }) }, { as: "stock" })[0]).toMatchObject({ kind: "bought", qty: 1 })
  })

  it("counts a throw-out with its value, and cooking with the stock it used", () => {
    expect(factsOf({ eggs: item({ priceEstimate: true }) }, { eggs: item({ priceEstimate: true, inStock: 4 }) }, { as: "threw" })).toEqual([{ kind: "threw", itemId: "eggs", qty: 2, pence: 60, estimate: true }])
    expect(factsOf({ eggs: item() }, { eggs: item({ inStock: 3 }) }, { as: "stock", cooked: "r1" })).toEqual([{ kind: "cooked", recipeId: "r1" }, { kind: "used", itemId: "eggs", qty: 3 }])
  })

  it("leaves out one-offs, deleted items and items with no price", () => {
    expect(factsOf({ x: item({ id: "x", oneOff: true }) }, { x: item({ id: "x", oneOff: true, inStock: 9 }) }, { as: "shop" })).toEqual([])
    expect(factsOf({ eggs: item() }, {}, { as: "stock" })).toEqual([])
    expect(factsOf({ eggs: item({ price: undefined }) }, { eggs: item({ price: undefined, inStock: 7 }) }, { as: "shop" })[0]).not.toHaveProperty("pence")
  })
})

describe("a tick-off of something new to the pantry", () => {
  it("counts as bought, but stock set when adding an item doesn't", () => {
    const after = { eggs: item({ price: undefined, inStock: 2 }) }
    expect(factsOf({ eggs: null }, after, { as: "shop" })[0]).toMatchObject({ kind: "bought", qty: 2 })
    expect(factsOf({ eggs: null }, after, { as: "stock" })).toEqual([])
  })
})

describe("insights", () => {
  // Friday 27 November 2026, mid-afternoon.
  const now = new Date(2026, 10, 27, 15)
  const at = (month: number, day: number) => new Date(2026, month, day, 12).toISOString()
  const items = { eggs: item(), milk: item({ id: "milk", name: "Milk", categoryId: "dairy", price: 120 }), flour: item({ id: "flour", name: "Flour", categoryId: "baking", type: "bulk", unit: ["bag", "bags"] }) }
  const rows: FactRow[] = [
    { id: "1", at: at(9, 20), facts: [{ kind: "bought", itemId: "milk", qty: 1, pence: 120, shopId: "a", storeId: "sains" }] },
    { id: "2", at: at(10, 3), facts: [{ kind: "bought", itemId: "eggs", qty: 6, pence: 180, shopId: "b", storeId: "sains" }, { kind: "bought", itemId: "flour", qty: 1, pence: 150, shopId: "b", storeId: "sains", estimate: true }] },
    { id: "3", at: at(10, 24), facts: [{ kind: "bought", itemId: "milk", qty: 2, pence: 240, shopId: "c", storeId: "lidl" }] },
    { id: "4", at: at(10, 10), facts: [{ kind: "used", itemId: "eggs", qty: 2 }] },
    { id: "5", at: at(10, 12), facts: [{ kind: "used", itemId: "eggs", qty: 2 }, { kind: "cooked", recipeId: "r1" }] },
    { id: "6", at: at(10, 20), facts: [{ kind: "used", itemId: "eggs", qty: 2 }, { kind: "cooked", recipeId: "r1" }] },
    { id: "7", at: at(9, 2), facts: [{ kind: "cooked", recipeId: "r2" }] },
    { id: "8", at: at(10, 25), facts: [{ kind: "cooked", recipeId: "r2" }, { kind: "threw", itemId: "milk", qty: 1, pence: 120 }] },
    { id: "9", at: at(10, 26), undone: true, facts: [{ kind: "bought", itemId: "eggs", qty: 100, pence: 9999, shopId: "d", storeId: "lidl" }] },
  ]
  const i = insights(rows, items, "month", now)

  it("starts the week on Monday", () => {
    expect(periodStart("week", now).getDate()).toBe(23)
  })

  it("adds up spend this month against last, and leaves out undone entries", () => {
    expect(i.spent).toEqual({ pence: 570, before: 120, estimated: true, unpriced: 0 })
  })

  it("counts things with no price once each, and not when they're taken back", () => {
    const unpriced = (id: string, itemId: string, qty: number): FactRow => ({ id, at: at(10, 26), facts: [{ kind: "bought", itemId, qty }] })
    const more = [...rows, unpriced("u1", "kelp", 1), unpriced("u2", "kelp", 1), unpriced("u3", "radish", 1), unpriced("u4", "radish", -1)]
    expect(insights(more, items, "month", now).spent).toMatchObject({ pence: 570, unpriced: 1 })
  })

  it("counts shops and where most were", () => {
    expect(i.shops).toEqual({ count: 2, average: 285, mostAt: "sains" })
  })

  it("counts meals, recipes and ones cooked for the first time", () => {
    expect(i.cooked).toEqual({ meals: 3, recipes: 2, first: 1 })
  })

  it("says what was thrown out and its share of what was bought", () => {
    expect(i.thrown).toMatchObject({ pence: 120, qty: 1, list: [{ itemId: "milk", qty: 1 }] })
    expect(i.thrown.share).toBeCloseTo(120 / 570)
  })

  it("draws eight weeks, this one last, and averages only finished weeks since the first fact", () => {
    expect(i.weeks).toHaveLength(8)
    expect(i.weeks[7].pence).toBe(240)
    expect(i.weeks.map((w) => w.pence).reduce((a, b) => a + b)).toBe(690)
    // The first fact (2 Oct) is in the oldest week, so the seven finished weeks count, without this week's 240.
    expect(i.weekAverage).toBe(Math.round(450 / 7))
    // Facts from 10 Nov only: the weeks of 9 and 16 Nov have finished, and all the spend is this week's.
    expect(insights(rows.filter((r) => ["3", "4", "5", "6", "8"].includes(r.id)), items, "month", now).weekAverage).toBe(0)
  })

  it("averages finished bars, leaving out the present one and any before the first fact", () => {
    const bars = [0, 1000, 3000, 9000].map((pence, n) => ({ start: new Date(2026, 8 + n, 1).toISOString(), pence }))
    expect(finishedAverage(bars, new Date(2026, 9, 20).toISOString())).toBe(2000)
    expect(finishedAverage(bars, new Date(2026, 11, 2).toISOString())).toBe(0)
    expect(finishedAverage(bars, null)).toBe(0)
  })

  it("splits spend by first tag and lists the most used", () => {
    expect(i.byTag).toEqual([{ tagId: "dairy", pence: 420 }, { tagId: "baking", pence: 150 }])
    expect(i.usedMost).toEqual([{ itemId: "eggs", qty: 6 }])
  })

  it("gives a pace only after three uses", () => {
    expect(i.pace.map((p) => p.itemId)).toEqual(["eggs"])
    expect(paceText(items.eggs, 1)).toBe("About 1 a day")
    expect(paceText(items.eggs, 5 / 7)).toBe("5 a week")
    expect(paceText(items.flour, 1 / 35)).toBe("A bag every 5 weeks")
    expect(paceText(item({ unit: ["litre", "litres"] }), 0.5)).toBe("4 a week")
  })

  it("has nothing before the first fact", () => {
    expect(insights([], items, "week", now)).toMatchObject({ since: null, weekAverage: 0, spent: { pence: 0 } })
  })
})

describe("spending, for History's Spending tab", () => {
  const items = {
    eggs: item({ where: ["sains", "tesco"] }),
    milk: item({ id: "milk", name: "Milk", where: ["lidl"] }),
    kelp: item({ id: "kelp", name: "Kelp", where: [] }),
  }
  const on = (d: number, h = 10, m = 11) => new Date(2026, m, d, h).toISOString()
  const buy = (id: string, at: string, itemId: string, qty: number, pence?: number, more = {}): FactRow => ({ id, at, facts: [{ kind: "bought", itemId, qty, pence, ...more }] })
  const dec = new Date(2026, 11, 1)

  it("lists days newest first, with a trip for each store, and matches Insights' total", () => {
    const rows = [
      buy("1", on(3), "eggs", 2, 300, { storeId: "sains", shopId: "a" }),
      buy("2", on(3, 11), "milk", 1, 120, { estimate: true }), // no store recorded, but it has just one
      buy("3", on(10), "eggs", 10, 1500), // two stores, so it isn't known
      buy("4", on(10), "kelp", 1),
      buy("5", on(30, 10, 10), "eggs", 1, 150, { storeId: "sains" }), // November
    ]
    const s = spending(rows, items, dec)
    expect(s).toMatchObject({ pence: 1920, estimated: 1, unpriced: 1 })
    expect(s.days.map((d) => [new Date(d.day).getDate(), d.trips.map((t) => [t.storeId, t.pence])])).toEqual([[10, [[null, 1500]]], [3, [["lidl", 120], ["sains", 300]]]])
    expect(s.pence).toBe(insights(rows, items, "month", new Date(2026, 11, 31)).spent.pence)
    expect(firstSpendMonth(rows)).toEqual(new Date(2026, 10, 1))
  })

  it("keeps things within three hours of the last in one trip, and starts another after that", () => {
    const tesco = { storeId: "tesco" }
    const rows = [
      buy("1", on(3, 9), "eggs", 1, 150, tesco),
      buy("2", on(3, 12), "eggs", 1, 150, tesco),
      buy("3", on(3, 14), "kelp", 1, 200, tesco), // five hours after the first, two after the last
      buy("4", on(3, 18), "eggs", 1, 150, tesco),
      buy("5", on(4, 23), "eggs", 1, 150, tesco),
      buy("6", on(5, 1), "kelp", 1, 200, tesco), // past midnight, same trip
    ]
    const s = spending(rows, items, dec)
    expect(s.days.map((d) => d.trips.map((t) => [t.at, t.pence]))).toEqual([[[on(4, 23), 350]], [[on(3, 18), 150], [on(3, 9), 500]]])
    expect(s.days[1].trips[1].lines).toMatchObject([{ itemId: "eggs", qty: 2, each: 150 }, { itemId: "kelp", qty: 1 }])
  })

  it("takes back a tick from the trip it was bought on", () => {
    const rows = [
      buy("1", on(3, 10), "eggs", 3, 450, { storeId: "sains", shopId: "a" }),
      buy("2", on(3, 10), "milk", 1, 120, { shopId: "a" }),
      buy("3", on(3, 11), "milk", -1, -120, { shopId: "a" }),
      buy("4", on(4, 9), "eggs", -1, -150, { shopId: "a" }), // next day, with no store picked by then
    ]
    const s = spending(rows, items, dec)
    expect(s.days).toHaveLength(1)
    expect(s.days[0].trips).toMatchObject([{ storeId: "sains", pence: 300, lines: [{ qty: 2, pence: 300, each: 150 }] }])
  })

  it("doesn't give a price each when they differed, and counts only the ones with no price", () => {
    const rows = [buy("1", on(3, 10), "milk", 1, 120), buy("2", on(3, 11), "milk", 1, 140), buy("3", on(2), "kelp", 1), buy("4", on(2, 12), "kelp", 1, 200)]
    const [milk, kelp] = spending(rows, items, dec).days.map((d) => d.trips[0].lines[0])
    expect(milk).toMatchObject({ qty: 2, pence: 260 })
    expect(milk.each).toBeUndefined()
    expect(kelp).toMatchObject({ qty: 2, pence: 200, unpriced: 1 })
  })

  const now = new Date(2026, 11, 31, 12)
  const lineIn = (rows: FactRow[], id = "eggs") => spending(rows, items, dec).days.flatMap((d) => d.trips.flatMap((t) => t.lines.map((l) => ({ l, storeId: t.storeId })))).find((x) => x.l.itemId === id)!
  const fix = (rows: FactRow[], id: string, change: object, itemId = "eggs", at = on(20)): FactRow => {
    const { l, storeId } = lineIn(rows, itemId)
    return { id, at, facts: [correction(l, { ...editOf(l, storeId), ...change }, rows, items, now)] }
  }

  describe("putting a purchase right", () => {
    const tick = buy("1", on(3, 10), "eggs", 2, 300, { storeId: "sains", shopId: "a", estimate: true })
    const other = buy("2", on(5, 17), "kelp", 1, 200, { storeId: "tesco" })

    it("replaces the purchase everywhere, and undoing it brings the purchase back", () => {
      const c = fix([tick, other], "c", { qty: 3, each: 120 })
      const s = spending([tick, other, c], items, dec)
      expect(s).toMatchObject({ pence: 560, estimated: 0 })
      expect(insights([tick, other, c], items, "month", now).spent.pence).toBe(560)
      expect(spending([tick, other, { ...c, undone: true }], items, dec).pence).toBe(500)
      expect(spending([{ ...tick, undone: true }, other, c], items, dec).pence).toBe(200) // the tick-off itself undone
    })

    it("keeps the total and the estimate mark when only the store changes", () => {
      expect(lineIn([tick, fix([tick], "c", { storeId: "tesco" })])).toMatchObject({ storeId: "tesco", l: { qty: 2, pence: 300, estimate: true } })
    })

    it("changes the unit without changing what was paid, and keeps it through later edits", () => {
      const c1 = fix([tick], "c1", { unit: ["box", "boxes"] })
      expect(lineIn([tick, c1]).l).toMatchObject({ unit: ["box", "boxes"], qty: 2, pence: 300, estimate: true })
      expect(lineIn([tick, c1, fix([tick, c1], "c2", { qty: 1 }, "eggs", on(21))]).l).toMatchObject({ unit: ["box", "boxes"], qty: 1, pence: 150 })
      // Eggs by the box and eggs on their own stay apart, even on one trip.
      const loose = buy("4", on(3, 11), "eggs", 1, 40, { storeId: "sains" })
      expect(spending([tick, c1, loose], items, dec).days[0].trips[0].lines).toHaveLength(2)
    })

    it("joins that day's trip to the store when the date moves, or keeps its time", () => {
      const joined = spending([tick, other, fix([tick, other], "c", { storeId: "tesco", day: "2026-12-05" })], items, dec)
      expect(joined.days).toHaveLength(1)
      expect(joined.days[0].trips).toMatchObject([{ storeId: "tesco", pence: 500 }])
      expect(lineIn([tick, fix([tick], "c", { day: "2026-12-08" })]).l.at).toBe(on(8, 10))
    })

    it("corrects a correction, without counting any of them twice", () => {
      const c1 = fix([tick], "c1", { each: 100 })
      const c2 = fix([tick, c1], "c2", { each: 90 }, "eggs", on(21))
      expect(spending([tick, c1, c2], items, dec).pence).toBe(180)
      expect(spending([tick, { ...c1, undone: true }, c2], items, dec).pence).toBe(180)
      expect(spending([tick, c1, { ...c2, undone: true }], items, dec).pence).toBe(200)
      // Two devices, each correcting the first tick without having seen the other: the newer wins.
      expect(spending([tick, c1, fix([tick], "c3", { each: 50 }, "eggs", on(22))], items, dec).pence).toBe(100)
    })

    it("adds a missing price, and can say the store isn't known even when the item has just one", () => {
      const milk = buy("m", on(3), "milk", 1)
      expect(spending([milk, fix([milk], "c", { each: 145 }, "milk")], items, dec)).toMatchObject({ pence: 145, unpriced: 0 })
      expect(lineIn([milk, fix([milk], "c", { storeId: null }, "milk")], "milk").storeId).toBeNull()
    })
  })

  describe("removing a purchase", () => {
    const remove = (rows: FactRow[], id: string, itemId: string, at = on(20)): FactRow => {
      const { l, storeId } = lineIn(rows, itemId)
      return { id, at, facts: [removal(l, storeId)] }
    }
    const milk = buy("1", on(3, 10), "milk", 1, 150, { storeId: "sains", shopId: "a" })
    const figs = buy("2", on(3, 11), "figs", 6)

    it("takes it out of Spending and Insights, and undoing that puts it back", () => {
      const r = remove([milk, figs], "r", "milk")
      expect(spending([milk, figs, r], items, dec)).toMatchObject({ pence: 0, unpriced: 1 })
      expect(insights([milk, figs, r], items, "month", now)).toMatchObject({ spent: { pence: 0, unpriced: 1 }, shops: { count: 0 } })
      expect(spending([milk, figs, { ...r, undone: true }], items, dec).pence).toBe(150)
    })

    it("works for a deleted item with no price or store, and leaves the rest of the trip alone", () => {
      const rows = [milk, figs, remove([milk, figs], "r", "figs")]
      expect(spending(rows, items, dec)).toMatchObject({ pence: 150, unpriced: 0 })
      expect(spending(rows, items, dec).days[0].trips).toHaveLength(1)
      expect(firstSpendMonth([figs, remove([figs], "r", "figs")])).toBeNull()
    })

    it("removes one that was edited first, and every tick of a line", () => {
      const more = buy("3", on(3, 11), "milk", 2, 300, { storeId: "sains", shopId: "a" })
      const c = fix([milk, more], "c", { each: 100 }, "milk")
      expect(spending([milk, more, c, remove([milk, more, c], "r", "milk", on(21))], items, dec)).toMatchObject({ pence: 0, days: [] })
    })
  })

  describe("a deleted item's name", () => {
    const figs = (name: string) => ({ undo: { items: { figs: item({ id: "figs", name }) } } })
    it("is the last one History has", () => {
      expect(goneItems([buy("1", on(3), "figs", 6), buy("2", on(3), "milk", 1)], items)).toEqual(["figs"])
      // Newest first. Adding it left null, as there was nothing before.
      expect(lastNames(["figs", "other"], [{}, figs("Figs"), figs("Fig"), { undo: { items: { figs: null } } }])).toEqual({ figs: "Figs" })
    })
  })

  describe("a pack that was never in the pantry", () => {
    const now = new Date(2026, 11, 31, 12)
    const drop = (rows: FactRow[], id = "u", openedAt?: string): FactRow => ({ id, at: on(20), facts: [unbought(rows, items, "eggs", { openedAt })!.fact] })
    const older = buy("1", on(3, 10), "eggs", 1, 150, { storeId: "sains" })
    const newer = buy("2", on(8, 10), "eggs", 2, 320, { storeId: "tesco", shopId: "a" })

    it("takes one off the newest purchase, and undoing it puts it back", () => {
      const u = drop([older, newer])
      expect(spending([older, newer, u], items, dec).pence).toBe(310)
      expect(insights([older, newer, u], items, "month", now).spent.pence).toBe(310)
      expect(spending([older, newer, { ...u, undone: true }], items, dec).pence).toBe(470)
    })

    it("leaves nothing of a purchase of one, and the next delete moves to the one before", () => {
      const a = drop([older, newer], "a")
      const b = { ...drop([older, newer, a], "b"), at: on(21) }
      const left = spending([older, newer, a, b], items, dec)
      expect(left.days).toHaveLength(1)
      expect(left.pence).toBe(150)
      expect(insights([older, newer, a, b], items, "month", now)).toMatchObject({ shops: { count: 0 }, spent: { pence: 150, unpriced: 0 } })
      const c = { ...drop([older, newer, a, b], "c"), at: on(22) }
      expect(spending([older, newer, a, b, c], items, dec)).toMatchObject({ pence: 0, days: [] })
      expect(unbought([older, newer, a, b, c], items, "eggs")).toBeNull()
    })

    it("skips purchases made after the pack was opened, and does nothing with none recorded", () => {
      expect(unbought([older, newer], items, "eggs", { openedAt: "2026-12-05" })).toMatchObject({ pence: 150, fact: { of: ["1"] } })
      expect(unbought([newer], items, "eggs", { openedAt: "2026-12-05" })).toBeNull()
      expect(unbought([newer], items, "milk")).toBeNull()
    })

    it("takes several off at once, newest first, and a later edit or delete still adds up", () => {
      const two: FactRow = { id: "u", at: on(20), facts: [unbought([older, newer, buy("3", on(9), "eggs", 1, 170, { storeId: "tesco" })], items, "eggs", { count: 2 })!.fact] }
      const rows = [older, newer, buy("3", on(9), "eggs", 1, 170, { storeId: "tesco" }), two]
      expect(spending(rows, items, dec).pence).toBe(310) // 150 + one of the two at 160
      expect(unbought(rows, items, "eggs", { count: 9 })).toMatchObject({ pence: 310, fact: { qty: 0 } })
      const all: FactRow = { id: "v", at: on(21), facts: [unbought(rows, items, "eggs", { count: 9 })!.fact] }
      expect(spending([...rows, all], items, dec)).toMatchObject({ pence: 0, days: [] })
      expect(spending([...rows, { ...all, undone: true }], items, dec).pence).toBe(310)
    })

    it("takes one with no price first, leaving the total alone", () => {
      const rows = [older, buy("3", on(3, 11), "eggs", 1, undefined, { storeId: "sains" })]
      expect(unbought(rows, items, "eggs")).toMatchObject({ pence: 0, fact: { qty: 1, pence: 150 } })
    })
  })
})
