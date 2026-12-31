// A recipe's notes, with markdown formatting. The recipe page and the side panel both use this.
import * as React from "react"
import Markdown, { type Components } from "react-markdown"
import remarkBreaks from "remark-breaks"
import remarkGfm from "remark-gfm"
import { Eyebrow } from "./components"

/** Headings stay small: the notes sit inside a recipe that has headings of its own. */
const heading = (Tag: "h3" | "h4") =>
  function NotesHeading({ children }: { children?: React.ReactNode }) {
    return <Tag className="mt-1 text-sm font-semibold first:mt-0">{children}</Tag>
  }
const Heading = heading("h3")
const Subheading = heading("h4")

const link = "underline underline-offset-4 [overflow-wrap:anywhere] hover:text-muted-foreground"

const components: Components = {
  h1: Heading,
  h2: Heading,
  h3: Subheading,
  h4: Subheading,
  h5: Subheading,
  h6: Subheading,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  a: ({ href, children }) => <a className={link} href={href} target="_blank" rel="noreferrer">{children}</a>,
  // An image becomes a link to it, so opening a recipe never loads something from another site.
  img: ({ src, alt }) => <a className={link} href={typeof src === "string" ? src : undefined} target="_blank" rel="noreferrer">{alt || "Image"}</a>,
  ul: ({ children }) => <ul className="flex list-disc flex-col gap-1 pl-5">{children}</ul>,
  ol: ({ children, start }) => <ol start={start} className="flex list-decimal flex-col gap-1 pl-5">{children}</ol>,
  blockquote: ({ children }) => <blockquote className="flex flex-col gap-2 border-l border-border pl-3 text-muted-foreground">{children}</blockquote>,
  code: ({ children }) => <code className="bg-muted px-1 font-mono text-[13px]">{children}</code>,
  pre: ({ children }) => <pre className="whitespace-pre-wrap">{children}</pre>,
  hr: () => <hr className="border-border" />,
  table: ({ children }) => <div className="overflow-x-auto"><table className="border-collapse text-left">{children}</table></div>,
  th: ({ children, style }) => <th style={style} className="border-b border-input py-1 pr-4 font-semibold">{children}</th>,
  td: ({ children, style }) => <td style={style} className="border-b border-border py-1 pr-4 align-top">{children}</td>,
}

/**
 * The formatted text on its own. A single line break stays a line break, so notes typed as plain text keep
 * their lines. One ~ is left alone: people write "~20 min", and only ~~two~~ cross something out.
 * HTML in a note isn't run; it shows as typed.
 */
export function NotesText({ children }: { children: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 text-sm [overflow-wrap:break-word]">
      <Markdown remarkPlugins={[[remarkGfm, { singleTilde: false }], remarkBreaks]} components={components}>{children}</Markdown>
    </div>
  )
}

export function RecipeNotes({ notes }: { notes?: string }) {
  if (!notes?.trim()) return null
  return (
    <div className="mt-2 flex min-w-0 flex-col gap-1 border-l-2 border-primary pl-4">
      <Eyebrow>My notes</Eyebrow>
      <NotesText>{notes}</NotesText>
    </div>
  )
}
