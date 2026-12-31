// Typing a price: the decimal point is put in for you, on the web and the phone (31 Dec 2026).
import { describe, expect, it } from "vitest"
import { tidyPrice, typePrice } from "../../prototypes/shared/src/price-entry"

/** Types keys at the end of the field, one at a time; "<" is delete. Gives what it showed after each. */
const type = (keys: string, start = "") => {
  let shown = start
  return [...keys].map((k) => (shown = typePrice(shown, k === "<" ? shown.slice(0, -1) : shown + k)))
}
const typed = (keys: string, start = "") => type(keys, start).at(-1)

describe("typing a price", () => {
  it("fills in from the right as pence", () => {
    expect(type("50")).toEqual(["0.05", "0.50"])
    expect(type("100")).toEqual(["0.01", "0.10", "1.00"])
    expect(typed("1234")).toBe("12.34")
  })
  it("shifts back on delete, and ends empty, not 0.00", () => {
    expect(type("<<<", "1.20")).toEqual(["0.12", "0.01", ""])
    expect(typed("0")).toBe("")
    expect(typePrice("1.20", "")).toBe("")
  })
  it("carries on from a price that's there", () => expect(type("<<<135", "1.20").at(-1)).toBe("1.35"))
  it("takes a point typed by hand", () => {
    expect(["1.50", "0.50", ".50", "12.50", "100.00", "1,50"].map((k) => typed(k))).toEqual(["1.50", "0.50", "0.50", "12.50", "100.00", "1.50"])
    expect(type("1.5")).toEqual(["0.01", "1.", "1.5"])
    expect(["1.5", "2.", "0.", "1.50", ""].map(tidyPrice)).toEqual(["1.50", "2.00", "", "1.50", ""])
  })
  it("ignores a point after a whole price, a second point, and letters", () => {
    expect(typed(".", "1.20")).toBe("1.20")
    expect(typed("1..5")).toBe("1.5")
    expect(typed("a", "1.20")).toBe("1.20")
  })
  it("takes a pasted price", () => {
    expect(["1.50", "£1.50", "1.5", "£2", " £1.50 ", "1,50", "£1,234.50"].map((p) => typePrice("", p))).toEqual(["1.50", "1.50", "1.50", "2.00", "1.50", "1.50", "1234.50"])
    expect(typePrice("3.20", "£1.50")).toBe("1.50")
    expect(typePrice("", "abc")).toBe("")
  })
  it("starts again when what's there is selected and typed over", () => expect(typePrice("1.20", "5")).toBe("0.05"))
  it("stops at £9,999.99, but can still delete from more", () => {
    expect(typed("1234567")).toBe("1234.56")
    expect(typed("<", "123456.78")).toBe("12345.67")
  })
})
