import { describe, expect, it } from "vitest"
import { demoState } from "../src/data/demo"
import { chooseStore } from "../src/logic/actions"
import type { PhoneState } from "../src/data/state"
import { removeStore } from "../src/logic/actions"
import { forgetPlaces, learnPlace, metres, notHere, storesHere, whereQuestion, type Fix } from "../src/logic/places"

// 0.001 degrees of latitude is about 111 m.
const at = (north = 0, accuracy = 30): Fix => ({ lat: 51.5 + north / 111_195, lng: -0.12, accuracy, at: 0 })
const start = (): PhoneState => ({ ...demoState(), shopAt: "" })
const names = (s: PhoneState, f: Fix | null) => storesHere(s, f).map((x) => x.id)

describe("Suggesting the store you're in (31 Dec 2026)", () => {
  it("measures in metres, whichever way you go", () => {
    expect(metres(at(), at(500))).toBeCloseTo(500, 0)
    expect(metres({ lat: 51.5, lng: 0 }, { lat: 51.5, lng: 0.01 })).toBeCloseTo(692, -1)
  })

  it("suggests nothing until it has learned a place, then that store when you're back there", () => {
    expect(names(start(), at())).toEqual([])
    const s = learnPlace(start(), "tesco", at())
    expect(names(s, at(80))).toEqual(["tesco"])
    expect(names(s, at(400))).toEqual([])
    expect(names(s, null)).toEqual([])
  })

  it("says nothing when the list is already on that store, and does when it's on another", () => {
    const s = learnPlace(start(), "tesco", at())
    expect(names({ ...s, shopAt: "tesco" }, at())).toEqual([])
    expect(names({ ...s, shopAt: "sainsburys" }, at())).toEqual(["tesco"])
    // Two stores close together: both are offered, and picking one is the whole choice, so it stops asking.
    const two = learnPlace(s, "sainsburys", at(20))
    expect(names(two, at()).sort()).toEqual(["sainsburys", "tesco"])
    expect(names(chooseStore(two, "sainsburys"), at())).toEqual([])
  })

  it("ignores a vague reading, for learning and for suggesting", () => {
    const s = start()
    expect(learnPlace(s, "tesco", at(0, 3000))).toBe(s)
    expect(names(learnPlace(s, "tesco", at()), at(0, 3000))).toEqual([])
  })

  it("averages readings nearby and keeps branches apart", () => {
    let s = learnPlace(learnPlace(start(), "tesco", at(0)), "tesco", at(60))
    expect(s.places!.tesco).toHaveLength(1)
    expect(metres(s.places!.tesco[0], at(30))).toBeLessThan(1)
    s = learnPlace(s, "tesco", at(5000))
    expect(s.places!.tesco).toHaveLength(2)
    expect(names(s, at(5000))).toEqual(["tesco"])
  })

  it("offers stores close together, nearest first", () => {
    const s = learnPlace(learnPlace(start(), "sainsburys", at(0)), "tesco", at(90))
    expect(names(s, at(80))).toEqual(["tesco", "sainsburys"])
  })

  it("No forgets the store here for good, but not its other branches", () => {
    let s = learnPlace(learnPlace(start(), "tesco", at(0)), "tesco", at(5000))
    s = notHere(s, ["tesco"], at(10))
    expect(names(s, at())).toEqual([])
    expect(names(learnPlace(s, "tesco", at()), at())).toEqual([])
    expect(names(s, at(5000))).toEqual(["tesco"])
    // Saying so yourself wins, and ticking off works there again.
    const sure = learnPlace(s, "tesco", at(), true)
    expect(names(sure, at())).toEqual(["tesco"])
    expect(sure.notPlaces).toEqual({})
  })

  it("forgets a store's places when asked, and when the store is removed", () => {
    const s = learnPlace(learnPlace(start(), "tesco", at()), "sainsburys", at(5000))
    expect(Object.keys(forgetPlaces(s, "tesco").places!)).toEqual(["sainsburys"])
    expect(Object.keys(removeStore(s, "tesco").places!)).toEqual(["sainsburys"])
  })

  it("asks in words", () => {
    const n = (...x: string[]) => whereQuestion(x.map((name) => ({ name })))
    expect(n("Tesco")).toBe("Are you at Tesco?")
    expect(n("Tesco", "Lidl", "Boots")).toBe("Are you at Tesco, Lidl or Boots?")
  })
})
