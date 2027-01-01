// What's been bought, for Home's chart and the Spending screen. The phone keeps no History of its own, so this reads
// every entry with facts from Supabase (as the web's Insights does) after each sync while one of those screens is open.
// The last read is kept on the phone, apart from the rest of its state, so it's there with no signal. What the phone
// hasn't sent yet counts straight away (withLocal in src/logic/spending.ts).
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useFocusEffect } from "expo-router"
import * as React from "react"
import { fetchFacts } from "../../../prototypes/shared/src/pantry-remote"
import type { FactRow } from "../../../prototypes/pantry-app/src/insights-model"
import { withLocal } from "../logic/spending"
import { demoFacts } from "./demo"
import type { PhoneState } from "./state"
import { useStore } from "./store"
import { DEMO } from "./supabase"
import { isNetworkError } from "./sync"

const KEY = "collca:facts:v1"
type Saved = { owner: string; rows: FactRow[] }

type Ctx = { rows: FactRow[] | null; error: string | null; refresh: () => void }
const SpendingContext = React.createContext<Ctx | null>(null)

export function SpendingProvider({ children }: { children: React.ReactNode }) {
  const { state, ready } = useStore()
  const owner = state.owner?.id
  const { outbox, factFixes, syncedAt } = state
  // Null until there's something to go on: a saved read, or one from Supabase.
  const [read, setRead] = React.useState<FactRow[] | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const local = React.useRef<Pick<PhoneState, "outbox" | "factFixes">>({ outbox, factFixes })
  // Only the newest read counts: an older one may have started before a tick went up.
  const turn = React.useRef(0)
  const readFor = React.useRef<string | null>(null)

  const keep = React.useCallback((rows: FactRow[], id: string) => {
    setRead(rows)
    if (!DEMO) AsyncStorage.setItem(KEY, JSON.stringify({ owner: id, rows } satisfies Saved)).catch(() => {})
  }, [])

  // Signing in, out or as someone else starts again. A layout effect, so it's done before the screens ask for a read.
  React.useLayoutEffect(() => {
    if (!ready) return
    turn.current++
    readFor.current = null
    setRead(null)
    setError(null)
    if (!owner) {
      AsyncStorage.removeItem(KEY).catch(() => {})
      return
    }
    if (DEMO) {
      setRead(demoFacts())
      return
    }
    let live = true
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        const saved = raw ? (JSON.parse(raw) as Saved) : null
        // A read from Supabase may have beaten it.
        if (live && saved?.owner === owner) setRead((now) => now ?? withLocal(saved.rows, local.current))
      })
      .catch(() => {})
    return () => { live = false }
  }, [ready, owner])

  // A tick leaves the outbox once it's sent, before the next read has it, so it's kept here as it goes by.
  React.useEffect(() => {
    local.current = { outbox, factFixes }
    setRead((now) => now && withLocal(now, local.current))
  }, [outbox, factFixes])

  const refresh = React.useCallback(() => {
    if (DEMO || !owner || !syncedAt || readFor.current === syncedAt) return
    readFor.current = syncedAt
    const mine = ++turn.current
    fetchFacts("2000-01-01")
      .then((rows) => {
        if (mine !== turn.current) return
        setError(null)
        keep(withLocal(rows.map((r) => ({ ...r, facts: Array.isArray(r.facts) ? (r.facts as FactRow["facts"]) : null })), local.current), owner)
      })
      .catch((e: unknown) => {
        if (mine !== turn.current) return
        // The next sync, or coming back to the screen, tries again.
        readFor.current = null
        setError(isNetworkError(e) ? "No signal. Your spending shows when you're back online." : "Couldn't load your spending. It tries again at the next sync.")
      })
  }, [owner, syncedAt, keep])

  const value = React.useMemo(() => ({ rows: read, error, refresh }), [read, error, refresh])
  return <SpendingContext value={value}>{children}</SpendingContext>
}

/** The rows, kept up to date while the screen using them is showing. */
export function useSpending() {
  const ctx = React.use(SpendingContext)
  if (!ctx) throw new Error("useSpending outside SpendingProvider")
  const { refresh } = ctx
  useFocusEffect(refresh)
  return ctx
}
