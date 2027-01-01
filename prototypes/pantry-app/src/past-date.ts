// Units past their use-by date, for Throw out on Home (1 Jan 2027, Isaac). Past means the date was yesterday or
// earlier: something dated today can still be used.
import { todayIso, unitsOf, withUnits, type Item, type Unit } from "./model"

const isPast = (u: Unit) => !!u.useBy && u.useBy < todayIso()

/** How many of the item's units are past their date. */
export const pastCount = (i: Item) => unitsOf(i).filter(isPast).length

/** The item without them; units still in date, or with no date, stay. */
export const withoutPast = (i: Item) => withUnits(i, unitsOf(i).filter((u) => !isPast(u)))
