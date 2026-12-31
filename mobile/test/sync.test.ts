import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Item, PhoneState } from "../src/data/state"
import { emptyState } from "../src/data/state"

// Supabase as a plain object: what it holds, and what got written.
const db = vi.hoisted(() => ({ items: {} as Record<string, unknown>, written: [] as unknown[], history: [] as unknown[], facts: [] as unknown[] }))

vi.mock("../../prototypes/shared/src/pantry-remote", () => ({
  fetchRemote: async () => ({ items: JSON.parse(JSON.stringify(db.items)), categories: new Set(["dairy"]) }),
  writeRemote: async (push: Item[]) => {
    db.written.push(...push)
    return Object.fromEntries(push.map((i) => [i.id, i]))
  },
  writeHistory: async (rows: unknown[]) => void db.history.push(...rows),
  writeFacts: async (id: string, facts: unknown) => void db.facts.push({ id, facts }),
}))
vi.mock("../../prototypes/pantry-app/src/sync", () => ({
  syncCategories: async (local: unknown[]) => ({ categories: local, remove: [], pushed: 0, pulled: 0 }),
  syncStores: async (local: unknown[]) => ({ stores: local, pushed: 0, pulled: 0 }),
  syncRecipes: async (local: unknown[]) => ({ recipes: local, pushed: 0, pulled: 0 }),
}))

const { applySync, pendingCount, runSync } = await import("../src/data/sync")

const egg = (over: Partial<Item> = {}): Item => ({ id: "eggs", name: "Eggs", type: "counted", target: 6, inStock: 4, categoryId: "dairy", where: [], ...over })
const phone = (over: Partial<PhoneState>): PhoneState => ({ ...emptyState(), owner: { id: "u", email: "a@b.c" }, ...over })

beforeEach(() => {
  db.items = {}
  db.written = []
  db.history = []
  db.facts = []
})

describe("sync", () => {
  it("first sync takes the pantry from Supabase", async () => {
    db.items = { eggs: egg() }
    const s = phone({})
    const after = applySync(s, s, await runSync(s))
    expect(after.items.eggs.inStock).toBe(4)
    expect(after.synced?.items.eggs).toBeTruthy()
    expect(pendingCount(after)).toBe(0)
  })

  it("sends a change made on the phone, and its History entry", async () => {
    db.items = { eggs: egg() }
    const s = phone({ items: { eggs: egg({ inStock: 5 }) }, synced: { items: { eggs: egg() }, categories: [], stores: [], recipes: [] }, outbox: [{ id: "h1", at: new Date().toISOString(), who: "phone", title: "Got eggs" }] })
    expect(pendingCount(s)).toBe(1)
    const after = applySync(s, s, await runSync(s))
    expect(db.written).toHaveLength(1)
    expect(db.history).toHaveLength(1)
    expect(after.outbox).toEqual([])
    expect(pendingCount(after)).toBe(0)
  })

  it("keeps a History entry that a later tap joined while the sync ran, so its spend isn't lost", async () => {
    db.items = { eggs: egg() }
    const got = (qty: number) => ({ id: "h1", at: new Date().toISOString(), who: "phone" as const, title: "Got eggs", key: "shop:eggs", facts: [{ kind: "bought" as const, itemId: "eggs", qty, pence: qty * 50 }] })
    const s = phone({ items: { eggs: egg({ inStock: 5 }) }, outbox: [got(1)] })
    const outcome = await runSync(s)
    const later = { ...s, items: { eggs: egg({ inStock: 6 }) }, outbox: [got(2)] }
    const after = applySync(later, s, outcome)
    expect(after.outbox.map((h) => h.facts)).toEqual([got(2).facts])
    expect(applySync(after, after, await runSync(after)).outbox).toEqual([])
  })

  it("sends a price given after its tick had synced once, as that entry's facts alone", async () => {
    db.items = { eggs: egg() }
    const fix = { id: "h1", facts: [{ kind: "bought" as const, itemId: "eggs", qty: 2, pence: 60 }] }
    const s = phone({ items: { eggs: egg() }, factFixes: [fix] })
    const outcome = await runSync(s)
    expect(db.facts).toEqual([fix])
    expect(db.history).toEqual([])
    expect(applySync(s, s, outcome).factFixes).toEqual([])
    // Changed again (Undo) while it was sending: that one still goes.
    const undone = { id: "h1", facts: [{ kind: "bought" as const, itemId: "eggs", qty: 2 }] }
    expect(applySync({ ...s, factFixes: [undone] }, s, outcome).factFixes).toEqual([undone])
  })

  // 31 Dec 2026: butter ticked and taken back stayed in Spending. The row is sent twice under one id, and Supabase
  // keeps a column the second one leaves out.
  it("clears the spend of a tick taken back while the sync ran", async () => {
    db.items = { eggs: egg() }
    const entry = { id: "h1", at: new Date().toISOString(), who: "phone" as const, key: "shop:eggs" }
    const got = { ...entry, title: "Got eggs", facts: [{ kind: "bought" as const, itemId: "eggs", qty: 1, pence: 50 }] }
    const s = phone({ items: { eggs: egg({ inStock: 5 }) }, outbox: [got] })
    const outcome = await runSync(s)
    const back = { ...s, items: { eggs: egg() }, outbox: [{ ...entry, title: "Took eggs off what you got", facts: undefined }] }
    const after = applySync(back, s, outcome)
    await runSync(after)
    const row = (db.history as Record<string, unknown>[]).reduce((a, r) => ({ ...a, ...r }), {})
    expect(row).toMatchObject({ id: "h1", title: "Took eggs off what you got", facts: null })
  })

  it("a clash waits: the phone keeps its value, nothing is sent, and the next sync still asks", async () => {
    db.items = { eggs: egg({ inStock: 2 }) }
    const s = phone({ items: { eggs: egg({ inStock: 5 }) }, synced: { items: { eggs: egg() }, categories: [], stores: [], recipes: [] } })
    const after = applySync(s, s, await runSync(s))
    expect(after.conflicts.map((c) => c.itemId)).toEqual(["eggs"])
    expect(after.items.eggs.inStock).toBe(5)
    expect(db.written).toEqual([])
    const again = applySync(after, after, await runSync(after))
    expect(again.conflicts).toHaveLength(1)
  })

  it("keeps a change made while the sync was running", async () => {
    db.items = { eggs: egg({ notes: "Free range" }) }
    const s = phone({ items: { eggs: egg() }, synced: { items: { eggs: egg() }, categories: [], stores: [], recipes: [] } })
    const outcome = await runSync(s)
    const meanwhile = { ...s, items: { eggs: egg({ inStock: 3 }) } }
    const after = applySync(meanwhile, s, outcome)
    expect(after.items.eggs.inStock).toBe(3)
    // …without losing what came in from elsewhere.
    expect(after.items.eggs.notes).toBe("Free range")
    // It differs from what Supabase now has, so it goes next time.
    expect(pendingCount(after)).toBe(1)
  })

  it("an item deleted elsewhere goes from the phone too, list and all", async () => {
    const salmon = egg({ id: "salmon-fillets", name: "Salmon fillets", inStock: 2 })
    db.items = { eggs: egg() }
    const s = phone({ items: { eggs: egg(), "salmon-fillets": salmon }, synced: { items: { eggs: egg(), "salmon-fillets": salmon }, categories: [], stores: [], recipes: [] } })
    const after = applySync(s, s, await runSync(s))
    expect(after.items["salmon-fillets"]).toBeUndefined()
    expect(after.synced?.items["salmon-fillets"]).toBeUndefined()
    expect(db.written).toEqual([])
    // And it stays gone on the next sync.
    const again = applySync(after, after, await runSync(after))
    expect(again.items["salmon-fillets"]).toBeUndefined()
  })
})
