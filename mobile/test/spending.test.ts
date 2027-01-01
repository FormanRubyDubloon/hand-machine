import { describe, expect, it } from "vitest"
import type { FactRow } from "../../prototypes/pantry-app/src/insights-model"
import { demoFacts, demoState } from "../src/data/demo"
import type { HistoryEntry } from "../src/data/state"
import { dayName, latestTrip, weeklySpend, withLocal } from "../src/logic/spending"

const { items } = demoState()
// Friday 1 January 2027, lunchtime.
const now = new Date(2027, 0, 1, 12, 44)
const bought = (pence?: number, qty = 1) => [{ kind: "bought" as const, itemId: "eggs", qty, ...(pence !== undefined ? { pence } : {}) }]
const row = (id: string, at: Date, pence?: number, qty = 1): FactRow => ({ id, at: at.toISOString(), who: "phone", facts: bought(pence, qty) })
const entry = (id: string, pence?: number, facts: HistoryEntry["facts"] = bought(pence)): HistoryEntry => ({ id, at: now.toISOString(), who: "phone", title: "Got Eggs", facts })

describe("what the phone hasn't sent yet", () => {
  const sent = [row("h1", now, 100)]
  it("counts on top of what was read", () => {
    expect(weeklySpend(withLocal(sent, { outbox: [entry("h2", 50)] }), items, now).weeks.at(-1)?.pence).toBe(150)
  })
  it("replaces an entry sent before later taps joined it, and drops one whose taps net out", () => {
    expect(weeklySpend(withLocal(sent, { outbox: [entry("h1", 300)] }), items, now).weeks.at(-1)?.pence).toBe(300)
    expect(weeklySpend(withLocal(sent, { outbox: [entry("h1", undefined, undefined)].map((e) => ({ ...e, facts: undefined })) }), items, now).any).toBe(false)
  })
  it("uses a price given after the tick went up", () => {
    expect(weeklySpend(withLocal([row("h1", now)], { outbox: [], factFixes: [{ id: "h1", facts: bought(70) }] }), items, now).weeks.at(-1)?.pence).toBe(70)
  })
  it("leaves out entries with nothing bought or used", () => {
    expect(withLocal(sent, { outbox: [{ ...entry("h3"), facts: undefined }] })).toHaveLength(1)
  })
})

describe("the chart", () => {
  const s = weeklySpend([row("a", now, 1000), row("b", new Date(2026, 11, 22, 10), 1500), row("c", new Date(2026, 11, 15, 10), 1500)], items, now)
  it("names the weeks, this one last", () => {
    expect(s.weeks).toHaveLength(8)
    expect([0, 6, 7].map(s.name)).toEqual(["Week of 9 Nov", "Last week", "This week"])
  })
  it("compares a week with the one before, when that had any spend", () => {
    expect([7, 6, 5, 0].map(s.versus)).toEqual(["£5.00 less than last week", "The same as the week before", "", ""])
  })
  it("starts every week on a Monday, across a clock change", () => {
    const spring = weeklySpend([], items, new Date(2027, 3, 14, 12))
    expect(spring.weeks.every((w) => new Date(w.start).getDay() === 1 && new Date(w.start).getHours() === 0)).toBe(true)
  })
})

describe("the newest trip", () => {
  it("is the last shop, even in an earlier month, or nothing", () => {
    expect(latestTrip([row("a", new Date(2026, 9, 3, 10), 250), row("b", new Date(2026, 10, 3, 10), 400)], items)?.pence).toBe(400)
    expect(latestTrip([], items)).toBeNull()
  })
  it("reads the demo's shops", () => {
    expect(latestTrip(demoFacts(now), items)).toMatchObject({ storeId: "tesco", pence: 940 })
  })
})

it("names days", () => {
  expect([new Date(2027, 0, 1, 8), new Date(2026, 11, 31, 23), new Date(2026, 11, 28, 9)].map((d) => dayName(d.toISOString(), now))).toEqual(["Today", "Yesterday", "Monday 28 December"])
})
