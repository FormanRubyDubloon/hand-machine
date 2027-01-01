// What did they cost? (31 Dec 2026): after Got all, the things ticked off that have no price, with a price each to fill
// in. Fill in any of them; Not now leaves them all. One thing on its own uses the aisle sheet instead (src/app/aisle.tsx).
import { router, useLocalSearchParams } from "expo-router"
import * as React from "react"
import { ScrollView, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { money } from "../../../prototypes/pantry-app/src/model"
import { useStore } from "../data/store"
import { restoreAll } from "../logic/actions"
import { count, plural } from "../logic/phrases"
import { setPrices, toPence } from "../logic/prices"
import { Button, Caption } from "../ui/kit"
import { AboveKeyboard, PriceField } from "../ui/price-field"
import { SheetHeader } from "../ui/sheet"
import { font, useColours } from "../ui/theme"

export default function Prices() {
  // `before`: what each row had before the Got all, and `name` what it said it got, for Undo (this covers its toast).
  const { ids, before, name = "" } = useLocalSearchParams<{ ids: string; before: string; name: string }>()
  const { state, change, say } = useStore()
  const c = useColours()
  const insets = useSafeAreaInsets()
  const [text, setText] = React.useState<Record<string, string>>({})
  const items = (ids ?? "").split(",").map((id) => state.items[id]).filter(Boolean)

  const prices = Object.fromEntries(items.map((i) => [i.id, toPence(text[i.id] ?? "")] as const).filter(([, p]) => p !== undefined))
  const given = Object.keys(prices).length
  // Something typed that isn't a price.
  const wrong = items.some((i) => text[i.id]?.trim() && toPence(text[i.id]) === undefined)

  const save = () => {
    const names = items.filter((i) => prices[i.id]).map((i) => `${i.name} ${money(prices[i.id]!)}`)
    change((s) => setPrices(s, prices), { title: `Set ${plural(given, "price")} on the phone`, detail: names.join(", ") })
    router.back()
    say(`Saved ${plural(given, "price")}.`, () =>
      change((s) => setPrices(s, Object.fromEntries(Object.keys(prices).map((id) => [id, undefined]))), { title: `Took ${plural(given, "price")} off again` }))
  }
  const undoTicks = () => {
    change((s) => restoreAll(s, JSON.parse(before) as Record<string, number>), { title: `Took ${name.toLowerCase()} off what you got`, counts: { as: "shop" } })
    router.back()
    say(`Undone: ${name.toLowerCase()} not ticked off.`)
  }

  return (
    <AboveKeyboard>
      <View style={{ paddingTop: 10 }}>
        <SheetHeader title="What did they cost?" noDone />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 20 }} keyboardShouldPersistTaps="handled">
        <Caption style={{ fontSize: 15, paddingBottom: 8 }}>{plural(items.length, "thing")} you got {items.length === 1 ? "has" : "have"} no price. Fill in the ones you know, for one of each.</Caption>
        {items.map((i, at) => {
          const got = state.shop?.rows[i.id]?.got ?? 0
          return (
            <View key={i.id} style={{ minHeight: 72, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 1, borderBottomColor: c.line, paddingVertical: 10 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontFamily: font.medium, fontSize: 18, color: c.ink }}>{i.name}</Text>
                {got > 0 && <Caption>Got {count(i, got)}{got > 1 && prices[i.id] ? ` · ${money(prices[i.id]! * got)}` : ""}</Caption>}
              </View>
              <View style={{ width: 120 }}>
                <PriceField autoFocus={at === 0} label={`Price each for ${i.name.toLowerCase()}, in pounds`} value={text[i.id] ?? ""} onChangeText={(t) => setText((x) => ({ ...x, [i.id]: t }))} />
              </View>
            </View>
          )
        })}
        {wrong && <Caption accessibilityLiveRegion="polite" style={{ paddingTop: 12 }}>Type prices like 1.20.</Caption>}
      </ScrollView>
      <View style={{ flexDirection: "row", gap: 12, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 12, borderTopWidth: 1, borderTopColor: c.line }}>
        <Button kind="secondary" label="Undo" accessibilityLabel={`Undo ticking off ${name.toLowerCase()}`} onPress={undoTicks} style={{ flex: 1 }} />
        {given || wrong
          ? <Button kind="primary" label="Save" disabled={wrong} onPress={save} style={{ flex: 1 }} />
          : <Button kind="secondary" label="Not now" onPress={() => router.back()} style={{ flex: 1 }} />}
      </View>
    </AboveKeyboard>
  )
}
