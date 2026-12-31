// SETTINGS (full screen, from ☰): account, colour theme, light or dark, stores, asking for aisles, tags, how syncing is going, and Sign out.
import Constants from "expo-constants"
import { router } from "expo-router"
import { ChevronRight } from "lucide-react-native"
import * as React from "react"
import { Modal, ScrollView, Text, View, useColorScheme } from "react-native"
import { DEMO } from "../../data/supabase"
import { useStore } from "../../data/store"
import type { Theme } from "../../data/state"
import { initials, plural, whenText } from "../../logic/phrases"
import { addTag } from "../../logic/actions"
import { shopAtText } from "../../logic/shop-at"
import { Button, Caption, Field, Label, Press, Segmented, Toggle } from "../../ui/kit"
import { useLeaveSettings } from "../../ui/leave-settings"
import { SheetHeader } from "../../ui/sheet"
import { SuggestStoreToggle } from "../../ui/where-card"
import { THEMES, font, radius, useColourTheme, useColours } from "../../ui/theme"
import { COLOUR_THEMES, type ColourTheme } from "../../../../prototypes/shared/src/colour-theme"

/**
 * A small fixed drawing of a colour theme, in that theme's own colours: the tab underline, a primary bar,
 * and a line of text with an Out dot. Decoration: the row's name and description carry the meaning.
 */
function ThemeTile({ theme, dark }: { theme: ColourTheme; dark: boolean }) {
  const t = THEMES[theme][dark ? "dark" : "light"]
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 56, height: 56, borderRadius: radius.base, borderWidth: 1, borderColor: t.line, backgroundColor: t.bg, padding: 8, gap: 7, overflow: "hidden" }}>
      <View style={{ width: 18, height: 3, backgroundColor: t.navActive }} />
      <View style={{ height: 9, borderRadius: 2, backgroundColor: t.primary }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <View style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: t.ink }} />
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.statusOut }} />
      </View>
    </View>
  )
}

function ColourThemeRow({ theme, name, description, on, dark, onPress }: { theme: ColourTheme; name: string; description: string; on: boolean; dark: boolean; onPress: () => void }) {
  const c = useColours()
  return (
    <Press
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      accessibilityLabel={name}
      accessibilityHint={description}
      onPress={onPress}
      style={{ minHeight: 76, flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10, borderBottomWidth: 1, borderColor: c.line }}
    >
      <ThemeTile theme={theme} dark={dark} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: font.semibold, fontSize: 17, color: c.ink }}>{name}</Text>
        <Caption>{description}</Caption>
      </View>
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? c.primary : c.input, alignItems: "center", justifyContent: "center" }}>
        {on && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.primary }} />}
      </View>
    </Press>
  )
}

export default function Settings() {
  const { state, local, change, say, status, online, pending, syncNow, signOut, setColourTheme } = useStore()
  const colourTheme = useColourTheme()
  const system = useColorScheme()
  const [tag, setTag] = React.useState("")
  const c = useColours()
  const [asking, setAsking] = React.useState(false)
  const leave = useLeaveSettings()
  const email = state.owner?.email ?? ""
  const offline = !online || status === "offline"
  const syncLine = status === "syncing"
    ? "Syncing…"
    : offline
      ? pending ? `No signal. ${plural(pending, "change")} saved on this phone.` : "No signal. Everything here is saved on this phone."
      : status === "error"
        ? "The last sync didn't go through. It tries again by itself."
        : state.syncedAt ? `Up to date. Last synced ${whenText(state.syncedAt)}.` : "Not synced yet."
  const themeNote = state.theme === "system" ? `Follows your phone. It's ${system === "dark" ? "dark" : "light"} right now.` : state.theme === "dark" ? "Dark, whatever your phone is set to." : "Light, whatever your phone is set to."

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <SheetHeader title="Settings" full onDone={() => leave(tag.trim())} />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 24, paddingBottom: 48 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: c.primary, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: font.bold, fontSize: 18, color: c.onPrimary }}>{initials(email)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Caption>Signed in as</Caption>
            <Text style={{ fontFamily: font.medium, fontSize: 17, color: c.ink }}>{email}</Text>
          </View>
        </View>

        <View style={{ gap: 8 }}>
          <Label>Colour theme</Label>
          <View accessibilityRole="radiogroup" accessibilityLabel="Colour theme" style={{ borderTopWidth: 1, borderColor: c.line }}>
            {COLOUR_THEMES.map((t) => (
              <ColourThemeRow key={t.value} theme={t.value} name={t.name} description={t.description} on={t.value === colourTheme} dark={c.isDark} onPress={() => setColourTheme(t.value)} />
            ))}
          </View>
          <Caption>Saved to your account, so Collca on the web uses it too.</Caption>
        </View>

        <View style={{ gap: 8 }}>
          <Label>Light or dark</Label>
          <Segmented<Theme> label="Light or dark" value={state.theme} onChange={(t) => local((s) => ({ ...s, theme: t }))} options={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }, { value: "system", label: "Auto" }]} />
          <Caption>{themeNote}</Caption>
        </View>

        <View style={{ gap: 8 }}>
          <Label>Shopping</Label>
          <Press onPress={() => router.push("/settings/stores")} style={{ minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12, borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.line }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: font.medium, fontSize: 18, color: c.ink }}>Stores</Text>
              <Caption>{plural(state.stores.length, "store")} · shopping at {shopAtText(state).replace(/^(All|No) /, (m) => m.toLowerCase())}</Caption>
            </View>
            <ChevronRight size={22} color={c.muted} />
          </Press>
          {/* Batch 4, 24 Nov 2026: kept on this phone, not synced. */}
          <Toggle
            label="Ask for the aisle after ticking off"
            caption={state.noAislePrompt ? "Off. Set an item's aisle from the item, or from the store's Aisles." : "When something has no aisle in the store you're in."}
            value={!state.noAislePrompt}
            onChange={(on) => local((s) => ({ ...s, noAislePrompt: on ? undefined : true }))}
          />
          <Toggle
            label="Ask for a missing price after ticking off"
            caption={state.noPricePrompt ? "Off. Set prices in Collca on the web, or ask Claude." : "When something has no price, so your spending counts it."}
            value={!state.noPricePrompt}
            onChange={(on) => local((s) => ({ ...s, noPricePrompt: on ? undefined : true }))}
          />
          <SuggestStoreToggle />
        </View>

        <View style={{ gap: 8 }}>
          <Label>Tags</Label>
          <Caption>{plural(state.categories.length, "tag")}. Give items their tags, and rename or remove tags, in Collca on the web.</Caption>
          <Field label="Add a tag" value={tag} onChangeText={setTag} placeholder="e.g. World foods" />
          <Button
            kind="secondary"
            label="Add"
            disabled={!tag.trim()}
            onPress={() => {
              const made = addTag(state, tag)
              if (!made) return say(`There's already a tag called ${tag.trim()}.`)
              change(() => made.state, { title: `Added a tag: ${tag.trim()}` })
              say(`Added the tag ${tag.trim()}.`)
              setTag("")
            }}
          />
        </View>

        <View style={{ gap: 8 }}>
          <Label>Sync</Label>
          <Text accessibilityLiveRegion="polite" style={{ fontFamily: font.regular, fontSize: 16, lineHeight: 22, color: c.ink }}>{syncLine}</Text>
          <Caption>Changes go to your pantry by themselves, and changes from Collca on the web and Claude arrive by themselves.</Caption>
          {(status === "error" || (pending > 0 && !offline)) && <Button kind="secondary" height={44} label="Try now" onPress={() => void syncNow()} />}
        </View>

        <Button kind="danger" label="Sign out" onPress={() => setAsking(true)} />
        <Caption style={{ textAlign: "center" }}>Collca {Constants.expoConfig?.version ?? "0.1"} · {DEMO ? "Demo" : "TestFlight"}</Caption>
      </ScrollView>

      <SignOutDialog
        open={asking}
        pending={pending}
        canSync={!offline}
        onCancel={() => setAsking(false)}
        onSyncOut={async () => {
          const ok = await syncNow()
          if (ok) {
            setAsking(false)
            await signOut()
          }
        }}
        onOut={async () => {
          setAsking(false)
          await signOut()
        }}
      />
    </View>
  )
}

function SignOutDialog({ open, pending, canSync, onCancel, onSyncOut, onOut }: { open: boolean; pending: number; canSync: boolean; onCancel: () => void; onSyncOut: () => void; onOut: () => void }) {
  const c = useColours()
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: 16 }}>
        <View accessibilityRole="alert" style={{ backgroundColor: c.bg, borderRadius: radius.dialog, padding: 20, gap: 12 }}>
          <Text accessibilityRole="header" style={{ fontFamily: font.semibold, fontSize: 20, color: c.ink }}>Sign out of Collca?</Text>
          <Text style={{ fontFamily: font.regular, fontSize: 16, lineHeight: 22, color: c.ink }}>
            {pending ? `${plural(pending, "change")} haven't synced yet. If you sign out now, they will be lost.` : "Everything is synced. Your pantry stays safe, and you can sign in again any time."}
          </Text>
          {pending > 0 && canSync && <Button label="Sync, then sign out" onPress={onSyncOut} />}
          <Button kind={pending ? "danger" : "primary"} label={pending ? "Sign out and lose changes" : "Sign out"} onPress={onOut} />
          <Button kind="quiet" label="Cancel" onPress={onCancel} />
        </View>
      </View>
    </Modal>
  )
}
