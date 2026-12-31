// A price each, in pounds, on the number pad (31 Dec 2026). Used where a tick-off asks for a missing price. The decimal
// point is put in for you (typePrice), so the pad has no point key.
import * as React from "react"
import { Text, View, useWindowDimensions, KeyboardAvoidingView, Platform } from "react-native"
import { tidyPrice, typePrice } from "../../../prototypes/shared/src/price-entry"
import { Field, type FieldRef } from "./kit"
import { font, useColours } from "./theme"

export function PriceField({ value, onChangeText, label, autoFocus, onSubmit, ref }: {
  value: string; onChangeText: (text: string) => void; label: string; autoFocus?: boolean; onSubmit?: () => void; ref?: React.Ref<FieldRef>
}) {
  const c = useColours()
  return (
    <View style={{ justifyContent: "center" }}>
      <Field
        ref={ref}
        value={value}
        onChangeText={(t) => onChangeText(typePrice(value, t))}
        onBlur={() => onChangeText(tidyPrice(value))}
        accessibilityLabel={label}
        placeholder="0.00"
        keyboardType="number-pad"
        inputMode="numeric"
        autoFocus={autoFocus}
        onSubmitEditing={onSubmit}
        style={{ paddingLeft: 32, fontSize: 20, fontFamily: font.medium }}
      />
      <Text aria-hidden pointerEvents="none" style={{ position: "absolute", left: 14, fontFamily: font.medium, fontSize: 20, color: c.muted }}>£</Text>
    </View>
  )
}

/**
 * Keeps a sheet's buttons above the keyboard. A sheet starts below the top of the screen, which KeyboardAvoidingView
 * doesn't know, so the gap is measured and added.
 */
export function AboveKeyboard({ children }: { children: React.ReactNode }) {
  const c = useColours()
  const { height } = useWindowDimensions()
  const [own, setOwn] = React.useState(height)
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }} onLayout={(e) => setOwn(e.nativeEvent.layout.height)}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Math.max(0, height - own)} style={{ flex: 1 }}>
        {children}
      </KeyboardAvoidingView>
    </View>
  )
}
