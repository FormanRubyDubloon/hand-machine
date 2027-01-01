// Edit recipe: not drawn in the handoff. Isaac chose to allow editing here as well as through
// Claude, so this is a first, plain take for him to review: the same side panel, one field per
// recipe property, one row per ingredient, method as one step per line.
import * as React from "react"
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type Announcements, type DragEndEvent } from "@dnd-kit/core"
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { ChevronDownIcon, GripVerticalIcon, HeadingIcon, PlusIcon, XIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { matchesName, type Ingredient, type Recipe } from "../model"
import { usePantry } from "../state"
import { byHeading, methodLines, readMethod } from "../../../shared/src/subheadings"
import { ItemPicker } from "../link-picker"
import { Eyebrow, Field, Segmented, SidePanel } from "../components"

const meals = ["Breakfast", "Lunch", "Dinner", "Baking"] as const

const blank = (): Recipe => ({
  id: `recipe-${Date.now().toString(36)}`, name: "", minutes: 0, prep: 0, cook: 0, serves: 2, wantToCook: false,
  ingredients: [{ text: "", itemId: "", need: 1, buy: 1 }], method: [], tags: [], addedBy: "you", addedAt: new Date().toISOString(), lastCooked: null,
})

/** A row in the ingredients: an ingredient, or a subheading for the ones after it. `key` keeps focus as rows come and go. */
type Line = { key: number; heading: string } | { key: number; ing: Ingredient }
const isHeading = (l: Line): l is Extract<Line, { heading: string }> => "heading" in l
const newIngredient = (): Ingredient => ({ text: "", itemId: "", need: 1, buy: 1 })

const columns = "grid-cols-[1.4fr_1fr_64px_76px_76px_28px_28px]"

const dragId = (l: Line) => `line-${l.key}`

/** A row a subheading can be dragged past. Only subheadings get a handle; ingredients just make room. */
function SortableLine({ id, className, children }: { id: string; className?: string; children: (handle: React.ComponentProps<"button">, moving: boolean) => React.ReactNode }) {
  const s = useSortable({ id })
  return (
    <div
      ref={s.setNodeRef}
      style={{ transform: CSS.Translate.toString(s.transform), transition: s.transition }}
      className={cn(className, s.isDragging && "relative z-10 bg-background shadow-md")}
    >
      {children({ ref: s.setActivatorNodeRef, ...s.attributes, ...s.listeners }, s.isDragging)}
    </div>
  )
}

export function RecipeEditor({ recipe, onClose, onCancel }: { recipe?: Recipe; onClose: () => void; onCancel: () => void }) {
  const { items, actions } = usePantry()
  const [draft, setDraft] = React.useState<Recipe>(() => structuredClone(recipe ?? blank()))
  const [method, setMethod] = React.useState((recipe ? methodLines(recipe) : []).join("\n"))
  const nextKey = React.useRef(0)
  const key = () => nextKey.current++
  const [lines, setLines] = React.useState<Line[]>(() =>
    byHeading(draft.ingredients, (g) => g.group).flatMap((p): Line[] => [
      ...(p.heading ? [{ key: key(), heading: p.heading }] : []),
      ...p.rows.map((ing) => ({ key: key(), ing })),
    ]),
  )
  // Only a row added here takes the cursor, not the ones the recipe opened with.
  const [added, setAdded] = React.useState<number>()
  const [tried, setTried] = React.useState(false)
  const pantry = Object.values(items).filter((i) => !i.oneOff).sort((a, b) => a.name.localeCompare(b.name))

  const set = (patch: Partial<Recipe>) => setDraft((d) => ({ ...d, ...patch }))
  const setIng = (k: number, patch: Partial<Ingredient>) => setLines((ls) => ls.map((l) => (l.key === k && !isHeading(l) ? { ...l, ing: { ...l.ing, ...patch } } : l)))
  const removeLine = (k: number) => setLines((ls) => ls.filter((l) => l.key !== k))
  const insertAt = (at: number, line: Line) => setLines((ls) => [...ls.slice(0, at), line, ...ls.slice(at)])
  const addHeading = (at: number) => {
    const k = key()
    setAdded(k)
    insertAt(at, { key: k, heading: "" })
  }
  const addIngredient = (at: number) => {
    const k = key()
    setAdded(k)
    insertAt(at, { key: k, ing: newIngredient() })
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  // Escape puts a dragged subheading back. It mustn't also close the panel, which would lose the edits.
  const dragging = React.useRef(false)
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    dragging.current = false
    if (!over || active.id === over.id) return
    setLines((ls) => arrayMove(ls, ls.findIndex((l) => dragId(l) === active.id), ls.findIndex((l) => dragId(l) === over.id)))
  }
  const nameOf = (id: string | number) => {
    const l = lines.find((x) => dragId(x) === id)
    return (l && (isHeading(l) ? l.heading : l.ing.text).trim()) || "blank row"
  }
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up subheading ${nameOf(active.id)}.`,
    onDragOver: ({ over }) => (over ? `At ${nameOf(over.id)}.` : undefined),
    onDragEnd: ({ active }) => `Put down subheading ${nameOf(active.id)}.`,
    onDragCancel: ({ active }) => `Subheading ${nameOf(active.id)} is back where it was.`,
  }

  const ok = draft.name.trim() && lines.some((l) => !isHeading(l) && l.ing.text.trim())
  const save = () => {
    setTried(true)
    if (!ok) return
    const steps = readMethod(method.split("\n").map((s) => s.trim()).filter(Boolean))
    // Each ingredient takes the subheading above it. One left blank is ignored.
    let group: string | null = null
    const ingredients = lines.flatMap((l): Ingredient[] => {
      if (isHeading(l)) {
        group = l.heading.trim() || group
        return []
      }
      return l.ing.text.trim() ? [{ ...l.ing, buy: l.ing.need, group }] : []
    })
    const out: Recipe = {
      ...draft,
      name: draft.name.trim(),
      minutes: (draft.prep ?? 0) + (draft.cook ?? 0),
      method: steps.method,
      methodGroups: steps.methodGroups,
      ingredients,
    }
    actions.saveRecipe(out, !recipe)
    onClose()
  }

  return (
    <SidePanel
      open
      onClose={() => { if (!dragging.current) onCancel() }}
      width={800}
      eyebrow={recipe ? "Edit recipe" : "New recipe"}
      title={draft.name || "Untitled recipe"}
      description="Changes here reach the phone at its next sync. Claude can still change it too, and asks you first."
      footer={
        <>
          <span className="flex-1" />
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
          <Button onClick={save}>Save recipe</Button>
        </>
      }
    >
      <div className="flex flex-col gap-7">
        <Field label="Name">
          <Input autoFocus={!recipe} value={draft.name} onChange={(e) => set({ name: e.target.value })} aria-invalid={tried && !draft.name.trim()} />
        </Field>
        <div className="grid grid-cols-4 gap-5">
          <Field label="Prep (min)">
            <Input type="number" min={0} value={draft.prep ?? 0} onChange={(e) => set({ prep: parseInt(e.target.value || "0", 10) })} />
          </Field>
          <Field label="Cook (min)">
            <Input type="number" min={0} value={draft.cook ?? 0} onChange={(e) => set({ cook: parseInt(e.target.value || "0", 10) })} />
          </Field>
          <Field label="Serves">
            <Input type="number" min={1} value={draft.serves} onChange={(e) => set({ serves: Math.max(1, parseInt(e.target.value || "1", 10)) })} />
          </Field>
          <Field label="Source">
            <Input value={draft.source ?? ""} placeholder="A link or a book" onChange={(e) => set({ source: e.target.value || undefined })} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-5">
          <div className="flex flex-col gap-2">
            <Eyebrow>Meal</Eyebrow>
            <Segmented label="Meal" size="sm" value={draft.meal} onChange={(meal) => set({ meal })} options={meals.map((m) => ({ value: m, label: m }))} />
          </div>
          <Field label="Tags" hint="Comma between each, like Italian, Quick.">
            <Input key={`${draft.id}-tags`} defaultValue={(draft.tags ?? []).join(", ")} onBlur={(e) => set({ tags: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} />
          </Field>
        </div>

        <section className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <Eyebrow className="text-foreground">Ingredients</Eyebrow>
            <span className="text-xs text-muted-foreground">Keep the recipe's own wording. The pantry item is what stock is checked against.</span>
          </div>
          <div className={cn("grid items-center gap-3 border-b border-primary pb-1 text-[10px] font-semibold tracking-widest text-muted-foreground uppercase", columns)}>
            <span>Wording</span>
            <span>Pantry item</span>
            <span>Needs</span>
            <span>Part-used</span>
            <span>Optional</span>
            <span />
            <span />
          </div>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            accessibility={{ announcements }}
            onDragStart={() => { dragging.current = true }}
            onDragCancel={() => { dragging.current = false }}
            onDragEnd={onDragEnd}
          >
          <SortableContext items={lines.map(dragId)} strategy={verticalListSortingStrategy}>
          {lines.map((l, at) => {
            if (isHeading(l)) {
              const after = lines[at + 1]
              const empty = !!l.heading.trim() && (!after || isHeading(after))
              return (
                <SortableLine key={l.key} id={dragId(l)} className="border-b border-border pt-4 pb-2">
                  {(handle, moving) => (<>
                  <div className="flex items-center gap-2">
                  <button
                    type="button"
                    {...handle}
                    title="Drag to move"
                    aria-label={`Move subheading ${l.heading.trim()}`.trim()}
                    className="-ml-1.5 flex h-8 w-6 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
                  >
                    <GripVerticalIcon className="size-4" />
                  </button>
                  <Input
                    value={l.heading}
                    autoFocus={l.key === added}
                    placeholder="Subheading, like Sauce"
                    aria-label={`Subheading${l.heading.trim() ? ` ${l.heading.trim()}` : ""}`}
                    className="font-serif text-lg md:text-lg"
                    onChange={(e) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, heading: e.target.value } : x)))}
                  />
                  <Button variant="ghost" size="icon-xs" title="Remove subheading" aria-label={`Remove subheading ${l.heading.trim()}`.trim()} onClick={() => removeLine(l.key)}>
                    <XIcon />
                  </Button>
                  </div>
                  {empty && !moving && <p className="pt-1 pl-6.5 text-xs text-muted-foreground">Nothing under this yet, so it won't be saved. Drag it above the ingredients it's for.</p>}
                  </>)}
                </SortableLine>
              )
            }
            const g = l.ing
            const k = l.key
            const n = lines.slice(0, at).filter((x) => !isHeading(x)).length + 1
            const above = lines[at - 1]
            const next = lines[at + 1]
            return (
            <SortableLine key={k} id={dragId(l)} className="flex flex-col gap-2">
            {() => (<>
            <div className={cn("grid items-center gap-3 border-b border-border pb-2", columns)}>
              <Input
                value={g.text}
                autoFocus={k === added}
                placeholder="200 g linguine"
                aria-label={`Ingredient ${n} wording`}
                onChange={(e) => setIng(k, { text: e.target.value })}
                onBlur={() => {
                  // Link a clear match by itself, the way Claude does.
                  if (g.itemId || !g.text.trim()) return
                  const words = g.text.toLowerCase().replace(/[\d½¼¾×,]/g, " ").split(/\s+/).filter((w) => w.length > 2)
                  const hit = pantry.find((i) => words.some((w) => matchesName(i, w)))
                  if (hit) setIng(k, { itemId: hit.id })
                }}
              />
              <ItemPicker
                text={g.text}
                value={g.itemId && items[g.itemId] ? g.itemId : undefined}
                onPick={(id) => setIng(k, { itemId: id })}
                onUnlink={() => setIng(k, { itemId: "" })}
                trigger={
                  <button
                    type="button"
                    aria-label={`Ingredient ${n} pantry item`}
                    className="flex h-10 w-full min-w-0 items-center justify-between gap-1.5 border border-transparent border-b-input py-2 text-left text-sm outline-none focus-visible:border-b-ring"
                  >
                    <span className={cn("truncate", !(g.itemId && items[g.itemId]) && "text-muted-foreground")}>{(g.itemId && items[g.itemId]?.name) || "Not linked"}</span>
                    <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  </button>
                }
              />
              <Input type="number" min={1} value={g.need} aria-label={`Ingredient ${n} count`} onChange={(e) => setIng(k, { need: Math.max(1, parseInt(e.target.value || "1", 10)) })} />
              <span className="flex justify-center"><Checkbox checked={!!g.partial} onCheckedChange={(c) => setIng(k, { partial: !!c })} aria-label={`Ingredient ${n} uses part of a unit`} /></span>
              <span className="flex justify-center"><Checkbox checked={!!g.optional} onCheckedChange={(c) => setIng(k, { optional: !!c || undefined })} aria-label={`Ingredient ${n} is optional`} /></span>
              {above && isHeading(above) ? <span /> : (
                <Button variant="ghost" size="icon-xs" title="Add a subheading above" aria-label={`Add a subheading above ingredient ${n}`} onClick={() => addHeading(at)}>
                  <HeadingIcon />
                </Button>
              )}
              <Button variant="ghost" size="icon-xs" title="Remove ingredient" aria-label={`Remove ingredient ${n}`} onClick={() => removeLine(k)}>
                <XIcon />
              </Button>
            </div>
            {/* The end of a part that has another after it: the button at the foot only adds to the last one. */}
            {next && isHeading(next) && (
              <Button variant="ghost" size="sm" className="self-start px-0" onClick={() => addIngredient(at + 1)}>
                <PlusIcon />
                Add ingredient here
              </Button>
            )}
            </>)}
            </SortableLine>
            )
          })}
          </SortableContext>
          </DndContext>
          <div className="flex gap-3">
            <Button variant="outline" size="sm" onClick={() => addIngredient(lines.length)}>
              <PlusIcon />
              Add ingredient
            </Button>
            <Button variant="outline" size="sm" onClick={() => addHeading(lines.length)}>
              <HeadingIcon />
              Add subheading
            </Button>
          </div>
          <span className="text-xs text-muted-foreground">"Needs" is how many whole units it uses. Tick part-used for a clove of garlic or some milk: Cooked it then asks if you finished it. Tick optional when the recipe works without it: it won't count as missing. H puts a subheading above an ingredient, and you can drag a subheading by its handle.</span>
        </section>

        <Field label="Method" hint="One step per line. Start a line with # for a subheading, like # Sauce.">
          <Textarea value={method} onChange={(e) => setMethod(e.target.value)} className="min-h-40 border border-border p-3" />
        </Field>
        <Field label="My notes" hint="You can use markdown: **bold**, *italic*, # heading, - list, [link](https://…).">
          <Textarea value={draft.notes ?? ""} onChange={(e) => set({ notes: e.target.value || undefined })} className="min-h-16" />
        </Field>
        {tried && !ok && <p className="text-sm text-destructive">Add a name and at least one ingredient first.</p>}
      </div>
    </SidePanel>
  )
}
