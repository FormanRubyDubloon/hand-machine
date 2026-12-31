// LIST-01 (the list in aisle order), LIST-05 (add to list) and LIST-06 (nothing to buy).
// The same list the phone shows. Changes here reach the phone at its next sync.
import * as React from "react"
import { CheckIcon, PlusIcon, SearchIcon, SmartphoneIcon, XIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { FilterChips } from "@/components/ui/filter-chips"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  aisleKey, aisleLabel, aisleTitle, cap, compareAisles, containsText, fullOf, haveText, inStockText, isBulk, isStaple, isToday, itemAisle, listRows, listTotal, locationLabel,
  money, namesOf, needOf, plural, stockOf, storeAisles, tagsOf, timeText, shortDate, unitWord, type AisleValue, type ListRow, type Reason,
} from "../model"
import { navigate, type Route } from "../router"
import { usePantry } from "../state"
import { EstimateMark, Eyebrow, FilterSelect, PageTitle, SidePanel, Stepper, StockPill, TagPill } from "../components"
import { ItemPanel } from "./item-panel"

type Group = "all" | ListRow["group"]
type Stock = "all" | "low" | "out"
type Ordered = "show" | "only" | "hide"
const groupNames: Record<ListRow["group"], string> = { staples: "Staples", recipes: "For recipes", added: "Added" }

function Why({ row }: { row: ListRow }) {
  const { actions, db } = usePantry()
  const recipeId = (name: string) => db.recipes.find((r) => r.name === name)?.id ?? name
  const i = row.item
  const parts = row.reasons.map((r: Reason, k) => {
    switch (r.kind) {
      case "staple":
        return (
          <span key={k} className="flex items-center gap-2">
            <StockPill item={i} />
            <span>Staple · {cap(inStockText(i))} · {i.target} min</span>
          </span>
        )
      case "low":
        return (
          <span key={k} className="flex items-center gap-2">
            <StockPill item={i} />
            <span>Open {i.unit?.[0] ?? "pack"} running low · none full</span>
          </span>
        )
      case "recipe":
        return (
          <span key={k} className="flex items-center gap-2">
            <TagPill>Recipe</TagPill>
            <span>For <a className="underline underline-offset-4" href={`#/recipes/cook/${encodeURIComponent(recipeId(r.recipe))}`}>{r.recipe}</a> · Want to cook</span>
          </span>
        )
      case "claude":
        return (
          <span key={k} className="flex items-center gap-2">
            <TagPill>Claude</TagPill>
            <span>Added by Claude{r.at && isToday(r.at) ? ` today, ${timeText(r.at)}` : ""}</span>
          </span>
        )
      case "hand":
        return (
          <span key={k} className="flex items-center gap-2">
            <TagPill>Added</TagPill>
            <span>Added by you{i.oneOff ? " · one-off" : ""}</span>
          </span>
        )
    }
  })
  const claudeOnly = row.reasons.length === 1 && row.reasons[0].kind === "claude"
  return (
    <div className="flex flex-col gap-1 text-[13px]">
      {parts}
      {claudeOnly && (
        <button type="button" className="self-start text-xs underline underline-offset-4" onClick={() => actions.removeFromList(i.id)}>
          Undo
        </button>
      )}
    </div>
  )
}

function NothingToBuy() {
  const { items } = usePantry()
  const staples = Object.values(items).filter(isStaple)
  const next = staples
    .filter((i) => fullOf(i) === i.target || (isBulk(i) && (i.open ?? 0) > 0))
    .slice(0, 5)
  return (
    <div className="flex max-w-2xl flex-col gap-8 py-6">
      <div className="flex flex-col gap-2">
        <h2 className="flex items-center gap-3 text-[22px] font-semibold"><CheckIcon className="size-6" />Everything's stocked</h2>
        <p className="text-sm text-muted-foreground">
          All {plural(staples.length, "Staple")} are at or above their minimum. When one drops below, it goes on the list by itself. Recipes you mark Want to cook add what you're short of.
        </p>
        <div className="flex gap-2 pt-2">
          <Button onClick={() => navigate({ name: "list", add: true })}><PlusIcon />Add to list</Button>
          <Button variant="outline" onClick={() => navigate({ name: "recipes", tab: "cook" })}>Find something to cook</Button>
        </div>
      </div>
      {next.length > 0 && (
        <section className="flex flex-col">
          <Eyebrow className="pb-2">Next to run low</Eyebrow>
          {next.map((i) => (
            <div key={i.id} className="flex items-baseline justify-between border-b border-border py-3 text-sm">
              <span className="font-semibold">{i.name}</span>
              <span className="text-muted-foreground">{haveText(i)} left, minimum {i.target}</span>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}

/** Shop at's All stores (Isaac, 31 Dec 2026): everything on the list, whatever stores it's set to. Not a store id. */
const ALL_STORES = "*"
/** Shop at's No store (Isaac, 31 Dec 2026): items with no store set. Picked like a store, alone or with others. */
const NO_STORE = "-"

/** Set to this store. An item with no store isn't, so here it shows only under All stores and No store (Isaac, 31 Dec 2026); the phone
    and Claude still count it for every store (`soldAt`). */
const setTo = (item: ListRow["item"], storeId: string) => !!item.where?.includes(storeId)

/** "Tesco", "Tesco or Lidl", then "3 stores" so the subtitle stays short. */
const storesText = (stores: { name: string }[], join: string) => (stores.length > 2 ? `${stores.length} stores` : stores.map((s) => s.name).join(` ${join} `))

export function ListScreen({ route }: { route: Extract<Route, { name: "list" }> }) {
  const { items, db, actions, phoneSyncedAt } = usePantry()
  const [group, setGroup] = React.useState<Group>("all")
  const [stock, setStock] = React.useState<Stock>("all")
  // Ordered items: shown with the rest, on their own, or hidden (Isaac, 31 Dec 2026; it was a Stock choice). The phone
  // has only show and hide. Low and Out go by stock, ordered or not, so the two combine.
  const [ordered, setOrdered] = React.useState<Ordered>("show")
  // Any number of stores (Isaac, 31 Dec 2026). None is All stores, which is how the list opens.
  const [storeIds, setStoreIds] = React.useState<string[]>([])
  const picked = db.stores.filter((s) => storeIds.includes(s.id))
  const withNoStore = storeIds.includes(NO_STORE)
  const allStores = picked.length === 0 && !withNoStore
  // One store keeps its aisle order with No store picked too: an item with no store can have an aisle there.
  const store = picked.length === 1 ? picked[0] : undefined
  // Picking a store adds it, picking it again takes it off; taking off the last one goes back to All stores.
  const pickStore = (id: string) => {
    const ids = [...picked.map((s) => s.id), ...(withNoStore ? [NO_STORE] : [])]
    setStoreIds(id === ALL_STORES ? [] : ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])
  }
  // Aisles belong to a store, so All stores or several go A to Z, as a store with no aisle numbers does.
  const aToZ = !store || !!store.noAisleNumbers

  // Only what's for the chosen stores: items with any of them among their stores (Isaac, 31 Dec 2026).
  // The counts, the filters and the total follow.
  const allRows = listRows(items)
  const rows = allRows.filter((r) => allStores || picked.some((s) => setTo(r.item, s.id)) || (withNoStore && !r.item.where?.length))
  // What a chosen store hides, so an item with no store doesn't go missing.
  const noStore = allStores || withNoStore ? 0 : allRows.filter((r) => !r.item.where?.length).length
  const elsewhere = allRows.length - rows.length - noStore
  const hidden = [elsewhere && `${plural(elsewhere, "item")} for other stores`, noStore && `${noStore}${elsewhere ? "" : noStore === 1 ? " item" : " items"} with no store`].filter(Boolean).join(" and ")
  const forText = allStores
    ? ", for all stores, A to Z"
    : picked.length === 0
      ? " with no store, A to Z"
      : `, ${aToZ ? `for ${storesText(picked, "and")}, A to Z` : `in aisle order for ${storesText(picked, "and")}`}${withNoStore ? ", with items that have no store" : ""}`
  const nothingText = picked.length === 0 ? "Nothing to buy without a store." : `Nothing to buy at ${picked.length > 2 ? "these stores" : storesText(picked, "or")}${withNoStore ? " or without a store" : ""}.`
  const elsewhereText = hidden ? `${hidden} ${elsewhere + noStore === 1 ? "isn't" : "aren't"} shown.` : ""
  // The counts and the total follow the Ordered choice.
  const listed = ordered === "show" ? rows : rows.filter((r) => !!r.item.ordered === (ordered === "only"))
  const inGroup = listed.filter((r) => group === "all" || r.group === group)
  const shown = inGroup.filter((r) => stock === "all" || stockOf(r.item) === stock)
  // Each dropdown counts what choosing it would show, with the other filters as they are.
  const orderedFrom = rows.filter((r) => (group === "all" || r.group === group) && (stock === "all" || stockOf(r.item) === stock))
  const orderedCount = orderedFrom.filter((r) => r.item.ordered).length
  // The total follows the filters, and its heading says which are on.
  const total = listTotal(shown)
  const filterNames = [group !== "all" && groupNames[group], stock !== "all" && cap(stock), ordered !== "show" && (ordered === "only" ? "Ordered" : "Not ordered")].filter(Boolean)
  const counts = { staples: listed.filter((r) => r.group === "staples").length, recipes: listed.filter((r) => r.group === "recipes").length, added: listed.filter((r) => r.group === "added").length }

  // Group by each item's aisle in this store, in walking order: No aisle, the numbers, then the store's places
  // (Batch 4b, 24 Nov 2026). A store with no aisle numbers is one A to Z group.
  const byAisle = new Map<string, { aisle: AisleValue | null; rows: ListRow[] }>()
  for (const r of aToZ ? [...shown].sort((a, b) => a.item.name.localeCompare(b.item.name)) : shown) {
    const a = aToZ ? null : itemAisle(r.item, store)
    const k = a === null ? "none" : aisleKey(a)
    const g = byAisle.get(k) ?? { aisle: a, rows: [] }
    g.rows.push(r)
    byAisle.set(k, g)
  }
  const groups = [...byAisle.entries()]
    .sort(([, x], [, y]) => compareAisles(store, x.aisle, y.aisle))
    .map(([key, g]) => ({ key, name: aToZ ? "A to Z" : aisleTitle(g.aisle), label: aisleLabel(store, g.aisle), rows: g.rows }))

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto px-8 py-7">
        <PageTitle
          title="Shopping list"
          subtitle={rows.length ? `${plural(rows.length, "item")}${forText}. Change an amount here and it updates on your phone at its next sync. ${elsewhereText}`.trim() : allRows.length ? `${nothingText} ${elsewhereText}` : "Nothing to buy right now."}
        >
          {rows.length > 0 && (
            <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <FilterChips<Group>
              aria-label="Show"
              value={group}
              onValueChange={setGroup}
              options={[
                { value: "all", label: "All", count: listed.length },
                { value: "staples", label: "Staples", count: counts.staples },
                { value: "recipes", label: "For recipes", count: counts.recipes },
                { value: "added", label: "Added", count: counts.added },
              ]}
            />
            {/* One row (Isaac, 31 Dec 2026): what it's on the list for as chips, the two narrower choices as quiet dropdowns. */}
            <div className="flex items-center gap-6">
              <FilterSelect<Stock>
                label="Stock"
                value={stock}
                onChange={setStock}
                options={[
                  { value: "all", label: "Any stock", count: inGroup.length },
                  { value: "low", label: "Low stock", count: inGroup.filter((r) => stockOf(r.item) === "low").length },
                  { value: "out", label: "Out of stock", count: inGroup.filter((r) => stockOf(r.item) === "out").length },
                ]}
              />
              <FilterSelect<Ordered>
                label="Ordered items"
                value={ordered}
                onChange={setOrdered}
                options={[
                  { value: "show", label: "With ordered", count: orderedFrom.length },
                  { value: "only", label: "Only ordered", count: orderedCount },
                  { value: "hide", label: "Without ordered", count: orderedFrom.length - orderedCount },
                ]}
              />
            </div>
            </div>
          )}
        </PageTitle>

        {allRows.length === 0 ? (
          <NothingToBuy />
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Pick another store under Shop at, or All stores to see everything.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {/* The table's own wrapper is what scrolls here (the filters and title stay put), so the headers stick at its top. */}
                {["Item", "Ordered", "To buy", "Why it's on the list", "Estimate", ""].map((h) => (
                  <TableHead key={h} className={cn("sticky top-0 z-10 h-10 bg-background text-[10px] font-semibold tracking-widest shadow-[inset_0_-1px_0_var(--border)]", h === "Estimate" && "text-right", h === "Ordered" && "text-center")}>{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.map((g) => (
                <React.Fragment key={g.key}>
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={6} className="border-b border-primary pt-5 pb-1.5 pl-3">
                      <span className="flex items-center gap-2"><Eyebrow>{[g.name, g.label, plural(g.rows.length, "item")].filter(Boolean).join(" · ")}</Eyebrow></span>
                    </TableCell>
                  </TableRow>
                  {g.rows.map((r) => (
                    <TableRow key={r.item.id} data-state={route.item === r.item.id ? "selected" : undefined} className={cn("h-14", route.item === r.item.id && "shadow-[inset_2px_0_0_var(--primary)]")}>
                      <TableCell className="pl-3">
                        <span className="flex items-center gap-2">
                          {r.item.oneOff ? (
                            <span className="text-[15px] font-semibold">{r.item.name}</span>
                          ) : (
                            <button type="button" className="text-left text-[15px] font-semibold hover:underline" onClick={() => navigate({ name: "list", item: r.item.id })}>
                              {r.item.name}
                            </button>
                          )}
                        </span>
                      </TableCell>
                      <TableCell className="w-20 text-center [&:has([role=checkbox])]:pr-3">
                        <Checkbox
                          className="mx-auto"
                          checked={!!r.item.ordered}
                          onCheckedChange={(c) => actions.setOrdered(r.item.id, !!c)}
                          aria-label={`${r.item.name} ordered`}
                        />
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Stepper size="sm" label={`${r.item.name} to buy`} value={r.qty} min={1} onChange={(n) => actions.setListQty(r.item.id, n)} />
                          <span className="text-muted-foreground">{unitWord(r.item, r.qty)}</span>
                        </div>
                      </TableCell>
                      <TableCell><Why row={r} /></TableCell>
                      <TableCell className="text-right tabular-nums whitespace-nowrap">{r.item.price ? <>{r.item.priceEstimate && <EstimateMark tip="Estimated price" />}{money(r.item.price * r.qty)}</> : "–"}</TableCell>
                      <TableCell className="w-12 pr-3 text-right">
                        {r.group !== "staples" && (
                          <Button variant="ghost" size="icon-xs" aria-label={`Take ${r.item.name} off the list`} title="Take off the list" onClick={() => actions.removeFromList(r.item.id)}>
                            <XIcon />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </React.Fragment>
              ))}
            </TableBody>
          </Table>
        )}
        {rows.length > 0 && shown.length === 0 && (
          <p className="text-sm text-muted-foreground">{ordered !== "show" && listed.length === 0 ? (ordered === "only" ? "Nothing here is marked ordered." : "Everything here is ordered. Choose With ordered to see it.") : stock === "all" ? "Nothing here matches the filters." : `Nothing here is ${stock === "out" ? "out of stock" : "low"}.`}</p>
        )}
      </div>

      <aside className="flex w-[340px] shrink-0 flex-col gap-7 overflow-y-auto border-l border-border bg-muted/50 px-6 py-7">
        <div className="flex flex-col gap-1">
          <span className="flex items-center gap-1.5">
            {total.approximate && (
              <EstimateMark className="mr-0" tip={`Approximate: ${[total.estimated ? "includes estimated prices" : "", total.unpriced ? "items without a price aren't counted" : ""].filter(Boolean).join(", and ")}`} />
            )}
            <Eyebrow>{["Estimated total", ...filterNames].join(" · ")}</Eyebrow>
          </span>
          <span className="text-[44px] leading-none font-semibold tabular-nums">{money(total.pence)}</span>
          <span className="text-xs text-muted-foreground">
            {[
              plural(shown.length, "item"),
              total.unpriced ? `${total.unpriced} without a price, not counted` : "",
              total.estimated ? plural(total.estimated, "estimated price") : "",
              !total.approximate ? "prices from your pantry" : "",
            ].filter(Boolean).join(" · ")}
          </span>
        </div>
        <div className="flex flex-col text-sm">
          {[
            ["Staples below minimum", counts.staples],
            ["For recipes you want to cook", counts.recipes],
            ["Added by you or Claude", counts.added],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between border-b border-border py-2.5">
              <span>{k}</span>
              <span className="font-semibold tabular-nums">{v}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <Eyebrow>Shop at</Eyebrow>
          {[
            { id: ALL_STORES, name: "All stores", count: allRows.length, order: "A to Z" },
            ...db.stores.map((s) => ({
              id: s.id, name: s.name, count: allRows.filter((r) => setTo(r.item, s.id)).length,
              order: s.noAisleNumbers ? "A to Z" : storeAisles(s, Object.values(items)).length ? "aisles known" : "no aisles yet",
            })),
            { id: NO_STORE, name: "No store", count: allRows.filter((r) => !r.item.where?.length).length, order: "A to Z" },
          ].map((s) => {
            const on = s.id === ALL_STORES ? allStores : s.id === NO_STORE ? withNoStore : picked.some((x) => x.id === s.id)
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={on}
                onClick={() => pickStore(s.id)}
                className={cn("flex items-center justify-between gap-3 border px-4 py-3 text-left text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50", on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted")}
              >
                <span className="font-semibold">{s.name}</span>
                <span className={cn("shrink-0 text-xs", on ? "text-primary-foreground/70" : "text-muted-foreground")}>{plural(s.count, "item")} · {s.order}</span>
              </button>
            )
          })}
          <span className="text-xs text-muted-foreground">{allStores ? "Shows everything on the list, A to Z. Pick one or more stores to narrow it." : store ? `Shows only items set to that store, ${aToZ ? "A to Z" : "in its aisle order"}. ${withNoStore ? "Items with no store are included." : "Pick more to add them."}` : picked.length === 0 ? "Shows only items with no store set, A to Z. Pick more to add them." : `Shows only items set to any of these stores${withNoStore ? " or with no store" : ""}, A to Z.`} The phone picks its own store when you start a shop.</span>
        </div>
        <div className="mt-auto flex flex-col gap-3">
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <SmartphoneIcon className="size-3.5" />
            On your phone. Last synced {isToday(phoneSyncedAt) ? "today" : shortDate(phoneSyncedAt)}, {timeText(phoneSyncedAt)}
          </span>
          <Button variant="outline" className="border-primary bg-background" onClick={() => navigate({ name: "list", add: true })}>
            <PlusIcon />
            Add to list
          </Button>
        </div>
      </aside>

      <AddToList open={!!route.add} onClose={() => navigate({ name: "list" })} />
      <ItemPanel id={route.item} onClose={() => navigate({ name: "list" })} />
    </div>
  )
}

// ---------- LIST-05 ----------

function AddToList({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { items, db, actions } = usePantry()
  const [query, setQuery] = React.useState("")
  const [selected, setSelected] = React.useState<string | null>(null)
  const [qty, setQty] = React.useState(1)
  const [staple, setStaple] = React.useState(false)
  const q = query.trim()
  const matches = q ? Object.values(items).filter((i) => !i.oneOff && namesOf(i).some((n) => containsText(n, q))).slice(0, 8) : []
  const item = selected ? items[selected] : undefined
  const reset = () => {
    setQuery("")
    setSelected(null)
    setQty(1)
    setStaple(false)
  }
  const add = (again: boolean) => {
    if (!item) return
    actions.addToList(item.id, qty, staple)
    reset()
    if (!again) onClose()
  }
  return (
    <SidePanel
      open={open}
      onClose={() => { reset(); onClose() }}
      width={520}
      eyebrow="Shopping list"
      title="Add to list"
      footer={
        <>
          <Button variant="outline" onClick={() => { reset(); onClose() }}>Cancel</Button>
          <span className="flex-1" />
          <Button variant="outline" className="border-primary" disabled={!item} onClick={() => add(true)}>Add and start another</Button>
          <Button disabled={!item} onClick={() => add(false)}>{item ? `Add ${item.unit ? `${qty} ${unitWord(item, qty)}` : qty} of ${item.name.toLowerCase()}` : "Add"}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <label className="flex h-12 items-center gap-3 border-b border-foreground">
          <SearchIcon className="size-4 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(e) => { setQuery(e.target.value); setSelected(null) }}
            placeholder="Search the pantry"
            aria-label="Search the pantry"
            className="min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-muted-foreground"
          />
        </label>
        {q && (
          <section className="flex flex-col">
            <Eyebrow className="pb-2">In your pantry</Eyebrow>
            {matches.length === 0 && <p className="text-sm text-muted-foreground">Nothing called "{q}".</p>}
            {matches.map((i) => {
              const listed = needOf(i) > 0
              const on = selected === i.id
              return (
                <div key={i.id} className={cn("flex flex-col border-b border-border", on && "bg-muted")}>
                  <button type="button" disabled={listed} onClick={() => { setSelected(i.id); setQty(1); setStaple(false) }} className="flex items-center justify-between gap-3 px-3 py-3 text-left disabled:opacity-60">
                    <span className="flex flex-col">
                      <span className="text-sm font-semibold">{i.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {[locationLabel(i.location), i.type, inStockText(i), isStaple(i) ? `${i.target} min` : "not a Staple"].join(" · ")}
                      </span>
                    </span>
                    <Eyebrow className="text-foreground">{listed ? "Already on the list" : on ? "Selected" : ""}</Eyebrow>
                  </button>
                  {on && (
                    <div className="flex flex-col gap-4 px-3 pb-4">
                      <div className="flex items-center gap-6">
                        <div className="flex flex-col gap-1">
                          <Eyebrow>How many</Eyebrow>
                          <Stepper size="md" label="How many" value={qty} min={1} onChange={setQty} />
                        </div>
                        <div className="flex flex-col gap-1">
                          <Eyebrow>Unit</Eyebrow>
                          <span className="text-sm">{unitWord(i, qty) || "each"}</span>
                        </div>
                        <div className="flex flex-col gap-1">
                          <Eyebrow>Tags</Eyebrow>
                          <span className="text-sm">{tagsOf(i).map((t) => db.categories.find((c) => c.id === t)?.name).filter(Boolean).join(", ") || "None"}</span>
                        </div>
                      </div>
                      {!isStaple(i) && (
                        <label className="flex cursor-pointer items-center gap-3 text-sm">
                          <Checkbox checked={staple} onCheckedChange={(c) => setStaple(!!c)} />
                          Make {i.name} a Staple and keep {i.inStock + qty} in stock
                        </label>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </section>
        )}
        {q && (
          <section className="flex flex-col">
            <Eyebrow className="pb-2">Not in your pantry</Eyebrow>
            <div className="flex items-center justify-between gap-3 border-b border-border px-3 py-3">
              <span className="flex flex-col">
                <span className="text-sm font-semibold">Add "{q}" as a one-off</span>
                <span className="text-xs text-muted-foreground">Goes on this list only. Stock isn't tracked.</span>
              </span>
              <Button size="xs" variant="outline" className="h-8 border-primary" onClick={() => { actions.addOneOff(q); reset(); onClose() }}>Add</Button>
            </div>
            <button type="button" className="flex flex-col border-b border-border px-3 py-3 text-left hover:bg-muted" onClick={() => { reset(); navigate({ name: "pantry", item: "new", prefill: q }) }}>
              <span className="text-sm font-semibold">Create a pantry item called "{q}"</span>
              <span className="text-xs text-muted-foreground">Opens Add item</span>
            </button>
          </section>
        )}
        {!q && <p className="text-sm text-muted-foreground">Search for something in your pantry, or type anything to add it as a one-off.</p>}
      </div>
    </SidePanel>
  )
}
