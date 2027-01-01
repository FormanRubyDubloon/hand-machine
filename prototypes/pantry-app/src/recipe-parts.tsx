// What the recipe's side panel and full page share: subheadings, and the method under them.
import { cn } from "@/lib/utils"
import { byHeading } from "../../shared/src/subheadings"
import type { Recipe } from "./model"

/** A part of the recipe: "Meatballs", "Sauce". One level under Ingredients, In stock or Method. */
export function Subheading({ as: Tag, id, className, children }: { as: "h3" | "h4"; id?: string; className?: string; children: string }) {
  return <Tag id={id} className={cn("font-serif text-lg leading-6", className)}>{children}</Tag>
}

/** The steps under their subheadings. Numbers run on through the whole method, as the phone's "Step 4 of 6" does. */
export function MethodSteps({ recipe, as }: { recipe: Recipe; as: "h3" | "h4" }) {
  const steps = recipe.method.map((text, k) => ({ text, k }))
  return byHeading(steps, (s) => recipe.methodGroups?.[s.k]).map((part, n) => (
    <div key={n} className={cn("flex flex-col gap-3", n > 0 && "pt-3")}>
      {part.heading && <Subheading as={as}>{part.heading}</Subheading>}
      <ol start={part.rows[0].k + 1} className="flex flex-col gap-4">
        {part.rows.map(({ text, k }) => (
          <li key={k} className="flex gap-4">
            <span className="flex size-7 shrink-0 items-center justify-center border border-primary text-xs font-semibold">{k + 1}</span>
            <span className="type-lead text-[15px] leading-relaxed">{text}</span>
          </li>
        ))}
      </ol>
    </div>
  ))
}
