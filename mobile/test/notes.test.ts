// Markdown in a recipe's notes: what the recipe page is given to draw.
import { expect, test } from "vitest"
import { readNotes, safeAddress } from "../src/logic/notes"

const types = (s: string) => readNotes(s).blocks.map((b) => b.type)
const inline = (s: string) => (readNotes(s).blocks[0] as { children: { type: string; value?: string }[] }).children

test("headings, lists and quotes are found", () => {
  expect(types("# Next time\nUse **less** salt\n\n- one\n- two\n\n> Dad's version")).toEqual(["heading", "paragraph", "list", "blockquote"])
  expect(inline("Use **less** and *more*").map((n) => n.type)).toEqual(["text", "strong", "text", "emphasis"])
})

test("plain notes keep their line breaks and their words", () => {
  expect(inline("Good with rice.\nFreezes well.").map((n) => n.value ?? n.type)).toEqual(["Good with rice.", "break", "Freezes well."])
  expect(inline("~20 min, then ~10 more")).toMatchObject([{ type: "text", value: "~20 min, then ~10 more" }])
})

test("a named link finds its address, which isn't drawn as text", () => {
  const { blocks, addresses } = readNotes("See [this][a].\n\n[a]: https://example.com/a")
  expect(blocks).toHaveLength(1)
  expect(addresses).toEqual({ a: "https://example.com/a" })
})

test("only web and email addresses open", () => {
  expect(safeAddress("https://example.com")).toBe("https://example.com")
  expect(safeAddress("mailto:a@example.com")).toBe("mailto:a@example.com")
  expect(safeAddress("javascript:alert(1)")).toBeUndefined()
  expect(safeAddress("tel:123")).toBeUndefined()
})
