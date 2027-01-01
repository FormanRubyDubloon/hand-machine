// The words and sizes of an item's stock rules, shared by the web's item panel and the phone's item page (1 Jan 2027).
// Kept free of React, browser globals and `@/` imports, as the phone uses it directly.
import { isBulk, measureText, unitNames, type Item } from "./model"

/** "bag" → "bags", "loaf" → "loaves", "box" → "boxes". */
export function pluralise(word: string) {
  if (!word) return word
  if (/(s|x|ch|sh)$/.test(word)) return `${word}es`
  if (/f$/.test(word)) return word.replace(/f$/, "ves")
  if (/[^aeiou]y$/.test(word)) return word.replace(/y$/, "ies")
  return `${word}s`
}

/** "Bag " → ["bag", "bags"]. Blank is no unit: the item itself is counted ("3 eggs"). */
export function unitFrom(text: string): [string, string] | undefined {
  const one = text.trim().toLowerCase()
  return one ? [one, pluralise(one)] : undefined
}

/** "350 g", "1.5 kg", "500ml" → a pack size. Anything else is null. */
export function parseSize(text: string): NonNullable<Item["packSize"]> | null {
  const m = text.trim().toLowerCase().match(/^(\d+(?:[.,]\d+)?)\s*(g|kg|ml|l|litres?)$/)
  if (!m) return null
  const n = parseFloat(m[1].replace(",", "."))
  const big = m[2] === "kg" || m[2].startsWith("l")
  return { amount: Math.round(big ? n * 1000 : n), measure: m[2] === "g" || m[2] === "kg" ? "g" : "ml" }
}

export const sizeText = (i: Item) => (i.packSize ? measureText(i.packSize.amount, i.packSize.measure) : "")

/** What Counted or Bulk means, for the one chosen. `adding`: in the add form, before there are any packs. */
export function typeExplain(i: Item, adding = false) {
  const [one, many] = unitNames(i)
  if (!isBulk(i)) return "Used up in one go, like tins or eggs. You count how many you have."
  return adding
    ? `Used a bit at a time, like flour or rice. New ${many} start full. Open ones don't count towards your minimum.`
    : `Used a bit at a time, like flour or rice. Each ${one} is full or open, and only full ones count towards your minimum.`
}
