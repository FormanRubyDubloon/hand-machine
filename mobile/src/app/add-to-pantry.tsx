// A one-off on the list (not a pantry item) made into one (Isaac, 31 Dec 2026), as the web list's Add item does: its name,
// where it lives and a minimum. It keeps its row, its amount and any ticks. If the pantry has the name already, it offers
// that item in the one-off's place. Everything else is on the item's pantry page afterwards.
import { router, useLocalSearchParams } from "expo-router"
import * as React from "react"
import { ScrollView, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { cap, locationLabel, matchesName, type Location } from "../../../prototypes/pantry-app/src/model"
import { useStore } from "../data/store"
import { addOneOffToPantry, useInstead } from "../logic/actions"
import { rowsOf } from "../logic/list"
import { count } from "../logic/phrases"
import { Body, Button, Caption, Chip, Field, InfoBox, Label, Press, Stepper } from "../ui/kit"
import { LOCATIONS } from "../ui/locations"
import { AboveKeyboard } from "../ui/price-field"
import { SheetHeader } from "../ui/sheet"
import { font, useColours } from "../ui/theme"

export default function AddToPantry() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { state, change, say } = useStore()
  const c = useColours()
  const insets = useSafeAreaInsets()
  const item = state.items[id]
  const row = rowsOf(state).find((r) => r.id === id)
  const [name, setName] = React.useState(item?.name ?? "")
  const [location, setLocation] = React.useState<Location | undefined>(item?.location)
  const [target, setTarget] = React.useState(item?.target ?? 0)
  // "Add as a separate item" was chosen for this pantry item.
  const [separate, setSeparate] = React.useState<string | null>(null)

  if (!item?.oneOff) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <SheetHeader title="Add to pantry" />
        <Body style={{ padding: 20 }}>{item ? `${item.name} is in your pantry now.` : "This isn't on the list any more."}</Body>
      </View>
    )
  }

  const typed = cap(name.trim())
  const same = typed ? Object.values(state.items).find((i) => !i.oneOff && matchesName(i, typed)) : undefined
  const missing = [!typed && "a name", !location && "a location"].filter(Boolean).join(" and ")

  const save = () => {
    if (!typed || !location) return
    change((s) => addOneOffToPantry(s, id, { name: typed, location, target }), { title: `Added ${typed} to the pantry`, detail: "From the shopping list on the phone" })
    router.back()
    say(`Added ${typed.toLowerCase()} to your pantry. It's still on your list.`)
  }
  const swap = (itemId: string, itemName: string) => {
    // Anything ticked off already moves over with it, so it counts as bought.
    change((s) => useInstead(s, id, itemId), { title: `Put ${itemName} on the shopping list`, detail: `In place of the one-off "${item.name}"`, counts: { as: "shop" } })
    router.back()
    say(`${itemName} from your pantry is on the list instead.`)
  }

  return (
    <AboveKeyboard>
      <SheetHeader title="Add to pantry" noDone />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 6, paddingBottom: 24, gap: 24 }} keyboardShouldPersistTaps="handled">
        <Field label="Name" value={name} onChangeText={setName} returnKeyType="done" />

        {same && separate !== same.id && (
          <InfoBox>
            <Body>
              You already have <Text style={{ fontFamily: font.bold }}>{same.name}</Text>: {same.inStock ? `${count(same, same.inStock)} in stock` : "none in stock"}{same.location ? ` · ${locationLabel(same.location)}` : ""}.
            </Body>
            <Button label={`Use ${same.name} instead`} onPress={() => swap(same.id, same.name)} />
            <Press fade onPress={() => setSeparate(same.id)} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontFamily: font.medium, fontSize: 16, color: c.ink, textDecorationLine: "underline" }}>Add as a separate item</Text>
            </Press>
          </InfoBox>
        )}

        <View style={{ gap: 8 }}>
          <Label>Location</Label>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {LOCATIONS.filter((l) => l.value !== "none").map((l) => (
              <Chip key={l.value} label={l.label} on={location === l.value} onPress={() => setLocation(l.value as Location)} />
            ))}
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Label>Minimum to keep</Label>
            <Caption>{target ? "A Staple: it goes on the list when you have fewer." : "Above 0 makes it a Staple."}</Caption>
          </View>
          <Stepper label="Minimum to keep" value={target} onChange={setTarget} />
        </View>

        {/* Says plainly that this isn't a tick-off. */}
        <Caption>{row?.done ? "It stays ticked off on your list." : "It stays on your list, still to get."} Its price, stores and notes are on its page in Pantry.</Caption>
      </ScrollView>
      <View style={{ gap: 10, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 12, borderTopWidth: 1, borderTopColor: c.line }}>
        {!!missing && <Caption>To add it, give it {missing}.</Caption>}
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Button kind="secondary" label="Cancel" onPress={() => router.back()} style={{ flex: 1 }} />
          <Button label="Add to pantry" disabled={!!missing} onPress={save} style={{ flex: 1.4 }} />
        </View>
      </View>
    </AboveKeyboard>
  )
}
