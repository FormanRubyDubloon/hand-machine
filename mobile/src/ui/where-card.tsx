// "Are you at Tesco?" (Isaac, 31 Dec 2026): shown at the top of Home and the List when the app opens somewhere it knows
// a store is, and the list isn't already on that store. Yes picks the store; No forgets it here; the cross puts it away
// until the app is next opened. With stores close together it offers each of them.
import { router } from "expo-router"
import { MapPin, X } from "lucide-react-native"
import { Text, View } from "react-native"
import { useStore } from "../data/store"
import { useWhere } from "../data/where"
import { chooseStores } from "../logic/actions"
import { notHere, whereQuestion } from "../logic/places"
import { Button, InfoBox, Press, Toggle } from "./kit"
import { font, useColours } from "./theme"

export function WhereCard({ toList }: { toList?: boolean }) {
  const { state, local, say } = useStore()
  const { suggested, fix, close } = useWhere()
  const c = useColours()
  if (!suggested.length || !fix) return null
  const one = suggested.length === 1

  const yes = (id: string, name: string) => {
    local((s) => chooseStores(s, [id]))
    say(`Shopping at ${name}.`)
    if (toList) router.navigate("/list")
  }
  const no = () => {
    const { places, notPlaces } = state
    local((s) => notHere(s, suggested.map((x) => x.id), fix))
    say(`Won't suggest ${one ? suggested[0].name : "those"} here.`, () => local((s) => ({ ...s, places, notPlaces })))
  }

  return (
    <InfoBox>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <MapPin size={20} color={c.ink} strokeWidth={2} />
        <Text accessibilityRole="header" style={{ flex: 1, fontFamily: font.semibold, fontSize: 18, lineHeight: 23, color: c.ink }}>{whereQuestion(suggested)}</Text>
        <Press fade onPress={close} accessibilityLabel="Close" style={{ width: 44, height: 44, margin: -8, alignItems: "center", justifyContent: "center" }}>
          <X size={20} color={c.muted} />
        </Press>
      </View>
      <View style={{ flexDirection: one ? "row" : "column", gap: 10 }}>
        {suggested.map((s) => (
          <Button key={s.id} height={48} label={one ? "Yes, shop here" : s.name} accessibilityLabel={`Shop at ${s.name}`} onPress={() => yes(s.id, s.name)} style={one ? { flex: 1 } : undefined} />
        ))}
        <Button kind="secondary" height={48} label={one ? "No" : suggested.length === 2 ? "Neither" : "None of these"} accessibilityLabel={`No, I'm not at ${one ? suggested[0].name : "any of these"}`} onPress={no} />
      </View>
    </InfoBox>
  )
}

/** The switch, in Settings and in Shop at. Off until it's turned on, which is when iOS asks about location. */
export function SuggestStoreToggle() {
  const { state, local, say } = useStore()
  const { problem, turnOn } = useWhere()
  const on = !!state.suggestStore
  return (
    <Toggle
      label="Suggest the store I'm in"
      caption={
        problem === "denied"
          ? "Location is off for Collca. Turn it on in your iPhone's Settings."
          : problem === "rough"
            ? "Collca only gets a rough area. Turn on Precise Location for it in your iPhone's Settings."
          : "Learns where a store is when you tick things off with only that store picked. Uses your location only while the app is open, and keeps it on this phone."
      }
      value={on}
      onChange={(want) => {
        if (!want) return local((s) => ({ ...s, suggestStore: undefined }))
        void turnOn().then((ok) => {
          if (!ok) say("Location is off for Collca. Turn it on in your iPhone's Settings.")
        })
      }}
    />
  )
}
