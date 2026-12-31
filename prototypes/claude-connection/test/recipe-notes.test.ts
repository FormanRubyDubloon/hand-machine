// Markdown in a recipe's notes (the web app's recipe page and side panel).
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"
import { NotesText, RecipeNotes } from "../../pantry-app/src/recipe-notes"

const html = (notes: string) => renderToStaticMarkup(createElement(NotesText, null, notes)).replace(/ class="[^"]*"/g, "")

test("bold, italic, headings and lists are formatted", () => {
  expect(html("# Next time\n\nUse **less** salt and *more* lime\n\n- one\n- two")).toMatch(
    /<h3>Next time<\/h3>\s*<p>Use <strong>less<\/strong> salt and <em>more<\/em> lime<\/p>\s*<ul>\s*<li>one<\/li>\s*<li>two<\/li>\s*<\/ul>/,
  )
})

test("plain notes keep their line breaks and their words", () => {
  expect(html("Good with rice.\nFreezes well.\n\nServes 4 at a push.")).toMatch(/<p>Good with rice\.<br\/>\s*Freezes well\.<\/p>\s*<p>Serves 4 at a push\.<\/p>/)
  expect(html("~20 min, then ~10 more. 180°C & 2 * 3 tins")).toContain("<p>~20 min, then ~10 more. 180°C &amp; 2 * 3 tins</p>")
})

test("links open in a new tab, and a bare address becomes one", () => {
  expect(html("[Recipe](https://example.com/a)")).toContain('<a href="https://example.com/a" target="_blank" rel="noreferrer">Recipe</a>')
  expect(html("See https://example.com/a")).toContain('href="https://example.com/a"')
})

test("a note can't run code or load an image", () => {
  const out = html('<img src=x onerror=alert(1)>\n\n[bad](javascript:alert(1))\n\n![Pan](https://example.com/p.jpg)')
  expect(out).not.toContain("<img")
  expect(out).not.toContain("javascript:")
  expect(out).toContain(">Pan</a>")
})

test("no notes, no box", () => {
  expect(renderToStaticMarkup(createElement(RecipeNotes, { notes: " \n" }))).toBe("")
})
