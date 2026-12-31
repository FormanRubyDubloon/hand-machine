// Suggesting the store you're in (Isaac, 31 Dec 2026): where each store is, learned from where you tick things off, and
// which stores you might be at now. Pure, so it's tested (test/places.test.ts); src/data/where.tsx asks the phone.
//
// It all stays on this phone: places aren't synced, so Supabase, Collca on the web and Claude never see them.
import type { Store } from "../../../prototypes/pantry-app/src/model"
import type { PhoneState } from "../data/state"
import { oneStore } from "./shop-at"

export type Spot = { lat: number; lng: number }
/** Where the phone says you are. `accuracy` is how far out it could be, in metres. */
export type Fix = Spot & { accuracy: number; at: number }
/** Somewhere a store is: the average of `n` readings. A store with several branches has several. */
export type Place = Spot & { n: number }

/** This close to a place counts as being there: a big supermarket and its car park. */
export const NEAR_M = 120
/** A reading that could be further out than this isn't used (Precise Location off gives several kilometres). */
export const MAX_ACCURACY_M = 150
/** Readings after this many no longer count for less, so a place can still drift to the right spot. */
const MAX_N = 20
/** Branches remembered for one store; the oldest goes first. */
const MAX_PLACES = 10
/** Stores offered at once, nearest first. */
const MAX_OFFERED = 3

type Known = Pick<PhoneState, "places" | "notPlaces">

/** Metres between two spots. */
export function metres(a: Spot, b: Spot): number {
  const rad = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)))
}

const near = (a: Spot, b: Spot) => metres(a, b) <= NEAR_M
export const usable = (f: Fix | null): f is Fix => !!f && f.accuracy <= MAX_ACCURACY_M

const without = <T,>(all: Record<string, T[]> | undefined, id: string, keep: (x: T) => boolean) => {
  const kept = (all?.[id] ?? []).filter(keep)
  const { [id]: _, ...rest } = all ?? {}
  return kept.length ? { ...rest, [id]: kept } : rest
}

/**
 * You're at this store, here. Joins the branch it's near, or starts a new one. A spot you said wasn't the store
 * (putting the shopping away at home, say) stays forgotten unless you say so yourself (`sure`).
 */
export function learnPlace<S extends Known>(s: S, storeId: string, fix: Fix, sure = false): S {
  if (!usable(fix)) return s
  if (!sure && s.notPlaces?.[storeId]?.some((p) => near(p, fix))) return s
  const mine = s.places?.[storeId] ?? []
  const i = mine.reduce((best, p, j) => (near(p, fix) && (best < 0 || metres(p, fix) < metres(mine[best], fix)) ? j : best), -1)
  const avg = (old: number, now: number, n: number) => old + (now - old) / (n + 1)
  const next = i < 0
    ? [...mine, { lat: fix.lat, lng: fix.lng, n: 1 }].slice(-MAX_PLACES)
    : mine.map((p, j) => (j === i ? { lat: avg(p.lat, fix.lat, p.n), lng: avg(p.lng, fix.lng, p.n), n: Math.min(p.n + 1, MAX_N) } : p))
  return { ...s, places: { ...s.places, [storeId]: next }, notPlaces: sure ? without(s.notPlaces, storeId, (p) => !near(p, fix)) : s.notPlaces }
}

/** "No": none of these stores is here. Forgets them here and doesn't learn them here again. */
export function notHere<S extends Known>(s: S, storeIds: string[], fix: Fix): S {
  let { places, notPlaces } = s
  for (const id of storeIds) {
    places = without(places, id, (p) => !near(p, fix))
    notPlaces = { ...notPlaces, [id]: [...(notPlaces?.[id] ?? []), { lat: fix.lat, lng: fix.lng }].slice(-MAX_PLACES) }
  }
  return { ...s, places, notPlaces }
}

/** Forgets everywhere a store is, and everywhere it isn't. */
export const forgetPlaces = <S extends Known>(s: S, storeId: string): S =>
  ({ ...s, places: without(s.places, storeId, () => false), notPlaces: without(s.notPlaces, storeId, () => false) })

/** The stores you might be at, nearest first. None when the list is already on one of them. */
export function storesHere(s: Known & Pick<PhoneState, "stores" | "shopAt">, fix: Fix | null): Store[] {
  if (!usable(fix)) return []
  const found = s.stores
    .map((store) => ({ store, m: Math.min(...(s.places?.[store.id] ?? []).map((p) => metres(p, fix))) }))
    .filter((x) => x.m <= NEAR_M)
    .sort((a, b) => a.m - b.m)
    .map((x) => x.store)
  const now = oneStore(s)
  return now && found.some((x) => x.id === now.id) ? [] : found.slice(0, MAX_OFFERED)
}

/** "Are you at Tesco?", "Are you at Tesco or Lidl?" */
export function whereQuestion(stores: Pick<Store, "name">[]): string {
  const names = stores.map((x) => x.name)
  return `Are you at ${names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}` : names[0]}?`
}
