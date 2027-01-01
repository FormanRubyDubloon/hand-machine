// Home's Spending (Isaac, 1 Jan 2027): eight weeks of spend as on the web's Insights, or six months, on Home itself. The
// figure is for the bar picked, the present week or month to begin with; tapping a bar picks it. What you bought opens
// the list by day.
import { router } from "expo-router"
import { ChevronRight } from "lucide-react-native"
import * as React from "react"
import { Pressable, Text, View } from "react-native"
import { useSpending } from "../data/spending"
import { useStore } from "../data/store"
import { dayName, exact, latestTrip, pounds, spendChart, storeName, type SpendBy } from "../logic/spending"
import { Caption, Label, Press, Segmented } from "./kit"
import { font, useColours } from "./theme"

const HEIGHT = 120

export function HomeSpending({ labelStyle }: { labelStyle: React.ComponentProps<typeof Label>["style"] }) {
  const { state, local } = useStore()
  const by = state.spendBy ?? "week"
  const { rows, error } = useSpending()
  const c = useColours()
  // By its start, so a new week or month beginning doesn't move the choice. Null is the present one.
  const [picked, setPicked] = React.useState<string | null>(null)
  // The day is in there so a week or month that turns while the app is open is picked up.
  const today = new Date().toDateString()
  const s = React.useMemo(() => (rows ? spendChart(rows, state.items, by) : null), [rows, state.items, by, today]) // eslint-disable-line react-hooks/exhaustive-deps
  const latest = React.useMemo(() => (rows ? latestTrip(rows, state.items) : null), [rows, state.items])

  if (!s || !s.any) {
    return (
      <View>
        <Label style={[labelStyle, { marginBottom: 4 }]}>Spending</Label>
        <Caption style={{ paddingVertical: 12 }}>{s ? "Nothing yet. What you tick off shows here with its price." : (error ?? "Adding it up…")}</Caption>
      </View>
    )
  }

  const last = s.bars.length - 1
  const found = s.bars.findIndex((w) => w.start === picked)
  const at = found < 0 ? last : found
  const max = Math.max(s.average, ...s.bars.map((w) => w.pence), 1)
  const sub = [s.versus(at), at === last && s.unpriced ? `${s.unpriced} without a price` : ""].filter(Boolean).join(" · ")
  const latestText = latest ? [storeName(state.stores, latest.storeId), dayName(latest.at).replace(/^(To|Yes)/, (x) => x.toLowerCase()), latest.pence ? exact(latest.pence) : ""].filter(Boolean).join(" · ") : ""

  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <Label style={labelStyle}>Spending</Label>
        <View style={{ width: 184 }}>
          <Segmented<SpendBy>
            label="Spending by week or month"
            value={by}
            onChange={(v) => {
              setPicked(null)
              local((st) => ({ ...st, spendBy: v === "week" ? undefined : v }))
            }}
            options={[{ value: "week", label: "Weekly" }, { value: "month", label: "Monthly" }]}
          />
        </View>
      </View>
      <View accessibilityLiveRegion="polite" style={{ marginTop: 10, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: 10 }}>
          <Text style={{ fontFamily: font.serif, fontWeight: "700", fontSize: 34, lineHeight: 40, color: c.ink }}>{pounds(s.bars[at].pence)}</Text>
          <Text style={{ fontFamily: font.medium, fontSize: 16, color: c.ink }}>{s.name(at)}</Text>
        </View>
        {!!sub && <Caption>{sub}</Caption>}
      </View>

      <View style={{ height: HEIGHT, marginTop: 14, flexDirection: "row", borderBottomWidth: 1, borderBottomColor: c.stone }}>
        {s.bars.map((w, n) => (
          // The whole column is the target, not just the bar.
          <Pressable
            key={w.start}
            accessibilityRole="button"
            accessibilityState={{ selected: n === at }}
            accessibilityLabel={`${s.name(n)}, ${pounds(w.pence)}`}
            onPress={() => setPicked(n === last ? null : w.start)}
            style={{ flex: 1, alignItems: "center", justifyContent: "flex-end" }}
          >
            <View style={{ width: 24, height: w.pence > 0 ? Math.max(3, (w.pence / max) * HEIGHT) : 0, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: n === at ? c.spendPicked : c.spend }} />
          </Pressable>
        ))}
        {s.average > 0 && <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: (s.average / max) * HEIGHT - 1, borderTopWidth: 1.5, borderStyle: "dashed", borderColor: c.muted }} />}
      </View>
      {/* Under the picked bar, so the choice doesn't rest on colour alone. */}
      <View style={{ flexDirection: "row", height: 3 }}>
        {s.bars.map((w, n) => <View key={w.start} style={{ flex: 1, alignItems: "center" }}>{n === at && <View style={{ width: 24, height: 3, backgroundColor: c.ink }} />}</View>)}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", columnGap: 12, marginTop: 6 }}>
        <Caption>{s.from}</Caption>
        {s.average > 0 && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={{ width: 18, borderTopWidth: 1.5, borderStyle: "dashed", borderColor: c.muted }} />
            <Caption>{pounds(s.average)} average</Caption>
          </View>
        )}
        <Caption>{s.name(last)}</Caption>
      </View>

      <Press onPress={() => router.navigate("/spending")} accessibilityLabel={`What you bought${latestText ? `. Latest: ${latestText}` : ""}`} style={{ minHeight: 64, marginTop: 8, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 1, borderBottomColor: c.line, paddingVertical: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontFamily: font.medium, fontSize: 18, color: c.ink }}>What you bought</Text>
          {!!latestText && <Caption>Latest: {latestText}</Caption>}
        </View>
        <ChevronRight size={20} color={c.muted} />
      </Press>
    </View>
  )
}
