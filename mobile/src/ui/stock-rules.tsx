// An item's stock rules on its pantry page (1 Jan 2027, Isaac's ask), as in the web's item panel: a folded row that
// says them in a line and opens to change them. Minimum to keep isn't in here: it's a stepper above, used more often.
// Each change saves as it's made. Two of them lose something (open packs, use-by dates), so those offer Undo.
import { ChevronDown } from "lucide-react-native"
import * as React from "react"
import { Text, View } from "react-native"
import { cap, isBulk, plural, unitNames, type Item } from "../../../prototypes/pantry-app/src/model"
import { parseSize, sizeText, typeExplain, unitFrom } from "../../../prototypes/pantry-app/src/stock-rules"
import { useStore } from "../data/store"
import { datesOf, setHasUseBy, setRules, setType, typeOf } from "../logic/actions"
import { Caption, Field, Label, Press, Segmented, Stepper, Toggle } from "./kit"
import { font, useColours } from "./theme"

export function StockRules({ item }: { item: Item }) {
  const { change, say } = useStore()
  const c = useColours()
  const [open, setOpen] = React.useState(false)
  const [badSize, setBadSize] = React.useState(false)
  const { id } = item
  const name = item.name.toLowerCase()
  const bulk = isBulk(item)
  const [one, many] = unitNames(item)
  const size = sizeText(item)
  const dated = !item.noExpiry
  const weeks = item.useWithinWeeks ?? 0
  const summary = [bulk ? "Bulk" : "Counted", `${many}${size ? ` of ${size}` : ""}`, dated ? "has a use-by date" : "no use-by date"].join(" · ")

  const pickType = (type: Item["type"]) => {
    if (type === item.type) return
    const before = typeOf(item)
    const openN = item.open ?? 0
    change((s) => setType(s, id, type), { title: `${item.name}: ${type === "bulk" ? "Bulk" : "Counted"}`, detail: "Set on the phone" })
    if (type === "counted" && openN) {
      say(`${openN === 1 ? `The open ${one} now counts` : `The ${openN} open ${many} now count`} as whole.`, () =>
        change((s) => setRules(s, id, before), { title: `${item.name}: Bulk again` }))
    }
  }
  const pickDated = (on: boolean) => {
    const before = datesOf(item)
    const had = (item.useBy ?? []).filter(Boolean).length
    change((s) => setHasUseBy(s, id, on), { title: on ? `${item.name} has a use-by date` : `${item.name}: no use-by dates`, detail: "Set on the phone" })
    if (!on && had) {
      say(`Took off ${had === 1 ? "its use-by date" : `its ${had} use-by dates`}.`, () =>
        change((s) => setRules(s, id, before), { title: `Put back the use-by ${had === 1 ? "date" : "dates"} of ${name}` }))
    }
  }
  const saveUnit = (text: string) => {
    const unit = unitFrom(text)
    if (unit?.[0] === item.unit?.[0]) return
    change((s) => setRules(s, id, { unit }), { title: unit ? `${item.name}: counted in ${unit[1]}` : `${item.name}: no unit`, detail: "Set on the phone" })
  }
  const saveSize = (text: string) => {
    const packSize = text.trim() ? parseSize(text) : undefined
    setBadSize(packSize === null)
    if (packSize === null) return false
    if (packSize?.amount === item.packSize?.amount && packSize?.measure === item.packSize?.measure) return
    change((s) => setRules(s, id, { packSize }), { title: packSize ? `${item.name}: ${text.trim()} each` : `${item.name}: no size`, detail: "Set on the phone" })
  }

  return (
    <View style={{ borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.line }}>
      <Press
        onPress={() => setOpen((o) => !o)}
        accessibilityLabel={`Stock rules: ${summary}`}
        accessibilityState={{ expanded: open }}
        style={{ minHeight: 64, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 12 }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Label>Stock rules</Label>
          <Caption>{summary}</Caption>
        </View>
        <ChevronDown size={20} color={c.ink} style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }} />
      </Press>

      {open && (
        <View style={{ gap: 20, paddingTop: 8, paddingBottom: 20 }}>
          <View style={{ gap: 8 }}>
            <Label>How you use it</Label>
            <Segmented label="How you use it" value={item.type} onChange={pickType} options={[{ value: "counted", label: "Counted" }, { value: "bulk", label: "Bulk" }]} />
            <Caption>{typeExplain(item)}</Caption>
          </View>

          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: "row", gap: 12 }}>
              <View style={{ flex: 1 }}>
                <SavedField label="Unit" value={item.unit?.[0] ?? ""} onSave={saveUnit} placeholder="e.g. bag" autoCapitalize="none" />
              </View>
              <View style={{ flex: 1 }}>
                <SavedField label="Size of each" value={size} onSave={saveSize} placeholder="e.g. 350 g" autoCapitalize="none" autoCorrect={false} />
              </View>
            </View>
            {badSize && <Caption accessibilityLiveRegion="polite" colour={c.ink}>Use grams or millilitres, like 350 g or 1.5 kg.</Caption>}
          </View>

          <Toggle
            label="Has a use-by date"
            caption={dated ? `${cap(many)} can have use-by dates.` : "Off, so no use-by dates are kept."}
            value={dated}
            onChange={pickDated}
          />

          {bulk && dated && (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <Text style={{ flex: 1, fontFamily: font.medium, fontSize: 16, color: c.ink }}>Use within, once open</Text>
                <Stepper
                  label="Weeks to use within, once open"
                  value={weeks}
                  max={52}
                  display={weeks ? plural(weeks, "week") : "Off"}
                  onChange={(w) => change((s) => setRules(s, id, { useWithinWeeks: w || undefined }), { title: w ? `${item.name}: use within ${plural(w, "week")} once open` : `${item.name}: no use-within time`, detail: "Set on the phone", key: `within:${id}` })}
                />
              </View>
              <Caption>
                {weeks
                  ? `When you open a ${one}, its use-by becomes the printed date or ${plural(weeks, "week")} from opening, whichever is sooner.`
                  : `Off, so opening a ${one} doesn't change its use-by date.`}
              </Caption>
            </View>
          )}
        </View>
      )}
    </View>
  )
}

/**
 * A field saved when you leave it: on Done, on tapping elsewhere, and when it goes from the screen (Back or folding the
 * row can take it away with no blur). `onSave` answers false to keep what was typed in the field, for you to fix.
 */
function SavedField({ value, onSave, ...p }: { label: string; value: string; onSave: (text: string) => void | false; placeholder: string; autoCapitalize?: "none"; autoCorrect?: boolean }) {
  const [draft, setDraft] = React.useState<string | null>(null)
  const latest = React.useRef({ draft, onSave })
  latest.current = { draft, onSave }
  const save = () => {
    const { draft: text, onSave: keep } = latest.current
    latest.current.draft = null
    return text !== null && keep(text) === false
  }
  React.useEffect(() => () => void save(), [])
  return (
    <Field
      {...p}
      value={draft ?? value}
      onChangeText={setDraft}
      onBlur={() => !save() && setDraft(null)}
      returnKeyType="done"
    />
  )
}
