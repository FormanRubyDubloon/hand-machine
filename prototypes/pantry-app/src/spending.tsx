// History's Spending tab (Isaac, 31 Dec 2026): what was bought in a month, newest first, under a heading for each day.
// Things from one store within a few hours are one trip, with its total and each thing's price. A purchase can be put
// right (its store, date, amount, unit and price) or removed (1 Jan 2027): that adds a correction to History, and never
// changes the item. The sums are spending() in insights-model.ts, from the same facts as Insights.
import * as React from "react"
import { ChevronLeftIcon, ChevronRightIcon, PencilIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Eyebrow, EstimateMark, PriceInput, Stepper } from "./components"
import { useFactRows } from "./insights"
import { correction, editOf, editTotal, firstSpendMonth, periodStart, removal, spending, type FactRow, type SpendLine, type SpendTrip } from "./insights-model"
import { isToday, money, parsePence, penceText, plural, shortDate, timeText, todayIso, type Corrected, type Item } from "./model"
import { href } from "./router"
import { pluralise } from "./screens/item-panel"
import { usePantry } from "./state"

/** How many lines a trip shows before Show all. */
const SHOWN = 8

const pounds = (pence: number) => (pence < 0 ? `−${money(-pence)}` : money(pence))
const without = (n: number) => (n ? `${n} without a price` : "")

const field = "flex min-w-0 flex-col gap-1"
const fieldLabel = "text-xs font-semibold"
const fieldInput = "h-9 w-full border-0 border-b border-input bg-transparent px-0.5 text-sm text-foreground outline-none placeholder:text-(--placeholder) focus-visible:border-primary"
const UNKNOWN = "unknown"

/** What a purchase is counted in: its own unit if that was put right, or the item's. Undefined counts the thing itself. */
const unitOf = (unit: Corrected["unit"], item?: Item) => (unit === undefined ? item?.unit : (unit ?? undefined))

/** Edits one purchase, in its place in the list. Nothing is saved until Save. Remove takes it out straight away, with Undo. */
function EditLine({ line, name, storeId, rows, onClose }: { line: SpendLine; name: string; storeId: string | null; rows: FactRow[]; onClose: () => void }) {
  const { db, items, actions } = usePantry()
  const was = editOf(line, storeId)
  const [edit, setEdit] = React.useState(was)
  const [price, setPrice] = React.useState(penceText(was.each))
  const item = items[line.itemId]
  const wasUnit = unitOf(was.unit, item)
  const [unit, setUnit] = React.useState(wasUnit?.[0] ?? "")
  const one = unit.trim().toLowerCase()
  // Every unit in the pantry, to pick from; any other can be typed, as on the item.
  const units = [...new Set(Object.values(items).map((i) => i.unit?.[0]).filter((u): u is string => !!u))].sort()
  const unitsId = React.useId()
  const each = parsePence(price)
  const badPrice = price.trim() !== "" && each === undefined
  const next = { ...edit, each, unit: one === (wasUnit?.[0] ?? "") ? was.unit : one ? ([one, pluralise(one)] as [string, string]) : null }
  const total = editTotal(line, next)
  const storeName = (id: string | null) => (id === null ? "Store not known" : (db.stores.find((s) => s.id === id)?.name ?? "A removed store"))
  const priceText = (p?: number) => (p === undefined ? "no price" : money(p))
  const dayText = (day: string) => shortDate(`${day}T12:00:00`)

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (badPrice || !next.day || next.day > todayIso()) return
    const changes = [
      next.storeId !== was.storeId && `${storeName(was.storeId)} → ${storeName(next.storeId)}`,
      next.day !== was.day && `${dayText(was.day)} → ${dayText(next.day)}`,
      next.qty !== was.qty && `${was.qty} → ${next.qty}`,
      next.unit !== was.unit && `${wasUnit?.[0] ?? "no unit"} → ${one || "no unit"}`,
      next.each !== was.each && `${priceText(was.each)} → ${priceText(next.each)}${next.each !== undefined && next.qty > 1 ? " each" : ""}`,
    ].filter(Boolean).join(", ")
    if (changes) {
      const id = actions.correctPurchase(correction(line, next, rows, items), name, changes)
      toast(`Changed the ${name} purchase`, { description: changes, action: { label: "Undo", onClick: () => actions.undo(id) } })
    }
    onClose()
  }

  const remove = () => {
    const amount = wasUnit ? `${was.qty} ${wasUnit[was.qty === 1 ? 0 : 1]}` : String(was.qty)
    const detail = [`${amount} bought`, line.pence ? `${money(line.pence)} off Spending` : "no price", "stock not changed"].join(" · ")
    const id = actions.removePurchase(removal(line, storeId), name, detail)
    toast(`Removed the ${name} purchase`, { description: detail, action: { label: "Undo", onClick: () => actions.undo(id) }, duration: 8000 })
    onClose()
  }

  return (
    <li className="border-b border-border py-3">
      <form aria-label={`Edit ${name}`} onSubmit={save} className="flex flex-col gap-4 rounded-lg border border-border bg-card/40 p-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-[13px] leading-snug font-semibold">{name}</span>
          <span className="text-xs text-muted-foreground">Changes this purchase only, not the item.</span>
        </div>
        <div className="grid grid-cols-2 gap-x-5 gap-y-4">
          <div className={field}>
            <span className={fieldLabel}>Store</span>
            <Select value={edit.storeId ?? UNKNOWN} onValueChange={(v) => setEdit({ ...edit, storeId: v === UNKNOWN ? null : v })}>
              <SelectTrigger size="sm" className="w-full" aria-label="Store" autoFocus><SelectValue /></SelectTrigger>
              <SelectContent>
                {db.stores.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                {was.storeId !== null && !db.stores.some((s) => s.id === was.storeId) && <SelectItem value={was.storeId}>A removed store</SelectItem>}
                <SelectItem value={UNKNOWN}>Store not known</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <label className={field}>
            <span className={fieldLabel}>Date</span>
            <input type="date" required className={fieldInput} value={edit.day} max={todayIso()} onChange={(e) => setEdit({ ...edit, day: e.target.value })} />
          </label>
          <div className={field}>
            <span className={fieldLabel}>How many</span>
            <span className="flex h-9 items-center">
              <Stepper value={edit.qty} min={1} label="How many" onChange={(qty) => setEdit({ ...edit, qty })} />
            </span>
          </div>
          <label className={field}>
            <span className={fieldLabel}>Unit</span>
            <input className={fieldInput} list={unitsId} placeholder="e.g. bag" value={unit} onChange={(e) => setUnit(e.target.value)} />
            <datalist id={unitsId}>{units.map((u) => <option key={u} value={u} />)}</datalist>
          </label>
          <label className={field}>
            <span className={fieldLabel}>{one ? `Price per ${one}` : "Price each"}</span>
            <span className="flex items-center gap-1 border-b border-input focus-within:border-primary">
              <span aria-hidden="true" className="text-sm text-muted-foreground">£</span>
              <PriceInput className={cn(fieldInput, "border-0")} placeholder="No price" value={price} aria-invalid={badPrice} onValueChange={setPrice} />
            </span>
            {badPrice && <span role="alert" className="text-xs text-destructive">Use a price like 2.50</span>}
          </label>
          <div className={field}>
            <span className={fieldLabel}>Total</span>
            <span className="flex h-9 items-center text-sm tabular-nums">{total === undefined ? "Not counted" : money(total)}</span>
          </div>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" size="sm" className="mr-auto -ml-2 text-destructive hover:text-destructive" onClick={remove}>
            <Trash2Icon /> Remove
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
          <Button type="submit" size="sm" disabled={badPrice}>Save</Button>
        </div>
      </form>
    </li>
  )
}

type NameOf = (itemId: string) => string

function Line({ line, storeId, rows, nameOf }: { line: SpendLine; nameOf: NameOf; storeId: string | null; rows: FactRow[] }) {
  const { items } = usePantry()
  // "closed" is after an edit: the pencil takes the focus back.
  const [editing, setEditing] = React.useState<"no" | "yes" | "closed">("no")
  const item = items[line.itemId]
  const name = nameOf(line.itemId)
  const n = Math.abs(line.qty)
  const unit = unitOf(line.unit, item)
  // "2 bags × £1.45". One of something says its unit only when that was put right.
  const amount = unit ? `${n} ${unit[n === 1 ? 0 : 1]}` : String(n)
  const sub = [
    line.qty < 0 ? `${amount} taken back` : n > 1 ? (line.each !== undefined ? `${amount} × ${money(line.each)}` : `${amount} bought`) : line.unit ? amount : "",
    // Some of them had a price and some didn't.
    line.pence && line.unpriced ? without(line.unpriced) : "",
  ].filter(Boolean).join(" · ")
  const noPrice = !line.pence && line.each === undefined
  if (editing === "yes") return <EditLine line={line} name={name} storeId={storeId} rows={rows} onClose={() => setEditing("closed")} />
  return (
    <li className="flex items-start gap-2 border-b border-border py-2.5">
      <div className="mr-2 flex min-w-0 flex-1 flex-col gap-0.5">
        {item ? (
          <a href={href({ name: "home", item: line.itemId })} className="self-start text-[13px] leading-snug font-semibold underline-offset-2 hover:underline">{name}</a>
        ) : (
          <span className="text-[13px] leading-snug font-semibold">{name}</span>
        )}
        {sub && <span className="text-xs text-muted-foreground tabular-nums">{sub}</span>}
      </div>
      {noPrice ? (
        <span className="shrink-0 text-xs leading-[18px] text-muted-foreground">No price</span>
      ) : (
        <span className="shrink-0 text-[13px] leading-snug whitespace-nowrap tabular-nums">
          {line.estimate && <EstimateMark tip="Estimated price" />}
          {pounds(line.pence)}
        </span>
      )}
      {/* A tick taken back on its own isn't a purchase to put right. */}
      {line.qty > 0 ? (
        <Button variant="ghost" size="icon-xs" className="-my-1 text-muted-foreground" autoFocus={editing === "closed"} aria-label={`Edit the ${name} purchase`} title="Edit" onClick={() => setEditing("yes")}>
          <PencilIcon />
        </Button>
      ) : <span className="w-7 shrink-0" />}
    </li>
  )
}

function Trip({ trip, rows, nameOf }: { trip: SpendTrip; nameOf: NameOf; rows: FactRow[] }) {
  const { db } = usePantry()
  const [all, setAll] = React.useState(false)
  const name = trip.storeId === null ? "Store not known" : (db.stores.find((s) => s.id === trip.storeId)?.name ?? "A removed store")
  const sub = [timeText(trip.at), plural(trip.lines.length, "item"), without(trip.unpriced)].filter(Boolean).join(" · ")
  return (
    <section aria-label={name} className="flex flex-col">
      <div className="flex items-start justify-between gap-4 border-b border-foreground/40 pb-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h4 className="text-[15px] leading-snug font-semibold">{name}</h4>
          <span className="text-xs text-muted-foreground">{sub}</span>
        </div>
        <span className="mr-9 shrink-0 text-[15px] leading-snug font-semibold whitespace-nowrap tabular-nums">
          {trip.estimated > 0 && <EstimateMark tip="Includes estimated prices" />}
          {/* Nothing in it had a price: £0.00 would look free. */}
          {!trip.pence && trip.unpriced === trip.lines.length ? "–" : pounds(trip.pence)}
        </span>
      </div>
      <ul className="flex flex-col">
        {(all ? trip.lines : trip.lines.slice(0, SHOWN)).map((l) => <Line key={`${l.itemId} ${l.unit?.[0] ?? ""}`} line={l} storeId={trip.storeId} rows={rows} nameOf={nameOf} />)}
      </ul>
      {!all && trip.lines.length > SHOWN && (
        <Button variant="link" className="mt-3 h-auto self-start p-0 text-xs normal-case tracking-normal" aria-label={`Show all ${trip.lines.length} from ${name}`} onClick={() => setAll(true)}>
          Show all {trip.lines.length}
        </Button>
      )}
    </section>
  )
}

/** "Today", "Yesterday", "Monday 28 December". */
function dayName(day: string) {
  const d = new Date(day)
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
  return isToday(d.toISOString()) ? "Today" : isToday(next.toISOString()) ? "Yesterday" : d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })
}

export function Spending() {
  const { items } = usePantry()
  const { rows, loading, error, nameOf } = useFactRows()
  const [back, setBack] = React.useState(0)
  const now = new Date()
  const month = new Date(now.getFullYear(), now.getMonth() - back, 1)
  const label = month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })
  const first = React.useMemo(() => firstSpendMonth(rows), [rows])
  const s = spending(rows, items, month)

  if (loading) return <p className="py-4 text-sm text-muted-foreground">Adding it up…</p>
  if (error) return <p className="py-4 text-sm text-muted-foreground">Couldn't load your spending: {error}</p>
  if (!first) return <p className="py-4 text-sm text-muted-foreground">Nothing yet. What you tick off on the phone or add to your stock shows here, with its price.</p>

  const sub = [
    s.unpriced ? `${without(s.unpriced)}, not counted` : "",
    s.estimated ? plural(s.estimated, "estimated price") : "",
  ].filter(Boolean).join(" · ")
  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <Button variant="outline" size="icon-sm" aria-label="Month before" title="Month before" disabled={month <= first} onClick={() => setBack(back + 1)}>
            <ChevronLeftIcon />
          </Button>
          <h2 className="text-sm font-semibold" aria-live="polite">{label}</h2>
          <Button variant="outline" size="icon-sm" aria-label="Month after" title="Month after" disabled={month >= periodStart("month", now)} onClick={() => setBack(back - 1)}>
            <ChevronRightIcon />
          </Button>
        </div>
        {s.days.length > 0 && (
          <div className="flex flex-col items-center gap-1">
            <span className="font-serif text-[36px] leading-none font-bold tabular-nums">{pounds(s.pence)}</span>
            {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
          </div>
        )}
      </div>
      {s.days.length === 0 && <p className="text-center text-sm text-muted-foreground">Nothing bought{back === 0 ? " yet this month" : " this month"}.</p>}
      {s.days.map((d) => (
        <section key={d.day} aria-label={dayName(d.day)} className="flex flex-col gap-5">
          <h3><Eyebrow className="text-[12px] text-foreground">{dayName(d.day)}</Eyebrow></h3>
          {d.trips.map((t) => <Trip key={`${t.storeId} ${t.at}`} trip={t} rows={rows} nameOf={nameOf} />)}
        </section>
      ))}
    </div>
  )
}
