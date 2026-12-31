// Reads a recipe's notes as markdown. The same rules as the web's (pantry-app/src/recipe-notes.tsx): a single
// line break stays a line break, one ~ is left alone ("~20 min"), and HTML shows as typed.
import type { Definition, Root, RootContent } from "mdast"
import remarkBreaks from "remark-breaks"
import remarkGfm from "remark-gfm"
import remarkParse from "remark-parse"
import { unified } from "unified"

const reader = unified().use(remarkParse).use(remarkGfm, { singleTilde: false }).use(remarkBreaks)

export type NotesTree = { blocks: RootContent[]; /** Addresses for [text][name] links, by name. */ addresses: Record<string, string> }

export function readNotes(notes: string): NotesTree {
  const root = reader.runSync(reader.parse(notes)) as Root
  const isAddress = (n: RootContent): n is Definition => n.type === "definition"
  return {
    blocks: root.children.filter((n) => !isAddress(n)),
    addresses: Object.fromEntries(root.children.filter(isAddress).map((d) => [d.identifier, d.url])),
  }
}

/** Only web and email addresses open from a note. */
export const safeAddress = (url: string | undefined): string | undefined => (url && /^(https?:\/\/|mailto:)/i.test(url) ? url : undefined)
