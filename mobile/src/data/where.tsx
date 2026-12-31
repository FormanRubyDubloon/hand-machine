// Where you are, for suggesting the store you're in (src/logic/places.ts has the rules). The phone is asked only while
// the app is open: when it opens or comes back to the front, and when you tick something off with one store picked.
// Nothing is asked until "Suggest the store I'm in" is turned on, and the answer never leaves the phone.
import * as Location from "expo-location"
import * as React from "react"
import { AppState } from "react-native"
import { learnPlace, storesHere, usable, type Fix } from "../logic/places"
import { oneStore } from "../logic/shop-at"
import type { Store } from "./state"
import { useStore } from "./store"

/** A reading this recent is used again rather than asking the phone. */
const FRESH_MS = 2 * 60_000
/** Indoors a reading can take a while; give up after this and try next time. */
const GIVE_UP_MS = 20_000

export type Problem = "denied" | "rough" | null

type Ctx = {
  /** The stores to suggest now: empty when there's nothing to say, or it's been closed. */
  suggested: Store[]
  fix: Fix | null
  /** Turned on here, but iOS says no, or gives only a rough area (Precise Location off), which is no use here. */
  problem: Problem
  /** Puts the suggestion away until the app is next opened. */
  close: () => void
  /** Turns suggestions on, asking for permission. False when it was refused. */
  turnOn: () => Promise<boolean>
  /** Something was ticked off: if one store is picked, this is where it is. */
  ticked: () => void
  /** "Remember where I am now", on a store's page. False when the phone couldn't say closely enough. */
  rememberHere: (storeId: string) => Promise<boolean>
}

const WhereContext = React.createContext<Ctx | null>(null)

export function useWhere() {
  const ctx = React.use(WhereContext)
  if (!ctx) throw new Error("useWhere outside WhereProvider")
  return ctx
}

async function read(): Promise<Fix | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const giveUp = new Promise<null>((done) => { timer = setTimeout(() => done(null), GIVE_UP_MS) })
    const p = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), giveUp])
    return p && { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy ?? Infinity, at: Date.now() }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** What stands in the way, if anything. Asks only if it hasn't been answered (or was "Allow Once" last time). */
async function permission(): Promise<Problem> {
  try {
    let p = await Location.getForegroundPermissionsAsync()
    if (p.status === Location.PermissionStatus.UNDETERMINED) p = await Location.requestForegroundPermissionsAsync()
    return !p.granted ? "denied" : p.ios?.accuracy === "reduced" ? "rough" : null
  } catch {
    return "denied"
  }
}

export function WhereProvider({ children }: { children: React.ReactNode }) {
  const { ready, state, local } = useStore()
  const on = ready && !!state.owner && !!state.suggestStore
  const [fix, setFix] = React.useState<Fix | null>(null)
  const [problem, setProblem] = React.useState<Problem>(null)
  const [closed, setClosed] = React.useState(false)
  const latest = React.useRef<Fix | null>(null)
  const running = React.useRef<Promise<Fix | null> | null>(null)
  const learned = React.useRef("")

  const look = React.useCallback((): Promise<Fix | null> => {
    running.current ??= (async () => {
      try {
        const stop = await permission()
        setProblem(stop)
        const next = stop ? null : await read()
        latest.current = next
        setFix(next)
        return next
      } finally {
        running.current = null
      }
    })()
    return running.current
  }, [])

  React.useEffect(() => {
    if (!on) return
    void look()
    // Coming back from the background is opening the app again. (iOS's own prompts only make it inactive.)
    let away = false
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background") {
        away = true
        latest.current = null
        setFix(null)
      } else if (s === "active" && away) {
        away = false
        setClosed(false)
        void look()
      }
    })
    return () => sub.remove()
  }, [on, look])

  const recent = async () => (latest.current && Date.now() - latest.current.at < FRESH_MS ? latest.current : look())

  const turnOn = async () => {
    const stop = await permission()
    setProblem(stop)
    if (stop === "denied") return false
    local((s) => ({ ...s, suggestStore: true }))
    return true
  }

  const ticked = () => {
    const store = oneStore(state)
    if (!on || !store) return
    void recent().then((f) => {
      // One reading counts once, however many things are ticked off while it's fresh.
      const key = f ? `${store.id}:${f.at}` : ""
      if (!usable(f) || learned.current === key) return
      learned.current = key
      local((s) => (s.stores.some((x) => x.id === store.id) ? learnPlace(s, store.id, f) : s))
    })
  }

  const rememberHere = async (storeId: string) => {
    const f = await recent()
    if (!usable(f)) return false
    local((s) => learnPlace(s, storeId, f, true))
    return true
  }

  const suggested = on && !closed ? storesHere(state, fix) : []
  return <WhereContext value={{ suggested, fix, problem: on ? problem : null, close: () => setClosed(true), turnOn, ticked, rememberHere }}>{children}</WhereContext>
}
