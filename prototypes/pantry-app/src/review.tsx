// To review, the third column of Home's top row (Isaac, 1 Jan 2027; it was a bar at the foot of the page that opened the
// list in place). Two tabs, as on the phone. New lists items marked New (added from a recipe, an import or Claude, with
// their location and aisle guessed), each with Open and Looks right. Aisles lists guesses for items with no aisle in a
// store, from the tags of items already placed there (guessAisles in the model), each with Yes, Change (that store's
// aisle dropdown, in the row; Isaac, 31 Dec 2026) and Not this, and Accept all. With nothing to
// review the column stays and says so (Isaac, 1 Jan 2027).
import * as React from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { FilterChips } from "@/components/ui/filter-chips"
import { aisleGuessReason, aisleKey, aisleTitle, guessAisles, locationLabel, tagsOf, withAisle, type AisleGuess, type AisleValue, type Item } from "./model"
import { navigate } from "./router"
import { usePantry } from "./state"
import { Eyebrow } from "./components"
import { AisleSelect } from "./screens/item-panel"

type Tab = "new" | "aisles"

/** "Not this": guesses said no to, "storeId:itemId" to the aisle's key. Kept in this browser only, as on the phone. */
const NO_KEY = "collca.aisleNo"
const readNo = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(NO_KEY) || "{}") as Record<string, string>
  } catch {
    return {}
  }
}
const noKey = (g: AisleGuess) => `${g.storeId}:${g.itemId}`

/** How many rows a tab shows before Show all. */
const SHOWN = 3

/** What's waiting: the New items, and every store's aisle guesses (the default store first) less those said no to. */
function useReviews() {
  const { db, items } = usePantry()
  const [no, setNo] = React.useState(readNo)
  const list = Object.values(items)
  const fresh = list.filter((i) => i.review && !i.oneOff).sort((a, b) => a.name.localeCompare(b.name))
  const stores = [...db.stores].sort((a, b) => Number(b.id === db.defaultStoreId) - Number(a.id === db.defaultStoreId))
  const guesses = stores.flatMap((s) => guessAisles(s, list)).filter((g) => no[noKey(g)] !== aisleKey(g.aisle))
  const sayNo = (g: AisleGuess) => {
    const next = { ...no, [noKey(g)]: aisleKey(g.aisle) }
    setNo(next)
    try {
      localStorage.setItem(NO_KEY, JSON.stringify(next))
    } catch {
      // Private browsing: it comes back next visit.
    }
  }
  return { fresh, guesses, sayNo }
}

export function ToReview({ className }: { className?: string }) {
  const { fresh, guesses, sayNo } = useReviews()
  const { db, items, actions } = usePantry()
  const [tab, setTab] = React.useState<Tab | null>(null)
  const [all, setAll] = React.useState(false)
  /** The guess whose Change is open, by noKey. */
  const [changing, setChanging] = React.useState<string | null>(null)

  // Opens on New when there's anything new, otherwise on Aisles.
  const shown: Tab = tab ?? (fresh.length ? "new" : "aisles")

  const storeName = (id: string) => db.stores.find((s) => s.id === id)?.name ?? ""
  const tagName = (id: string) => db.categories.find((c) => c.id === id)?.name ?? "tagged"
  const take = (gs: AisleGuess[]) => {
    const key = `aisle-guesses:${Date.now()}`
    for (const g of gs) {
      const item = items[g.itemId]
      if (!item) continue
      actions.saveItem(withAisle(item, g.storeId, g.aisle), false, {
        key: gs.length > 1 ? key : undefined,
        title: gs.length > 1 ? `${gs.length} aisles from guesses` : `${item.name}: ${aisleTitle(g.aisle).toLowerCase()} at ${storeName(g.storeId)}`,
        detail: gs.length > 1 ? gs.map((x) => `${items[x.itemId]?.name}: ${aisleTitle(x.aisle).toLowerCase()} at ${storeName(x.storeId)}`).join(", ") : "A guess from its tags",
      })
    }
    toast(gs.length > 1 ? `Set ${gs.length} aisles` : `${items[gs[0].itemId]?.name}: ${aisleTitle(gs[0].aisle)} at ${storeName(gs[0].storeId)}`, { description: "Undo it from History." })
  }
  // Change: another aisle, picked in the row. The guess leaves the list, since the item now has an aisle there.
  const pick = (g: AisleGuess, item: Item, aisle: AisleValue) => {
    const said = `at ${storeName(g.storeId)}`
    actions.saveItem(withAisle(item, g.storeId, aisle), false, { title: `${item.name}: ${aisleTitle(aisle).toLowerCase()} ${said}`, detail: "Set in To review" })
    setChanging(null)
    toast(`${item.name}: ${aisleTitle(aisle)} ${said}`, { description: "Undo it from History." })
  }
  const looksRight = (item: Item) => {
    actions.saveItem({ ...item, review: undefined }, false, { title: `Checked ${item.name}`, detail: "Its location and aisle look right" })
    toast(`Saved ${item.name}`)
  }

  const rows = shown === "new" ? fresh : guesses
  const visible = all ? rows : rows.slice(0, SHOWN)

  return (
    <section aria-labelledby="to-review" className={cn("flex min-w-0 flex-col gap-4 rounded-lg border border-border bg-card/40 p-8", className)}>
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="to-review"><Eyebrow className="text-[13px] text-foreground">To review</Eyebrow></h2>
        {rows.length > SHOWN && (
          <button type="button" className="text-sm underline underline-offset-4 hover:no-underline" onClick={() => setAll(!all)}>
            {all ? "Show fewer" : `See all ${rows.length}`}
          </button>
        )}
      </div>
      {(fresh.length > 0 || guesses.length > 0) && (
        <FilterChips<Tab>
          aria-label="What to review"
          value={shown}
          onValueChange={(v) => {
            setTab(v)
            setAll(false)
          }}
          options={[
            { value: "new", label: "New", count: fresh.length },
            { value: "aisles", label: "Aisles", count: guesses.length },
          ]}
        />
      )}
      {rows.length ? (
        <ul className="flex flex-col">
          {shown === "new" &&
            (visible as Item[]).map((i) => (
              <li key={i.id} className="flex flex-col gap-2.5 border-b border-border py-3.5 last:border-b-0">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <button type="button" className="text-left text-[17px] leading-snug font-semibold hover:underline" onClick={() => navigate({ name: "home", item: i.id })}>
                    {i.name}
                  </button>
                  <span className="text-sm text-muted-foreground">{[locationLabel(i.location), ...tagsOf(i).map(tagName)].join(" · ")}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="xs" onClick={() => looksRight(i)} aria-label={`${i.name} looks right`}>Looks right</Button>
                  <Button size="xs" variant="outline" onClick={() => navigate({ name: "home", item: i.id })} aria-label={`Open ${i.name}`}>Open</Button>
                </div>
              </li>
            ))}
          {shown === "aisles" &&
            (visible as AisleGuess[]).map((g) => {
              const item = items[g.itemId]
              const store = db.stores.find((s) => s.id === g.storeId)
              return (
                <li key={noKey(g)} className="flex flex-col gap-2.5 border-b border-border py-3.5 last:border-b-0">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-[17px] leading-snug font-semibold">{item?.name}</span>
                    <span className="text-sm">{aisleTitle(g.aisle)} at {storeName(g.storeId)}?</span>
                    <span className="text-xs text-muted-foreground">{aisleGuessReason(g, tagName(g.tagId))}.</span>
                  </div>
                  {changing === noKey(g) && item && store ? (
                    <div className="flex items-center gap-2">
                      <AisleSelect
                        item={item}
                        store={store}
                        choose="Choose an aisle"
                        aria-label={`Aisle for ${item.name} at ${store.name}`}
                        className="min-w-0 flex-1"
                        autoFocus
                        onChange={(a) => a !== null && pick(g, item, a)}
                      />
                      <Button size="xs" variant="ghost" className="text-muted-foreground" onClick={() => setChanging(null)}>Cancel</Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <Button size="xs" onClick={() => take([g])} aria-label={`Yes, ${item?.name} is in ${aisleTitle(g.aisle)} at ${storeName(g.storeId)}`}>Yes</Button>
                      <Button size="xs" variant="outline" onClick={() => setChanging(noKey(g))} aria-label={`Choose another aisle for ${item?.name}`}>Change</Button>
                      <Button size="xs" variant="ghost" className="text-muted-foreground" onClick={() => sayNo(g)} aria-label={`Not ${aisleTitle(g.aisle)} for ${item?.name}. Don't suggest it again`}>Not this</Button>
                    </div>
                  )}
                </li>
              )
            })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{!fresh.length && !guesses.length ? "No reviews required." : shown === "new" ? "Nothing new to check." : "No aisle guesses to check."}</p>
      )}
      {shown === "aisles" && guesses.length > 1 && (
        <Button size="xs" variant="outline" className="mt-auto self-start" onClick={() => take(guesses)}>Accept all {guesses.length}</Button>
      )}
    </section>
  )
}
