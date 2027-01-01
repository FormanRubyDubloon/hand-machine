// What's been bought, for Home's chart and the Spending screen. The phone keeps no History of its own, so this reads
// every entry with facts from Supabase (as the web's Insights does) after each sync while one of those screens is open.
// The last read is kept on the phone, apart from the rest of its state, so it's there with no signal. What the phone
// hasn't sent yet counts straight away (withLocal in src/logic/spending.ts).
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useFocusEffect } from "expo-router"
import * as React from "react"
import { fetchFacts, fetchUndoCopies } from "../../../prototypes/shared/src/pantry-remote"
import { goneItems, lastNames, type FactRow } from "../../../prototypes/pantry-app/src/insights-model"
import { withLocal } from "../logic/spending"
import { demoFacts } from "./demo"
import type { HistoryEntry, PhoneState } from "./state"
import { useStore } from "./store"
import { DEMO } from "./supabase"
import { isNetworkError } from "./sync"

const KEY = "collca:facts:v1"
/** `names`: what deleted items were called, by id. */
type Saved = { owner: string; rows: FactRow[]; names?: Record<string, string> }

type Ctx = { rows: FactRow[] | null; names: Record<string, string>; error: string | null; refresh: () => void }
const SpendingContext = React.createContext<Ctx | null>(null)

export function SpendingProvider({ children }: { children: React.ReactNode }) {
  const { state, ready } = useStore()
  const owner = state.owner?.id
  const { outbox, factFixes, syncedAt, items } = state
  // Null until there's something to go on: a saved read, or one from Supabase.
  const [read, setRead] = React.useState<FactRow[] | null>(null)
  const [names, setNames] = React.useState<Record<string, string>>({})
  const [error, setError] = React.useState<string | null>(null)
  const local = React.useRef<Pick<PhoneState, "outbox" | "factFixes">>({ outbox, factFixes })
  // Only the newest read counts: an older one may have started before a tick went up.
  const turn = React.useRef(0)
  const readFor = React.useRef<string | null>(null)

  const pantry = React.useRef(items)
  const known = React.useRef(names)
  React.useLayoutEffect(() => {
    pantry.current = items
    known.current = names
  }, [items, names])

  const keep = React.useCallback((rows: FactRow[], id: string, found = known.current) => {
    setRead(rows)
    setNames(found)
    if (!DEMO) AsyncStorage.setItem(KEY, JSON.stringify({ owner: id, rows, names: found } satisfies Saved)).catch(() => {})
  }, [])

  // Signing in, out or as someone else starts again. A layout effect, so it's done before the screens ask for a read.
  React.useLayoutEffect(() => {
    if (!ready) return
    turn.current++
    readFor.current = null
    setRead(null)
    setNames({})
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
        if (!live || saved?.owner !== owner) return
        setRead((now) => now ?? withLocal(saved.rows, local.current))
        setNames((now) => ({ ...saved.names, ...now }))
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
        const all = withLocal(rows.map((r) => ({ ...r, facts: Array.isArray(r.facts) ? (r.facts as FactRow["facts"]) : null })), local.current)
        keep(all, owner)
        // Deleted items keep their last name. One that can't be found shows as a removed item.
        const ids = goneItems(all, pantry.current).filter((id) => !known.current[id])
        if (!ids.length) return
        fetchUndoCopies(ids)
          .then((copies) => {
            if (mine === turn.current) keep(withLocal(all, local.current), owner, { ...known.current, ...lastNames(ids, copies as Pick<HistoryEntry, "undo">[]) })
          })
          .catch(() => {})
      })
      .catch((e: unknown) => {
        if (mine !== turn.current) return
        // The next sync, or coming back to the screen, tries again.
        readFor.current = null
        setError(isNetworkError(e) ? "No signal. Your spending shows when you're back online." : "Couldn't load your spending. It tries again at the next sync.")
      })
  }, [owner, syncedAt, keep])

  const value = React.useMemo(() => ({ rows: read, names, error, refresh }), [read, names, error, refresh])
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

/** What deleted items were called, by id, without asking for a read: for each line of the list. */
export const useDeletedNames = () => React.use(SpendingContext)?.names ?? {}
