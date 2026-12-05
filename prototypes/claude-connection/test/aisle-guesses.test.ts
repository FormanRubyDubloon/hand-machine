// Claude and the aisle guesses (5 Dec 2026): it reads the same guesses the apps show, with the same reasons, and
// saves them only once the user agrees, in one History entry.
import { describe, expect, it } from "vitest"
import { createHandler } from "../src/server"
import type { PantryData } from "../src/backend"
import type { SharedItem } from "../../shared/src/pantry"
import { fixture } from "./fixture"
import { memoryBackend } from "./memory-backend"

const NOW = new Date("2026-11-15T12:00:00Z")

const tin = (id: string, name: string, aisle?: number | string): SharedItem => ({
  id, name, type: "counted", target: 0, inStock: 1, categoryId: "tins-and-jars", tagIds: ["tins-and-jars"], where: [],
  ...(aisle !== undefined ? { aisleAt: { tesco: aisle } } : {}),
})

/** Three tins in aisle 6 at Tesco, and two with no aisle there: baked beans (on the list) and coconut milk. */
function pantry(): PantryData {
  const p = fixture()
  for (const i of [
    tin("tuna", "Tuna", 6), tin("sweetcorn", "Sweetcorn", 6), tin("chickpeas", "Chickpeas", 6),
    { ...tin("baked-beans", "Baked beans"), target: 2, inStock: 0 },
    tin("coconut-milk", "Coconut milk"),
  ]) p.items[i.id] = i
  // Chopped tomatoes are tinned too, but already placed somewhere else.
  p.items["chopped-tomatoes"] = { ...p.items["chopped-tomatoes"], aisleAt: { tesco: 9 } }
  p.stores.push({ id: "grocer", name: "Greengrocer", aisles: {}, noAisleNumbers: true, sells: [] })
  return p
}

function setup(seed = pantry()) {
  const mem = memoryBackend(seed)
  const handle = createHandler({
    supabaseUrl: "https://example.supabase.co",
    baseUrl: "https://example.supabase.co/functions/v1/mcp",
    clientFor: async () => ({}) as never,
    backendFor: () => mem.backend,
    now: () => NOW,
  })
  let id = 0
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const res = await handle(new Request("https://x/functions/v1/mcp", {
      method: "POST",
      headers: { Authorization: "Bearer good", "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name, arguments: args } }),
    }))
    const r = await res.json()
    return { text: r.result.content[0].text as string, isError: !!r.result.isError }
  }
  return { mem, call }
}

describe("get_aisle_guesses", () => {
  it("lists each store's guesses with the apps' reason, and skips stores with no aisle numbers", async () => {
    const { call } = setup()
    const r = await call("get_aisle_guesses")
    expect(r.isError).toBe(false)
    expect(r.text).toContain("Tesco Express [id: tesco], 2 guesses:")
    expect(r.text).toContain("- Baked beans [id: baked-beans] → Aisle 6 · 3 of your 4 Tins & jars items are in aisle 6")
    expect(r.text).toContain("- Coconut milk [id: coconut-milk] → Aisle 6")
    expect(r.text).not.toContain("Greengrocer")
    expect(r.text).not.toContain("Chopped tomatoes")
  })

  it("says why there's nothing for one store", async () => {
    const { call } = setup()
    expect((await call("get_aisle_guesses", { store: "Greengrocer" })).text).toContain("has no aisle numbers")
    const bare = setup(fixture())
    expect((await bare.call("get_aisle_guesses", { store: "tesco" })).text).toContain("No guesses for Tesco Express")
  })
})

describe("guesses in other tools", () => {
  it("search_pantry gives the guess, marked as not saved", async () => {
    const { call } = setup()
    const r = await call("search_pantry", { query: "coconut" })
    expect(r.text).toContain("aisle guesses (not saved): Tesco Express aisle 6")
    expect((await call("search_pantry", { query: "tuna" })).text).not.toContain("aisle guesses")
  })

  it("the shopping list keeps a guessed item under No aisle, with its guess", async () => {
    const { call } = setup()
    const r = await call("get_shopping_list", { store: "tesco" })
    expect(r.text).toMatch(/No aisle:\n(- .*\n)*- 2 baked beans \[id: baked-beans\].* · guess: aisle 6 \(not saved\)/)
    expect(r.text).not.toContain("Aisle 6:")
  })
})

describe("accept_aisle_guesses", () => {
  it("asks first, then saves them in one History entry", async () => {
    const { mem, call } = setup()
    const guesses = [{ item: "baked-beans", store: "tesco" }, { item: "Coconut milk", store: "Tesco Express" }]
    const no = await call("accept_aisle_guesses", { guesses })
    expect(no.isError).toBe(true)
    expect(no.text).toContain("Not done")
    expect(mem.state.items["baked-beans"].aisleAt).toBeUndefined()

    const r = await call("accept_aisle_guesses", { guesses, confirmed: true })
    expect(r.isError).toBe(false)
    expect(r.text).toContain("Saved 2 aisles")
    expect(mem.state.items["baked-beans"].aisleAt).toEqual({ tesco: 6 })
    expect(mem.state.items["coconut-milk"].aisleAt).toEqual({ tesco: 6 })
    expect(mem.history).toHaveLength(1)
    expect(mem.history[0]).toMatchObject({ who: "claude", item_ids: ["baked-beans", "coconut-milk"] })
    // Undo puts them back with no aisle.
    expect(mem.history[0].undo?.items["baked-beans"]?.aisleAt).toBeUndefined()
    expect((await call("get_aisle_guesses")).text).toContain("No aisle guesses")
  })

  it("changes nothing when one of them has no guess", async () => {
    const { mem, call } = setup()
    const r = await call("accept_aisle_guesses", { guesses: [{ item: "baked-beans", store: "tesco" }, { item: "tuna", store: "tesco" }], confirmed: true })
    expect(r.isError).toBe(true)
    expect(r.text).toContain("already has an aisle")
    expect(mem.state.items["baked-beans"].aisleAt).toBeUndefined()
    expect(mem.history).toHaveLength(0)
  })
})
