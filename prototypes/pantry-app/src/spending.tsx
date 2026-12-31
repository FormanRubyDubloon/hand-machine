// History's Spending tab (Isaac, 31 Dec 2026): what was bought in a month, newest first, under a heading for each day.
// Things from one store within a few hours are one trip, with its total and each thing's price. The sums are spending() in insights-model.ts, from the same facts as Insights.
import * as React from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Eyebrow, EstimateMark } from "./components"
import { useFactRows } from "./insights"
import { firstSpendMonth, periodStart, spending, type SpendLine, type SpendTrip } from "./insights-model"
import { isToday, money, plural, timeText } from "./model"
import { href } from "./router"
import { usePantry } from "./state"

/** How many lines a trip shows before Show all. */
const SHOWN = 8

const pounds = (pence: number) => (pence < 0 ? `−${money(-pence)}` : money(pence))
const without = (n: number) => (n ? `${n} without a price` : "")

function Line({ line }: { line: SpendLine }) {
  const { items } = usePantry()
  const item = items[line.itemId]
  const n = Math.abs(line.qty)
  const sub = [
    line.qty < 0 ? `${n} taken back` : n > 1 ? (line.each !== undefined ? `${n} × ${money(line.each)}` : `${n} bought`) : "",
    // Some of them had a price and some didn't.
    line.pence && line.unpriced ? without(line.unpriced) : "",
  ].filter(Boolean).join(" · ")
  const noPrice = !line.pence && line.each === undefined
  return (
    <li className="flex items-start justify-between gap-4 border-b border-border py-2.5">
      <div className="flex min-w-0 flex-col gap-0.5">
        {item ? (
          <a href={href({ name: "home", item: line.itemId })} className="self-start text-[13px] leading-snug font-semibold underline-offset-2 hover:underline">{item.name}</a>
        ) : (
          <span className="text-[13px] leading-snug font-semibold">A removed item</span>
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
    </li>
  )
}

function Trip({ trip }: { trip: SpendTrip }) {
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
        <span className="shrink-0 text-[15px] leading-snug font-semibold whitespace-nowrap tabular-nums">
          {trip.estimated > 0 && <EstimateMark tip="Includes estimated prices" />}
          {/* Nothing in it had a price: £0.00 would look free. */}
          {!trip.pence && trip.unpriced === trip.lines.length ? "–" : pounds(trip.pence)}
        </span>
      </div>
      <ul className="flex flex-col">
        {(all ? trip.lines : trip.lines.slice(0, SHOWN)).map((l) => <Line key={l.itemId} line={l} />)}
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
  const { rows, loading, error } = useFactRows()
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
          {d.trips.map((t) => <Trip key={`${t.storeId} ${t.at}`} trip={t} />)}
        </section>
      ))}
    </div>
  )
}
