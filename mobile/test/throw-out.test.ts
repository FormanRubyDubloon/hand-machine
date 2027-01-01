// Throw out on the phone's Home (1 Jan 2027, Isaac). Which units are past their date is tested with the web's.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { factsOf, unitsOf, type Item } from "../../prototypes/pantry-app/src/model"
import { emptyState, type HistoryEntry, type PhoneState } from "../src/data/state"
import { throwOut, undoThrowOut } from "../src/logic/throw-out"

const spinach: Item = { id: "spinach", name: "Spinach", type: "counted", unit: ["bag", "bags"], target: 0, inStock: 3, uses: 4, price: 150, useBy: ["2026-12-30", "2026-12-31", "2027-01-05"], categoryId: "", where: [] }
const start = (i = spinach): PhoneState => ({ ...emptyState(), items: { spinach: i } })
const entry = (after: PhoneState): HistoryEntry => ({ id: "h1", at: "2027-01-01T12:00:00Z", who: "phone", title: "Threw out 2 bags of spinach", facts: factsOf({ spinach }, after.items, { as: "threw" }) })

beforeEach(() => void vi.useFakeTimers({ now: new Date("2027-01-01T12:00:00") }))
afterEach(() => void vi.useRealTimers())

describe("throw out", () => {
  it("takes only what's past its date, as thrown out and not used", () => {
    const s = throwOut(start(), "spinach")
    expect(s.items.spinach).toMatchObject({ inStock: 1, useBy: ["2027-01-05"], uses: 4 })
    expect(entry(s).facts).toMatchObject([{ kind: "threw", qty: 2, pence: 300 }])
  })

  it("Undo before it syncs puts them back and stops it counting", () => {
    const thrown = throwOut(start(), "spinach")
    const s = undoThrowOut({ ...thrown, outbox: [entry(thrown)] }, spinach, "h1")
    expect(s.items.spinach).toMatchObject({ inStock: 3, useBy: spinach.useBy })
    expect(s.outbox[0].facts).toBeUndefined()
    expect(s.factFixes).toBeUndefined()
  })

  it("Undo after it has synced sends its facts again as none", () => {
    expect(undoThrowOut(throwOut(start(), "spinach"), spinach, "h1").factFixes).toEqual([{ id: "h1", facts: [] }])
  })

  it("Undo keeps a change made in between, and an open pack running low", () => {
    const milk: Item = { ...spinach, type: "bulk", inStock: 2, open: 1, openedAt: ["2026-12-28"], openLow: true, useBy: ["2026-12-30", "2027-01-05"] }
    const thrown = throwOut(start(milk), "spinach")
    expect(thrown.items.spinach).toMatchObject({ inStock: 1, open: 0 })
    const s = undoThrowOut({ ...thrown, items: { spinach: { ...thrown.items.spinach, notes: "Organic" } } }, milk, undefined)
    expect(s.items.spinach).toMatchObject({ inStock: 2, open: 1, openedAt: ["2026-12-28"], openLow: true, notes: "Organic" })
    expect(unitsOf(s.items.spinach).map((u) => u.useBy)).toEqual(milk.useBy)
  })
})
