// Subheadings in a recipe's ingredients and method (1 January 2027): kept apart from the ingredients and steps, and
// unchanged by a trip to Supabase and back.
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { SharedRecipe } from "../../shared/src/pantry"
import { recipeRows, toRecipe, type RecipeRow } from "../../shared/src/rows"
import { byHeading, methodLines, readMethod } from "../../shared/src/subheadings"
import { createHandler } from "../src/server"
import { fixture } from "./fixture"
import { memoryBackend } from "./memory-backend"

const remote = vi.hoisted(() => ({ rows: {} as Record<string, unknown>, written: [] as unknown[] }))
vi.mock("../../shared/src/pantry-remote", async () => {
  const { toRecipe } = await import("../../shared/src/rows")
  return { toRecipe, fetchRecipeRows: async () => remote.rows, writeRecipes: async (r: unknown[]) => void remote.written.push(...r), deleteRecipes: async () => {} }
})
const { recipeFingerprint, syncRecipes } = await import("../../pantry-app/src/sync")

const ing = (text: string, group?: string | null) => ({ text, itemId: "", need: 1, buy: 1, ...(group === undefined ? {} : { group }) })
const meatballs: SharedRecipe = {
  id: "meatballs", name: "Meatballs", minutes: 45, serves: 4, wantToCook: false, addedAt: "2027-01-01T10:00:00.000Z",
  ingredients: [ing("500 g beef mince", "Meatballs"), ing("300 g yoghurt", "Sauce"), ing("pinch of salt", "Sauce"), ing("250 g couscous", "To serve")],
  method: ["Heat the oven.", "Bake.", "Blend.", "Fluff."],
  methodGroups: ["Meatballs", "Meatballs", "Sauce", "To serve"],
}
const lines = ["# Meatballs", "Heat the oven.", "Bake.", "# Sauce", "Blend.", "# To serve", "Fluff."]

/** What Supabase would hand back after a save. */
const stored = (r: SharedRecipe, before: Record<string, RecipeRow> = {}): RecipeRow => {
  const { rows, lines: recipe_ingredients } = recipeRows([r], before, new Set())
  return { ...rows[0], recipe_ingredients } as unknown as RecipeRow
}

describe("a method with subheadings", () => {
  it("reads and writes them as # lines, and never as steps", () => {
    expect(methodLines(meatballs)).toEqual(lines)
    expect(readMethod(lines)).toEqual({ method: meatballs.method, methodGroups: meatballs.methodGroups })
  })

  it("leaves a method with none as it was", () => {
    expect(readMethod(["Slice", "Toss"])).toEqual({ method: ["Slice", "Toss"] })
    expect(methodLines({ method: ["Slice", "Toss"] })).toEqual(["Slice", "Toss"])
  })

  it("keeps steps that come before the first subheading, or after the last part ends", () => {
    const some = { method: ["a", "b", "c"], methodGroups: [null, "Sauce", null] }
    expect(methodLines(some)).toEqual(["a", "# Sauce", "b", "#", "c"])
    expect(readMethod(methodLines(some))).toEqual(some)
  })

  it("drops a subheading with no steps", () => {
    expect(readMethod(["Slice", "# Sauce"])).toEqual({ method: ["Slice"] })
  })
})

it("splits a list where the subheading changes", () => {
  expect(byHeading(meatballs.ingredients, (g) => g.group).map((p) => [p.heading, p.rows.length])).toEqual([["Meatballs", 1], ["Sauce", 2], ["To serve", 1]])
  expect(byHeading([ing("a"), ing("b", null)], (g) => g.group)).toHaveLength(1)
})

describe("saving", () => {
  it("comes back from Supabase the same", () => {
    const back = toRecipe(stored(meatballs))
    expect(back.ingredients.map((g) => g.group)).toEqual(["Meatballs", "Sauce", "Sauce", "To serve"])
    expect(back).toMatchObject({ method: meatballs.method, methodGroups: meatballs.methodGroups })
    expect(recipeFingerprint(back)).toBe(recipeFingerprint(meatballs))
  })

  it("keeps the stored subheadings when a copy from before doesn't say, and clears them when it says none", () => {
    const before = { meatballs: stored(meatballs) }
    const groups = (r: SharedRecipe) => stored(r, before).recipe_ingredients.map((g) => g.group_name)
    expect(groups({ ...meatballs, ingredients: [ing("500 g beef mince"), ing("300 g yoghurt"), ing("lemon")] })).toEqual(["Meatballs", "Sauce", "Sauce"])
    expect(groups({ ...meatballs, ingredients: [ing("500 g beef mince", null), ing("300 g yoghurt", null)] })).toEqual([null, null])
  })

  it("an app updated from before takes them at its next sync, without sending anything", async () => {
    remote.rows = { meatballs: stored(meatballs) }
    // What the older app saved: no groups, and the # lines as if they were steps.
    const old: SharedRecipe = { ...meatballs, methodGroups: undefined, method: lines, ingredients: meatballs.ingredients.map(({ group: _, ...g }) => g) }
    const done = await syncRecipes([old], [old], new Set())
    expect(remote.written).toEqual([])
    expect(done.recipes[0]).toMatchObject({ method: meatballs.method, methodGroups: meatballs.methodGroups })
  })
})

describe("Claude", () => {
  let mem: ReturnType<typeof memoryBackend>
  let call: (name: string, args: Record<string, unknown>) => Promise<string>
  beforeEach(() => {
    mem = memoryBackend(fixture())
    const handle = createHandler({
      supabaseUrl: "https://example.supabase.co",
      baseUrl: "https://example.supabase.co/functions/v1/mcp",
      clientFor: async () => ({}) as never,
      backendFor: () => mem.backend,
      now: () => new Date("2027-01-01T12:00:00Z"),
    })
    call = async (name, args) => {
      const res = await handle(new Request("https://x/functions/v1/mcp", {
        method: "POST",
        headers: { Authorization: "Bearer good", "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      }))
      return (await res.json()).result.content[0].text as string
    }
  })

  const save = () => call("save_recipe", {
    name: "Meatballs", serves: 4, method: lines,
    ingredients: [{ text: "500 g beef mince", group: "Meatballs" }, { text: "300 g yoghurt", group: "Sauce" }, { text: "Bread" }],
  })

  it("saves and reads them, and counts only ingredients and steps", async () => {
    await save()
    const r = mem.state.recipes.find((x) => x.id === "meatballs")!
    expect(r.ingredients.map((g) => [g.text, g.group])).toEqual([["500 g beef mince", "Meatballs"], ["300 g yoghurt", "Sauce"], ["Bread", null]])
    expect(r).toMatchObject({ method: meatballs.method, methodGroups: meatballs.methodGroups })
    const text = await call("get_recipe", { recipe: "meatballs" })
    expect(text).toContain("Short of 3.")
    expect(text).toContain("# Meatballs\n- 500 g beef mince")
    expect(text).toContain("2. Bake.\n# Sauce\n3. Blend.\n# To serve\n4. Fluff.")
  })

  it("leaves the method's alone when only something else changes, and replaces them with the method", async () => {
    await save()
    const now = () => mem.state.recipes.find((x) => x.id === "meatballs")!
    await call("update_recipe", { recipe: "meatballs", confirmed: true, changes: { serves: 2 } })
    expect(now().methodGroups).toEqual(meatballs.methodGroups)
    await call("update_recipe", { recipe: "meatballs", confirmed: true, changes: { method: ["Cook."] } })
    expect(now().method).toEqual(["Cook."])
    expect(now().methodGroups).toBeUndefined()
  })

  const edit = (changes: unknown) => call("update_recipe", { recipe: "meatballs", confirmed: true, changes })
  const lineUp = () => mem.state.recipes.find((x) => x.id === "meatballs")!.ingredients
  const saveLinked = () => call("save_recipe", {
    name: "Meatballs", serves: 4, method: lines,
    ingredients: [
      { text: "4 eggs", item: "eggs", need: 4, buy: 4, group: "Meatballs" },
      { text: "1 lemon", partial: true, group: "Meatballs" },
      { text: "300 g yoghurt", optional: true, uses: 300, group: "Sauce" },
      { text: "1 lemon", group: "Sauce" },
    ],
  })

  it("adds, renames, moves and removes the ingredients' subheadings and changes nothing else about them", async () => {
    await saveLinked()
    const plain = () => lineUp().map(({ group: _, ...g }) => g)
    const before = plain()
    await edit({ ingredient_subheadings: [{ heading: "Balls", first: "1 lemon" }, { heading: "Dip", first: "1 lemon" }] })
    expect(lineUp().map((g) => g.group)).toEqual([null, "Balls", "Balls", "Dip"])
    await edit({ ingredient_subheadings: [] })
    expect(lineUp().map((g) => g.group)).toEqual([null, null, null, null])
    expect(plain()).toEqual(before)
  })

  it("refuses a subheading over an ingredient that isn't there, or out of order", async () => {
    await saveLinked()
    expect(await edit({ ingredient_subheadings: [{ heading: "Dip", first: "yoghurt" }] })).toContain("no ingredient has that wording")
    expect(await edit({ ingredient_subheadings: [{ heading: "Dip", first: "300 g yoghurt" }, { heading: "Balls", first: "4 eggs" }] })).toContain("after the subheading before it")
    expect(lineUp()[0].group).toBe("Meatballs")
  })

  it("keeps an unchanged line's settings when the list is sent again without them", async () => {
    await saveLinked()
    const [eggs, lemon, yoghurt] = lineUp()
    await edit({ ingredients: [{ text: "300 g yoghurt", optional: false }, { text: "4 eggs" }, { text: "1 lemon" }, { text: "2 limes" }] })
    const now = lineUp()
    expect(now[0]).toMatchObject({ uses: yoghurt.uses, optional: undefined })
    expect(now[1]).toMatchObject({ itemId: "eggs", need: eggs.need, buy: eggs.buy })
    expect(now[2].partial).toBe(lemon.partial)
    expect(now[3]).toMatchObject({ itemId: "", need: 1 })
    await edit({ ingredients: [{ text: "4 eggs", item: "" }] })
    expect(lineUp()[0]).toMatchObject({ itemId: "", need: 4 })
  })

  it("shows Claude the settings it would have to send back", async () => {
    await saveLinked()
    const text = await call("get_recipe", { recipe: "meatballs" })
    expect(text).toContain("- 4 eggs [need: 4, buy: 4] →")
    expect(text).toContain("- 1 lemon [partial]")
    expect(text).toContain("- 300 g yoghurt [uses: 300]")
  })
})
