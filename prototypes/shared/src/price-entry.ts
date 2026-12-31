// Typing a price (Isaac, 31 Dec 2026), on the web and the phone. The decimal point is put in for you: digits fill in
// from the right as pence, so 50 is 0.50 and 100 is 1.00, and deleting shifts them back. An empty field stays empty
// (no price), never 0.00. Pure, so it's tested (mobile/test/price-entry.test.ts).

const text = (pence: number) => (pence > 0 ? (pence / 100).toFixed(2) : "")
/** £9,999.99: a digit typed past this is ignored. */
const MAX_DIGITS = 6
/** Pounds with a decimal point typed by hand, still waiting for its pence: "1." or "1.5". */
const HALF_TYPED = /^\d+\.\d?$/

/** Whether `next` is `before` with one character typed or deleted, rather than a paste. */
function oneKey(before: string, next: string) {
  const [short, long] = before.length < next.length ? [before, next] : [next, before]
  if (long.length - short.length !== 1) return false
  let i = 0
  while (i < short.length && short[i] === long[i]) i++
  return short.slice(i) === long.slice(i + 1)
}

/**
 * What a price field should show after a change: `before` is what it showed, `next` what the change made it.
 * Someone who types the point themselves still gets what they meant ("1.5" is £1.50), and so does a pasted price
 * ("£1.50", "1,50", "£2").
 */
export function typePrice(before: string, next: string): string {
  let t = next.replace(/\s/g, "")
  // A comma is a decimal comma ("1,50") unless it's marking thousands ("1,234.50", "1,234").
  t = t.includes(".") || /,\d{3}/.test(t) ? t.replace(/,/g, "") : t.replace(",", ".")

  if (oneKey(before, next)) {
    // The point, typed after the pounds: the pence so far were pounds. Ignored once there's a whole price.
    if (t === `${before}.`) return !before ? "0." : HALF_TYPED.test(before) || Number(before) >= 1 ? before : `${Math.round(Number(before) * 100)}.`
    if (HALF_TYPED.test(before) && /^\d+\.\d{0,2}$/.test(t)) return t
  } else {
    const pasted = t.match(/^(£?)(\d*)(?:\.(\d{0,2}))?$/)
    if (pasted && (pasted[1] || t.includes("."))) return text(Number(pasted[2]) * 100 + Number((pasted[3] ?? "").padEnd(2, "0")))
  }

  const digits = t.replace(/\D/g, "").replace(/^0+/, "")
  if (digits.length > MAX_DIGITS && next.length > before.length) return before
  return text(Number(digits))
}

/** The field as it's left: a half-typed "1.5" becomes "1.50". */
export const tidyPrice = (shown: string) => (HALF_TYPED.test(shown) ? text(Math.round(Number(shown) * 100)) : shown)
