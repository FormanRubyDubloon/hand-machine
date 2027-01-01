// Spending (Isaac, 1 Jan 2027), from What you bought under Home's chart: a month at a time, newest first, with a heading
// for each day and each trip's things and prices, as History's Spending tab on the web. Read only here: a purchase is
// put right on the web.
import { ChevronLeft, ChevronRight } from "lucide-react-native"
import * as React from "react"
import { ScrollView, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { firstSpendMonth, NO_NAME, periodStart, spending, type SpendLine, type SpendTrip } from "../../../prototypes/pantry-app/src/insights-model"
import { money, plural, timeText } from "../../../prototypes/pantry-app/src/model"
import { useDeletedNames, useSpending } from "../data/spending"
import { useStore } from "../data/store"
import { dayName, exact, storeName } from "../logic/spending"
import { Caption, IconButton, Label, Press } from "../ui/kit"
import { SheetHeader } from "../ui/sheet"
import { font, space, useColours } from "../ui/theme"

/** How many things a trip shows before Show all. */
const SHOWN = 8
const without = (n: number) => (n ? `${n} without a price` : "")

export default function Spending() {
  const { state } = useStore()
  const { rows, error } = useSpending()
  const c = useColours()
  const insets = useSafeAreaInsets()
  const [back, setBack] = React.useState(0)
  const now = new Date()
  const month = new Date(now.getFullYear(), now.getMonth() - back, 1)
  const first = React.useMemo(() => (rows ? firstSpendMonth(rows) : null), [rows])
  const s = rows && first ? spending(rows, state.items, month) : null
  const sub = s ? [s.unpriced ? `${without(s.unpriced)}, not counted` : "", s.estimated ? plural(s.estimated, "estimated price") : ""].filter(Boolean).join(" · ") : ""
  const step = (label: string, off: boolean, by: number, Icon: typeof ChevronLeft) => (
    <IconButton label={label} size={44} disabled={off} onPress={() => setBack(back + by)}><Icon size={20} color={c.ink} /></IconButton>
  )

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <SheetHeader title="Spending" full />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.screen, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 28 }}>
        {!s || !first ? (
          <Caption style={{ fontSize: 15 }}>{rows ? "Nothing yet. What you tick off or add to your stock shows here, with its price." : (error ?? "Adding it up…")}</Caption>
        ) : (
          <>
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                {step("Month before", month <= first, 1, ChevronLeft)}
                <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={{ flex: 1, textAlign: "center", fontFamily: font.semibold, fontSize: 17, color: c.ink }}>
                  {month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
                </Text>
                {step("Month after", month >= periodStart("month", now), -1, ChevronRight)}
              </View>
              {s.days.length > 0 && (
                <View style={{ alignItems: "center", gap: 4 }}>
                  <Text style={{ fontFamily: font.serif, fontWeight: "700", fontSize: 36, lineHeight: 42, color: c.ink }}>{exact(s.pence)}</Text>
                  {!!sub && <Caption style={{ textAlign: "center" }}>{sub}</Caption>}
                </View>
              )}
            </View>
            {s.days.length === 0 && <Caption style={{ fontSize: 15, textAlign: "center" }}>Nothing bought{back === 0 ? " yet" : ""} this month.</Caption>}
            {s.days.map((d) => (
              <View key={d.day} style={{ gap: 16 }}>
                <Label accessibilityRole="header" colour={c.ink}>{dayName(d.trips[0].at)}</Label>
                {d.trips.map((t) => <Trip key={`${t.storeId} ${t.at}`} trip={t} />)}
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  )
}

function Trip({ trip }: { trip: SpendTrip }) {
  const { state } = useStore()
  const c = useColours()
  const [all, setAll] = React.useState(false)
  const name = storeName(state.stores, trip.storeId)
  // Nothing in it had a price: £0.00 would look free.
  const free = !trip.pence && trip.unpriced === trip.lines.length
  return (
    <View>
      <View accessible style={{ flexDirection: "row", alignItems: "flex-start", gap: 16, borderBottomWidth: 1, borderBottomColor: c.stone, paddingBottom: 8 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontFamily: font.semibold, fontSize: 18, lineHeight: 23, color: c.ink }}>{name}</Text>
          <Caption>{[timeText(trip.at), plural(trip.lines.length, "item"), without(trip.unpriced)].filter(Boolean).join(" · ")}</Caption>
        </View>
        <Price pence={free ? null : trip.pence} estimate={trip.estimated > 0} bold />
      </View>
      {(all ? trip.lines : trip.lines.slice(0, SHOWN)).map((l) => <Line key={`${l.itemId} ${l.unit?.[0] ?? ""}`} line={l} />)}
      {!all && trip.lines.length > SHOWN && (
        <Press fade onPress={() => setAll(true)} accessibilityLabel={`Show all ${trip.lines.length} from ${name}`} style={{ minHeight: 44, justifyContent: "center" }}>
          <Text style={{ fontFamily: font.semibold, fontSize: 15, color: c.link }}>Show all {trip.lines.length}</Text>
        </Press>
      )}
    </View>
  )
}

function Line({ line }: { line: SpendLine }) {
  const { state } = useStore()
  const names = useDeletedNames()
  const c = useColours()
  const item = state.items[line.itemId]
  // Its own unit if that was put right on the web, or the item's.
  const unit = line.unit === undefined ? item?.unit : line.unit
  const n = Math.abs(line.qty)
  const amount = unit ? `${n} ${unit[n === 1 ? 0 : 1]}` : String(n)
  const sub = [
    line.qty < 0 ? `${amount} taken back` : n > 1 ? (line.each !== undefined ? `${amount} × ${money(line.each)}` : `${amount} bought`) : line.unit ? amount : "",
    line.pence && line.unpriced ? without(line.unpriced) : "",
  ].filter(Boolean).join(" · ")
  return (
    <View accessible style={{ flexDirection: "row", alignItems: "flex-start", gap: 16, borderBottomWidth: 1, borderBottomColor: c.line, paddingVertical: 10 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontFamily: font.regular, fontSize: 16, lineHeight: 22, color: c.ink }}>{item?.name ?? names[line.itemId] ?? NO_NAME}</Text>
        {!!sub && <Caption>{sub}</Caption>}
      </View>
      {!line.pence && line.each === undefined ? <Caption style={{ lineHeight: 22 }}>No price</Caption> : <Price pence={line.pence} estimate={line.estimate} />}
    </View>
  )
}

/** A price on the right, with ≈ when it's an estimate. Null is a dash. */
function Price({ pence, estimate, bold }: { pence: number | null; estimate?: boolean; bold?: boolean }) {
  const c = useColours()
  const text = pence === null ? "–" : exact(pence)
  return (
    <Text
      accessibilityLabel={pence === null ? "No prices" : estimate ? `about ${text}` : text}
      style={{ fontFamily: bold ? font.semibold : font.regular, fontSize: bold ? 18 : 16, lineHeight: bold ? 23 : 22, fontVariant: ["tabular-nums"], color: c.ink }}
    >
      {estimate && pence !== null ? "≈ " : ""}{text}
    </Text>
  )
}
