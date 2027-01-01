---
id: terminal-rendering
type: module-design
title: Shared terminal rendering and stdout backend
status: implemented
tags:
  - rendering
  - stdout
  - terminal
---

# Shared terminal rendering and stdout backend

## Mental model: a declarative view with explicit updates

A Markdown tree says **what the document means**. A `Spec` tree says **how to
present it in a terminal**. For example, a blockquote can become a horizontal
box containing a bar and a column of styled text. The Spec describes that
arrangement, not the final screen coordinates or the commands to draw it.

```text
Markdown → remark → mdast
                      ├─ terminal → Specs ┬─ mount.ts → OpenTUI
                      │                   └─ ansi.ts  → stdout
                      └─ hosted / standalone / print → rehype → HTML
```

The resemblance to React or Vue is the separation between describing a view
and displaying it. There is no reactive runtime in mdv. Changing a value does
not notify a Spec, and mdv does not diff old and new trees. The caller decides
when to rebuild. Only the TUI keeps a live tree of renderables between frames.

## Document and view lifetimes

`parseDocument(source, dialect)` returns a `ParsedDocument`: the source, dialect
and transformed mdast tree together. The terminal treats that tree as read-only
after remark runs. For example, alert rendering removes the marker from a copy
of the affected paragraph, not from the source tree. There is no global cache
of documents. The parser configurations are shared, not their results.
HTML and terminal views recognize extended alerts only at the start of
a blockquote's first block, which must be a paragraph.

`layoutDocument(document, renderNode)` builds fresh Specs using the width,
palette, highlighter and diagram results captured by `createSpecRenderer`.
Stdout serializes once. The TUI keeps the displayed document and its mounted
view. A replacement can be prepared while the old view is still on screen;
keyboard input reads the displayed revision until the swap.

In directory mode, the initial document, sidebar cursor and watch target
share one entry from the scan. `--start-file` selects it by relative path
without reordering the list. Reveal the selection on initial layout.

## What changes when?

Consider a table wider than the reading pane:

- **Edit, open a file or change dialect.** Parse again, derive new Specs
  and replace the mounted blocks. Each remount must destroy the old subtrees
  recursively: detaching a child does not release its OpenTUI registration.
  Source spans connect blocks back to lines for cursor movement, selection
  and measurement.
- **Open the sidebar.** The available width changed. The table may need a
  different layout, but its cells still mean the same thing. Reuse the parse,
  regenerate Specs and remount all blocks. The container and paint hooks stay
  in place. Height-only resizes skip this step.
- **Update a diagram.** Mermaid finds code fences in the same tree. A new
  width can select different ASCII art asynchronously. Ignore stale results;
  rebuild again only if the displayed diagram output changed.
- **Read or page.** Scroll by rendered rows without positioning a cursor.
  The viewport is independent of the source-line selection. To reveal a
  cursor or start a selection, `getVisibleLine` searches the mounted line
  positions, including any partially visible wrapped line. Source line
  numbers can be cached across reflows; screen coordinates cannot.
- **Move the cursor.** Only the highlighted row and possibly the scroll
  position change. Read the mounted geometry and paint the highlight; don't
  rebuild the table.

When adding a feature, ask **which input changed, and what can stay put?**
Keep document meaning in the parser, shared terminal presentation in Spec
factories, and live interaction in the TUI.

## Terminal layout

The pane spans the available terminal width after sidebar and padding.
`createReaderRenderer` caps prose boxes at 84 cells without constraining
their parent. This includes headings, lists, quotes and rules. Tables, fenced
code and Mermaid can use the full pane. They start at the same left edge;
there is no centering or separate horizontal scroll surface.

Each visible top-level block owns the space before it: no extra margin
above the first block, two rows before h1/h2 and one elsewhere. The scroll
box supplies the outer padding. Fenced code keeps its internal padding,
which also maps the fence lines for selection. Hidden definitions and
frontmatter do not count as previous blocks.

`mountSpec` applies the maximum to OpenTUI layout. Cursor geometry reads the
resulting mounted rows, not a division by the pane width. Stdout uses the same
reader Specs and gaps. The ANSI backend honors `maxWidth`; explicit widths
and redirected output use their full width instead of the 84-cell limit.

## Backend boundary

`layoutDocument` indexes link definitions and footnotes once per layout and
passes the original mdast blocks to the renderer. Lists, blockquotes,
directives and footnotes own their markers, indentation and gaps. They
render child blocks **in order through the same dispatcher**, subtracting
the inset from the available width. A list item can contain two lists with
a paragraph between them, a quote can contain a table, and a footnote can
contain code. Don't reconstruct these from a flattened text field.

Nested Specs carry source spans. For a line in a container, measurement
descends into the matching mounted child, then applies the usual code,
row or wrapping rules. Missing spans still use the shape-based fallback;
soft-wrapped multi-line paragraphs do not have exact per-character maps.
Only top-level tables in redirected `--layout auto` output use the source-row
shortcut: a nested source line already includes its enclosing Markdown markers.

`rendering/inline.ts` walks mdast phrasing directly. For prose it emits
styled text chunks, including a separate, muted destination after a link.
A heading, table cell or definition-list row requests just the label, because
the surrounding block owns typography and alignment. Both use the same
reference resolution, image alternatives and sub/superscript conversion.
Deletions use OpenTUI strikethrough or SGR 9. Compact labels and plain stdout
use literal `~~` around deleted runs before measuring and wrapping. A deletion
around a link includes its destination; one inside the label does not.
Nested Markdown styles follow the tree. Inline HTML tags are sibling nodes,
so their open/close state belongs to this run only, not the next paragraph.

Rendering tests inspect the same Specs, ANSI output and mounted frames as
the reader. There is no separate test lexer or block representation.

Text chunks carry text, optional foreground and style flags. Reader prose
uses the terminal default foreground and indexed colors, not RGB values
from a syntax theme. Only `mountSpec` converts those names into OpenTUI
color intents. Omitting the foreground is not equivalent to explicitly
requesting the default: an unset OpenTUI chunk can paint as white.

Terminal headings use bold, underline for the title and visible depth
markers for h3 and below. Links use underline as well as color. Code keeps
Shiki's hex colors; the chrome and interaction tints also use the resolved
theme. Stdout serializes native and indexed prose with SGR resets and palette
indices. Automatic syntax highlighting shares HTML's token contrast fixes.
`specsToAnsi` consumes those Specs without mounting widgets. Neither stdout nor HTTP modules
should import OpenTUI or the legacy lexer at runtime, even via re-exports.
Stdout must not start raw input, mouse capture or an alternate screen.

## Fence languages

`loadFenceLanguages` walks code nodes in the existing mdast before layout.
Shiki's local catalog maps names and aliases to lazy imports; a reader session
retains loaded grammars across edits and file switches. A reflow needs no new
imports. Load before painting, not in a second pass over visible text. The
HTML processor uses the same walk before converting mdast to hast, skipping
blocks claimed by another adapter. Unknown labels keep their source text.

## Stdout contract

`--stdout` is explicit, never inferred from redirection. It accepts one regular file or stdin. In every projection an explicit path wins, `-` selects stdin, and a missing path reads redirected stdin. A stdin snapshot is not watchable. Directories, watch mode, and server/browser options fail rather than silently changing meaning. Empty input emits nothing. Errors use stderr and a nonzero exit status; an early pipe close is normal shell behavior. Browser `--print` renders a piped snapshot in memory.

Width is a positive integer, chosen from `--width`, terminal columns, or 80 when redirected. `--color auto|always|never` defaults to auto. Auto honors nonempty NO_COLOR before FORCE_COLOR, treats FORCE_COLOR=0 as disabled, and otherwise follows stdout's TTY status. Explicit color modes override the environment. Colored code uses the resolved Shiki palette, including system appearance for auto.

The stdout-only `--layout auto|terminal` option controls table presentation,
not TTY detection, color or prose width. In `auto` (default), redirected stdout
passes source lines to the ANSI backend to preserve top-level Markdown table
rows, including escaped pipes and alignment markers. These rows may exceed
the display width but still undergo terminal control filtering.

`terminal` always serializes the rendered table Specs, even in a pipe. Use the
actual cell budget instead of the usual 20-cell minimum for deciding when to
stack a table as labeled records. Fit the record divider to the budget and
wrap fields at word boundaries, breaking long tokens at grapheme boundaries.
This is one-shot output: LF separates visual rows, not source lines.

Plain output uses the same parser, Spec factories and layout without detecting
system appearance or creating a syntax highlighter. Explicit theme names still
need validation. With the default theme, plain output never needs Shiki.
Colored stdout also skips appearance detection and Shiki for automatic themes
when the parsed tree has no code or block math, including in nested containers.
Prose, inline code and tables use the terminal palette alone. Mermaid is
independent of color: its ASCII diagrams change the text.

## Layout and safety

During mounting the TUI records every code box, including those inside
containers. Paint hooks use live box bounds, not the top-level block width.
Cursor and selection tints blend against the code surface inside those bounds
and the ordinary background outside them. Rebuilding replaces the box index.

Heading and table labels are indexed by source line while mounting. Search
uses their displayed text and live wrap offsets so literal deletion markers,
padding and heading prefixes count toward match columns. Repeated field
names in stacked table records are not extra matches. Reflow refreshes
matches against the replacement labels; other lines retain conceal-aware
source search.

The ANSI backend owns wrapping, box composition, padding, margins, and local code backgrounds. Word wrapping crosses style boundaries, and leading indentation alone is not a word-break opportunity. Graphemes are segmented across the combined styled text before measurement; a cluster spanning chunks uses the style at its starting character so neither wrapping nor ANSI codes split it. Character wrapping preserves graphemes, and no-wrap text clips instead of fragmenting diagrams. Widths are terminal cell widths, not string lengths; tabs expand to four-column stops. At extremely narrow widths decorative padding shrinks, row children stack if they cannot each receive a cell, and a grapheme wider than the available row becomes a replacement character. Short row prefixes retain their natural width while wider siblings shrink first. Unspecified box direction is treated as vertical document flow in stdout; explicit rows remain horizontal when space permits.

Outer blank rows and trailing spaces in plain output are omitted. Nonempty output ends with a newline. ANSI styles reset at each line boundary, code backgrounds are confined to code rows, and no page-wide terminal background is set. Shorthand and alpha-valued theme colors are supported; translucent code backgrounds are composited over the theme's page background because ANSI has no alpha channel. Document-controlled escape sequences and nonprinting terminal controls are removed rather than executed. The backend emits styling sequences only, never cursor or screen commands.

In the extended dialect, Mermaid uses the shared ASCII pre-pass with the available code-content width; disabled, missing, failed, or oversized diagram rendering falls back to source. No new hyperlink convention or pager lifecycle is introduced.
