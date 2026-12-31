// My notes on a recipe, with markdown formatting, as on the web's recipe page. Read only: the phone doesn't
// edit recipes. Headings are small bold text so they don't compete with the recipe's own.
import type { Nodes } from "mdast"
import * as React from "react"
import { Linking, Text, View, type TextStyle } from "react-native"
import { readNotes, safeAddress, type NotesTree } from "../logic/notes"
import { Label } from "./kit"
import { font, useColours } from "./theme"

const kids = (n: Nodes): Nodes[] => ("children" in n ? (n.children as Nodes[]) : [])

/** Bold and italic are font files here, not styles, so text inside both needs the file for both. */
const face = (bold: boolean, italic: boolean) => (bold ? (italic ? font.boldItalic : font.bold) : italic ? font.italic : font.regular)

export function RecipeNotes({ notes }: { notes?: string }) {
  const c = useColours()
  const tree = React.useMemo(() => (notes?.trim() ? readNotes(notes) : null), [notes])
  if (!tree) return null
  return (
    <View style={{ gap: 6, borderLeftWidth: 2, borderLeftColor: c.primary, paddingLeft: 14 }}>
      <Label>My notes</Label>
      <Blocks nodes={tree.blocks} tree={tree} />
    </View>
  )
}

function Blocks({ nodes, tree, gap = 10, colour }: { nodes: Nodes[]; tree: NotesTree; gap?: number; colour?: string }) {
  return <View style={{ gap }}>{nodes.map((n, k) => <Block key={k} node={n} tree={tree} colour={colour} />)}</View>
}

function Block({ node: n, tree, colour }: { node: Nodes; tree: NotesTree; colour?: string }) {
  const c = useColours()
  const ink = colour ?? c.ink
  const text: TextStyle = { fontFamily: font.regular, fontSize: 16, lineHeight: 23, color: ink }
  switch (n.type) {
    case "heading":
      return <Text accessibilityRole="header" style={[text, { fontFamily: font.bold }]}><Inline nodes={n.children} tree={tree} bold /></Text>
    case "list":
      return (
        <View style={{ gap: 4 }}>
          {n.children.map((item, k) => (
            <View key={k} style={{ flexDirection: "row", gap: 8 }}>
              <Text style={[text, { minWidth: 16 }]}>{typeof item.checked === "boolean" ? (item.checked ? "☑" : "☐") : n.ordered ? `${(n.start ?? 1) + k}.` : "•"}</Text>
              <View style={{ flex: 1 }}><Blocks nodes={item.children} tree={tree} gap={4} colour={colour} /></View>
            </View>
          ))}
        </View>
      )
    case "blockquote":
      return <View style={{ borderLeftWidth: 1, borderLeftColor: c.line, paddingLeft: 12 }}><Blocks nodes={n.children} tree={tree} colour={c.muted} /></View>
    case "thematicBreak":
      return <View style={{ height: 1, backgroundColor: c.line }} />
    case "table":
      return (
        <View>
          {n.children.map((row, r) => (
            <View key={r} style={{ flexDirection: "row", gap: 12, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.line }}>
              {row.children.map((cell, k) => (
                <Text key={k} style={[text, { flex: 1, fontFamily: face(r === 0, false) }]}><Inline nodes={cell.children} tree={tree} bold={r === 0} /></Text>
              ))}
            </View>
          ))}
        </View>
      )
    case "footnoteDefinition":
      return <Blocks nodes={n.children} tree={tree} colour={c.muted} />
    case "code":
    case "html":
      return <Text style={text}>{n.value}</Text>
    default:
      return <Text style={text}><Inline nodes={kids(n)} tree={tree} /></Text>
  }
}

function Inline({ nodes, tree, bold = false, italic = false }: { nodes: Nodes[]; tree: NotesTree; bold?: boolean; italic?: boolean }): React.ReactNode {
  const link = (key: number, url: string | undefined, children: React.ReactNode) => {
    const to = safeAddress(url)
    if (!to) return <React.Fragment key={key}>{children}</React.Fragment>
    return <Text key={key} accessibilityRole="link" style={{ textDecorationLine: "underline" }} onPress={() => void Linking.openURL(to).catch(() => {})}>{children}</Text>
  }
  return nodes.map((n, k) => {
    const inside = (b = bold, i = italic) => <Inline nodes={kids(n)} tree={tree} bold={b} italic={i} />
    switch (n.type) {
      case "text":
      case "inlineCode":
      case "html":
        return n.value
      case "break":
        return "\n"
      case "strong":
        return <Text key={k} style={{ fontFamily: face(true, italic) }}>{inside(true)}</Text>
      case "emphasis":
        return <Text key={k} style={{ fontFamily: face(bold, true) }}>{inside(bold, true)}</Text>
      case "delete":
        return <Text key={k} style={{ textDecorationLine: "line-through" }}>{inside()}</Text>
      case "link":
        return link(k, n.url, inside())
      case "linkReference":
        return link(k, tree.addresses[n.identifier], inside())
      // An image is a link to it, so opening a recipe never loads something from another site.
      case "image":
        return link(k, n.url, n.alt || "Image")
      case "imageReference":
        return link(k, tree.addresses[n.identifier], n.alt || "Image")
      case "footnoteReference":
        return `[${n.label ?? n.identifier}]`
      default:
        return <React.Fragment key={k}>{inside()}</React.Fragment>
    }
  })
}
