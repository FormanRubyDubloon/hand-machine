import * as React from "react"
import { CloudAlertIcon, CloudOffIcon, HistoryIcon, PlusIcon, SettingsIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Toaster } from "@/components/ui/sonner"
import { isToday, plural, timeText, shortDate } from "./model"
import { markSetupDone, setupDone, useAuthSession } from "../../shared/src/auth"
import { Logo } from "../../shared/src/logo"
import { syncColourTheme } from "./theme"
import { hasRemotePantry } from "../../shared/src/pantry-remote"
import { navigate, useRoute, type Route } from "./router"
import { PantryProvider, usePantry } from "./state"
import { Search } from "./search"
import { HistoryPanel, openHistory } from "./history"
import { ConflictsDialog } from "./screens/conflicts"
import { Home } from "./screens/home"
import { ImportScreen } from "./screens/import"
import { ListScreen } from "./screens/list"
import { PantryScreen } from "./screens/pantry"
import { RecipeFull } from "./screens/recipe-page"
import { RecipesScreen } from "./screens/recipes"
import { Settings } from "./screens/settings"
import { isDark, subscribeTheme } from "./theme"
import { SignIn } from "./screens/signin"
import { Setup } from "./screens/setup"
import { useLiveSync } from "./live-sync"
import { goHomeForTour, IntroDialog, Tour } from "./intro"

const nav: { label: string; route: Route; match: Route["name"][] }[] = [
  { label: "Home", route: { name: "home" }, match: ["home"] },
  { label: "Pantry", route: { name: "pantry" }, match: ["pantry", "import"] },
  { label: "Recipes", route: { name: "recipes", tab: "cook" }, match: ["recipes", "recipe-full"] },
  { label: "Shopping list", route: { name: "list" }, match: ["list"] },
]

/**
 * Collca syncs by itself (live-sync.ts), so there's no Sync button. This shows only when it isn't in
 * step: offline with changes waiting, or a sync that didn't go through (press it to try now and see why).
 */
function SyncNote({ online }: { online: boolean }) {
  const { db, actions, syncing, syncError, pending } = usePantry()
  const last = db.syncedAt ? `Last synced ${isToday(db.syncedAt) ? "today" : shortDate(db.syncedAt)}, ${timeText(db.syncedAt)}.` : "Not synced yet."
  if (!online) {
    return (
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground" title={last} role="status">
        <CloudOffIcon className="size-4" />
        {pending ? `Offline · ${plural(pending, "change")} waiting` : "Offline"}
      </span>
    )
  }
  if (!syncError) return null
  return (
    <Button variant="ghost" size="sm" className="text-muted-foreground" disabled={syncing} title={`${syncError} ${last}`} onClick={() => void actions.syncNow()}>
      <CloudAlertIcon className={cn(syncing && "animate-pulse")} />
      {syncing ? "Trying again" : "Couldn't sync · Try again"}
    </Button>
  )
}

function Header({ route, online }: { route: Route; online: boolean }) {
  return (
    // Logo and nav on the left; search and the buttons together on the right (Isaac, 31 Dec 2026).
    <header className="flex h-16 shrink-0 items-center justify-between gap-10 border-b border-border px-8">
      <div className="flex shrink-0 items-center gap-10 self-stretch">
        <a href="#/" className="flex">
          <Logo />
        </a>
        <nav aria-label="Main" className="flex flex-1 gap-7 self-stretch">
          {nav.map((n) => {
            const current = n.match.includes(route.name)
            return (
              <a
                key={n.label}
                data-tour={`nav-${n.route.name}`}
                href={`#/${n.route.name === "home" ? "" : n.route.name === "recipes" ? "recipes/cook" : n.route.name}`}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex items-center text-xs font-semibold tracking-widest uppercase transition-colors",
                  current ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {/* The line sits just under the word, not on the header's edge (Isaac, 31 Dec 2026). The link still fills the header's height. */}
                <span className={cn("relative", current && "after:absolute after:inset-x-0 after:-bottom-1 after:border-b-2 after:border-(--nav-active)")}>{n.label}</span>
              </a>
            )
          })}
        </nav>
      </div>
      <div className="flex min-w-0 items-center justify-end gap-2">
        {/* Before the search, so the search stays put when the note comes and goes. */}
        <SyncNote online={online} />
        <Search />
        <Button variant="outline" size="icon" aria-label="History" title="History" data-tour="history" onClick={openHistory}>
          <HistoryIcon className="size-4.5" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Settings"
          title="Settings"
          data-tour="settings"
          aria-current={route.name === "settings" ? "page" : undefined}
          className={cn(route.name === "settings" && "border-primary bg-secondary")}
          onClick={() => navigate({ name: "settings", tab: "stores" })}
        >
          <SettingsIcon className="size-4.5" />
        </Button>
        {/* Not on the shopping list (Isaac, 31 Dec 2026). */}
        {route.name !== "list" && (
          <Button data-tour="add-item" onClick={() => navigate({ name: "pantry", item: "new" })}>
            <PlusIcon />
            Add item
          </Button>
        )}
      </div>
    </header>
  )
}

/** After a phone sync with items changed in both places. Stays until you choose. */
function ConflictBanner({ onReview }: { onReview: () => void }) {
  const { db } = usePantry()
  const n = db.conflicts.length
  if (!n) return null
  return (
    <div className="flex shrink-0 items-center justify-between gap-4 bg-primary px-8 py-3 text-primary-foreground">
      <span className="text-sm">
        <strong className="font-semibold">{n === 1 ? "1 item" : `${n} items`} changed in two places.</strong>{" "}
        <span className="text-primary-foreground/70">Your phone synced a shop. Until you choose, {n === 1 ? "it keeps" : "they keep"} the value from here.</span>
      </span>
      <Button variant="secondary" size="sm" className="bg-background text-foreground hover:bg-muted" onClick={onReview}>
        Choose
      </Button>
    </div>
  )
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case "home": return <Home item={route.item} recipe={route.recipe} />
    case "pantry": return <PantryScreen route={route} />
    case "import": return <ImportScreen />
    case "recipes": return <RecipesScreen route={route} />
    case "recipe-full": return <RecipeFull key={route.id} id={route.id} tab={route.tab ?? "cook"} item={route.item} serves={route.serves} />
    case "list": return <ListScreen route={route} />
    case "settings": return <Settings tab={route.tab} store={route.store} />
  }
}

function Shell() {
  const { db, actions } = usePantry()
  const { signedIn, session } = useAuthSession()
  // A new account goes through Setup first. One that already has a pantry (made before Setup existed)
  // is marked done instead of being asked. Without a live session there's nothing to ask, so carry on.
  const [setup, setSetup] = React.useState<"checking" | "show" | "done">("checking")
  const userId = session?.user.id
  React.useEffect(() => {
    if (!session) return
    if (setupDone(session)) return setSetup("done")
    let live = true
    void hasRemotePantry().then((has) => {
      if (!live) return
      if (has) void markSetupDone()
      setSetup(has ? "done" : "show")
    })
    return () => { live = false }
    // Only when the account changes, not on every token refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])
  // The colour theme is on the account too: pick up a change made on the phone, now and on coming back.
  React.useEffect(() => {
    if (!session) return
    void syncColourTheme(session)
    const back = () => { if (document.visibilityState === "visible") void syncColourTheme(session) }
    document.addEventListener("visibilitychange", back)
    return () => document.removeEventListener("visibilitychange", back)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])
  const ready = !session || setup === "done"
  // Sync once on opening, so changes made elsewhere (Claude, the phone) show straight away.
  // It waits for a live session (a stored token alone can't reach Supabase) and for Setup.
  const opened = React.useRef(false)
  React.useEffect(() => {
    if (!session || !ready || opened.current) return
    opened.current = true
    void actions.syncNow({ quiet: true, background: true })
  }, [session, ready, actions])
  // After that it syncs by itself: after changes here, when Claude or the phone changes something,
  // on coming back to the tab or online, and every two minutes (live-sync.ts).
  const { online } = useLiveSync(!!session && ready, userId)
  // The welcome, then the optional tour (intro.tsx). Only for a new account: it opens when Setup finishes,
  // so existing accounts never see it.
  const [intro, setIntro] = React.useState(false)
  const [tour, setTour] = React.useState(false)
  const startTour = () => {
    setIntro(false)
    goHomeForTour()
    // Let Home draw before the tour looks for its targets.
    setTimeout(() => setTour(true), 250)
  }
  const route = useRoute()
  const [conflicts, setConflicts] = React.useState(false)
  // PAN-19 opens by itself when a sync brings conflicts in.
  const count = db.conflicts.length
  const [seen, setSeen] = React.useState(count)
  if (count !== seen) {
    setSeen(count)
    if (count > seen) setConflicts(true)
  }

  if (signedIn === undefined) return null
  if (!signedIn) return <SignIn />
  if (session && setup === "checking") return null
  if (session && setup === "show") return <Setup onDone={() => { setSetup("done"); setIntro(true) }} />
  return (
    <div className="flex h-dvh min-w-[1180px] flex-col bg-background">
      <Header route={route} online={online} />
      <ConflictBanner onReview={() => setConflicts(true)} />
      <main className="flex min-h-0 flex-1">
        <Screen route={route} />
      </main>
      <ConflictsDialog open={conflicts && count > 0} onOpenChange={setConflicts} />
      <HistoryPanel />
      <IntroDialog open={intro && ready} onSkip={() => setIntro(false)} onTour={startTour} />
      {tour && <Tour onDone={() => setTour(false)} />}
    </div>
  )
}

export function App() {
  const dark = React.useSyncExternalStore(subscribeTheme, isDark)
  return (
    <PantryProvider>
      <Shell />
      {/* Bottom left, so a toast never covers the buttons of a right-hand panel. */}
      {/* An open side panel turns off clicks on the rest of the page, which would stop a notice's Undo working. */}
      <Toaster theme={dark ? "dark" : "light"} position="bottom-left" className="toaster group pointer-events-auto" />
    </PantryProvider>
  )
}
