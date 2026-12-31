import { cn } from "@/lib/utils"

/**
 * Collca's logo: the flower (the same drawing as public/favicon.svg and the app icon) and the name.
 * The flower keeps its own colours in both colour themes and swaps them in dark, like the icon.
 * `onPrimary` is for the sign-in and Setup panels, where orange or gold would sink into the
 * background: the petals take the text colour and the centre shows the panel through.
 */
export function Logo({ onPrimary = false, className, flowerClassName }: { onPrimary?: boolean; className?: string; flowerClassName?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-base font-semibold tracking-[0.12em] uppercase", className)}>
      <svg viewBox="115 115 794 794" aria-hidden="true" className={cn("size-6 shrink-0", flowerClassName)}>
        <path
          className={onPrimary ? "fill-current" : "fill-(--logo-petals)"}
          d="M770.794 427.694 A99.08 86.491 0 1 1 770.794 596.306 L666.059 575.36 A23.392 23.392 0 0 0 643.9 613.74 L714.407 693.969 A99.08 86.491 60 1 1 568.385 778.275 L534.159 677.1 A23.392 23.392 0 0 0 489.841 677.1 L455.615 778.275 A99.08 86.491 120 1 1 309.593 693.969 L380.1 613.74 A23.392 23.392 0 0 0 357.941 575.36 L253.206 596.306 A99.08 86.491 0 1 1 253.206 427.694 L357.941 448.64 A23.392 23.392 0 0 0 380.1 410.26 L309.593 330.031 A99.08 86.491 60 1 1 455.615 245.725 L489.841 346.9 A23.392 23.392 0 0 0 534.159 346.9 L568.385 245.725 A99.08 86.491 120 1 1 714.407 330.031 L643.9 410.26 A23.392 23.392 0 0 0 666.059 448.64 Z"
        />
        <circle className={onPrimary ? "fill-primary" : "fill-(--logo-centre)"} cx="512" cy="512" r="55.252" />
      </svg>
      {/* Trimmed to the height of the capitals, so they centre on the flower whatever the font's own spacing. */}
      <span className="[text-box:trim-both_cap_alphabetic]">Collca</span>
    </span>
  )
}
