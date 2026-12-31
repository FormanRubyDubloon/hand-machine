// Shop at (sheet; Isaac, 31 Dec 2026): whose items the list shows, as Shop at in Collca on the web. All stores is the
// default, any number of stores can be picked together, and No store is picked on its own. Each tap applies at once and
// the sheet stays open until Done. With one store the list follows its aisles; otherwise it goes A to Z.
import { router } from "expo-router"
import { Check } from "lucide-react-native"
import * as React from "react"
import { ScrollView, Text, View } from "react-native"
import { useStore } from "../data/store"
import { addStore, chooseStores } from "../logic/actions"
import { rowsOf } from "../logic/list"
import { NO_STORE, oneStore, showsAt, toggleShopAt } from "../logic/shop-at"
import { Button, Caption, Field, Press } from "../ui/kit"
import { SheetHeader } from "../ui/sheet"
import { SuggestStoreToggle } from "../ui/where-card"
import { font, radius, useColours } from "../ui/theme"

export default function Stores() {
  const { state, change, local, say } = useStore()
  const c = useColours()
  const [name, setName] = React.useState("")
  const rows = rowsOf(state)
  const one = oneStore(state)

  const row = (id: string | null, label: string) => {
    const on = id === null ? !state.shopAt.length : state.shopAt.includes(id)
    const left = rows.filter((r) => !r.done && !r.ordered && showsAt(r.item, id === null ? [] : [id])).length
    // All stores and No store replace whatever was picked, so they're round; stores tick on and off together.
    const alone = id === null || id === NO_STORE
    return (
      <Press
        key={id ?? "all"}
        accessibilityRole={alone ? "radio" : "checkbox"}
        accessibilityState={{ checked: on }}
        accessibilityLabel={`${label}, ${left} left`}
        onPress={() => local((s) => chooseStores(s, id === null ? [] : toggleShopAt(s.shopAt, id)))}
        style={{ minHeight: 60, flexDirection: "row", alignItems: "center", gap: 14, borderBottomWidth: 1, borderBottomColor: c.line, paddingVertical: 8 }}
      >
        <View style={{ width: 26, height: 26, borderRadius: alone ? 13 : radius.base, borderWidth: 1.5, borderColor: on ? c.primary : c.stone, backgroundColor: on ? c.primary : c.panel, alignItems: "center", justifyContent: "center" }}>
          {on && <Check size={17} color={c.onPrimary} strokeWidth={3} />}
        </View>
        <Text style={{ flex: 1, fontFamily: on ? font.bold : font.medium, fontSize: 18, color: c.ink }}>{label}</Text>
        <Text style={{ fontFamily: font.regular, fontSize: 15, color: c.muted }}>{left}</Text>
      </Press>
    )
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <SheetHeader title="Shop at" />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }} keyboardShouldPersistTaps="handled">
        <View>
          {row(null, "All stores")}
          {state.stores.map((s) => row(s.id, s.name))}
          {row(NO_STORE, "No store")}
        </View>
        <Caption>
          {one
            ? one.noAisleNumbers ? `${one.name} has no aisle numbers, so its list goes A to Z.` : `The list follows the aisles at ${one.name}.`
            : "The list goes A to Z. Pick one store to follow its aisles and be asked where things are."}
        </Caption>
        {one && !one.noAisleNumbers && (
          <Button kind="secondary" label={`Edit aisles at ${one.name}`} onPress={() => { router.back(); router.push({ pathname: "/settings/store/[id]", params: { id: one.id } }) }} />
        )}
        <SuggestStoreToggle />
        <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
          <Field style={{ flex: 1 }} value={name} onChangeText={setName} placeholder="Add a store" accessibilityLabel="New store name" />
          <Button
            label="Add"
            height={48}
            disabled={!name.trim()}
            onPress={() => {
              const made = addStore(state, name)
              if (!made) return
              // Shopping there from now on, by itself, as before.
              change(() => chooseStores(made.state, [made.id]))
              setName("")
              say(`Added ${name.trim()}. Its aisles fill in as you tick things off there.`)
            }}
          />
        </View>
        <Caption>Store changes go to your pantry by themselves.</Caption>
      </ScrollView>
    </View>
  )
}
