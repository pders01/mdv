# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

mdv is a terminal markdown viewer with vim-style keybindings. It renders markdown files in the terminal with syntax highlighting, built on OpenTUI (terminal UI framework) and Shiki (syntax highlighting).

## Commands

```bash
# Development
bun dev                          # Run with hot reload
bun run src/index.ts <file.md>   # Run directly

# Build
bun run build                    # Compile standalone binary
bun run install-global           # Build and install to /usr/local/bin

# Testing
bun test                         # Run all tests
bun test src/__tests__/rendering/code.test.ts  # Run single test file

# Linting
bun run typecheck                # Check source, scripts and tests
bun run lint                     # Run oxlint
bun run lint:fix                 # Run oxlint with auto-fix
```

## Architecture

### Entry Point & CLI

- `src/index.ts` - Main entry, orchestrates all modules and sets up the TUI
- `src/cli.ts` - CLI argument parsing using Node's `util.parseArgs`

### Rendering Pipeline

Read [the terminal rendering model](src/render/SPEC.md) before changing layout
or update behavior. Specs describe a view; callers explicitly rebuild or repaint.

Markdown block renderers in `src/rendering/`:

- `index.ts` - Dispatch mdast blocks directly. Containers reuse the dispatcher for every child, with an inset for nested layout.
- `reader.ts` - Interactive presentation: cap prose at 84 cells, let tables, code and diagrams use the pane. Stdout uses the dispatcher directly.
- `code.ts` - Syntax-highlighted code blocks via Shiki
- `paragraph.ts` - Paragraphs with inline HTML/escapes/links
- `list.ts` - Ordered/unordered lists with nesting
- `table.ts` - Table rendering
- `blockquote.ts` - Blockquote rendering
- `html.ts` - HTML blocks and inline HTML handling
- `text.ts` - Text utilities (HTML entities, subscript/superscript)

### Parser Pipeline

- `src/source.ts` resolves file, directory or stdin before selecting a view. Stdin snapshots have no filesystem root.
- `src/markdown.ts` configures one grammar for all views: CommonMark, remark-gfm, or extended (default). `src/util/markdown.ts` walks code fences for extended Mermaid rendering.
- `src/render/document.ts` indexes references and lays out original mdast nodes as terminal Specs for TUI and stdout. `src/rendering/inline.ts` projects mdast phrasing directly to styled chunks or compact labels; do not flatten containers into text. Hosted pages, print and standalone export use `src/html/markdown.ts`.
- `bun run bench:commonmark` checks all 652 pinned examples offline using the CommonMark grammar and plain HTML. Test terminal presentation and extensions separately.

### Syntax Highlighting

- `src/highlighting/shiki.ts` - Shiki highlighter setup, language aliases, token-to-chunk conversion, dual-theme HTML for the web UI
- Highlighters start without grammars. `loadFenceLanguages` walks parsed mdast code blocks and deduplicates Shiki’s bundled imports (including aliases). Do not maintain a separate language list, regex scanner or dynamic module path.
- Shiki produces plain text chunks with hex colors and style flags. Only `src/render/mount.ts` converts document chunks to OpenTUI colors and attribute bits.
- `shikiToHtmlDual` renders code with `themes: { light, dark }` + `defaultColor: false` so each span carries `--shiki-light`/`--shiki-dark` CSS vars; the page picks per `prefers-color-scheme`

### Theme System

- `src/theme/colors.ts` - Extract theme colors from Shiki theme
- `src/theme/system.ts` - System appearance detection (`MDV_APPEARANCE` > `COLORFGBG` > `defaults` (macOS) > `gsettings` (Linux) > dark fallback) + `resolveTheme`/`resolveThemeSpec`
- `ThemeColors` type defines the color palette (fg, bg, link, semantic colors)
- TUI prose uses terminal-native colors from `rendering/reader.ts`. Only `mountSpec` translates these into default or indexed OpenTUI colors. Code, overlays and UI use the resolved theme. Colored stdout retains its Shiki palette.
- Default `--theme` is `auto`; `mdv serve` translates `auto` to a `dual` spec so the browser swaps per viewer.

### Input Handling

- `src/input/cursor.ts` - On-demand cursor and visual selection; takes a "cursorable" predicate so blank/gap lines (not yankable) get skipped on j/k movement
- `src/input/search.ts` - Pager-style `/` search: `SearchManager` state machine, `stripMarkdownInline` for conceal-aware column mapping
- `src/input/keyboard.ts` - Vim keybindings (j/k, gg/G, Ctrl-d/u, yy, V, /, n/N); exports `handleContentKey` for pane dispatch
- `src/input/mouse.ts` - Mouse click-to-position (gap areas), coordinate conversion (`mouseYToLine`)
- `src/input/clipboard.ts` - System clipboard integration (pbcopy/xclip)
- `src/input/focus.ts` - Pane focus state machine (`"sidebar" | "content"`) for directory mode
- `src/input/pane-keyboard.ts` - Key dispatcher that routes input to sidebar or content handler based on active pane

### UI Components

- `src/ui/markdown.ts` - `MdvMarkdownRenderable` mounts the shared terminal Specs and exposes `blockStates` for line mapping. Reflows rebuild its children from the same parsed document.
- `src/ui/container.ts` - Main scrollable container, cursor/selection highlighting, code block backgrounds; exposes `reloadContent` (replaces `MdvMarkdownRenderable.document` and resets line mappings) and `isLineCursorable` (predicate for `CursorManager`)
- Cursor highlight is a pre-blended row tint (theme accent over theme bg) so the active row reads on every theme without a full-color band overlapping syntax colors
- `src/ui/statusbar.ts` - Transient overlay for search input, notifications and `=` position info. Never resizes the viewport.
- `src/ui/sidebar.ts` - File tree sidebar for directory browsing mode (vim j/k navigation, Enter to open, `/` search, change markers for `--watch`). Header shows the rootDir basename uppercased + truncated, matching the web sidebar.

### File System

- `src/fs/tree.ts` - Recursive directory scanner for `.md` files, returns sorted `FileTree` with depth info

### Performance Tooling

- `src/perf/overlay.ts` - In-TUI fps/avg/max overlay, toggled via `Ctrl-G`; calls `renderer.setGatherStats(true)` and polls `getStats()` every 200ms
- `src/perf/phase.ts` - Lightweight startup phase profiler. `phase("label", fn)`/`phaseSync` wrap hotspots when `--debug` is set; `dumpPhases()` prints aggregated table grouped by label
- Use `bun run build` for startup measurements. Bun's `--splitting` keeps lazy imports lazy inside one portable executable; source-mode and unsplit builds have different startup costs.
- `scripts/bench-scroll.ts` - Headless `j`-key scroll bench using `@opentui/core/testing` `TestRenderer`
- `scripts/bench-keys.ts` - Per-action bench (j/k, ctrl-d/u, gg/G, V, search, n/N) with avg/p50/p95/p99/max
- `scripts/bench-reload.ts` - Measures construction, document replacement and width-only reflow (before painting)
- `scripts/bench-spec.ts` and `scripts/lib/spec-bench.ts` - Shared offline HTML comparison for `bun run bench:commonmark` and `bun run bench:gfm`. Use the published GFM page, not a cmark-gfm implementation fixture. Report all mismatches; keep the exact set under test.
- `scripts/gen-bench-fixture.ts` - Deterministic markdown generator (seeded mulberry32)

### Type Definitions

- `src/types.ts` - Shared types: `ThemeColors`, `TextChunk`, `Mode`

## Key Implementation Details

### Highlighting System

- Map source lines from mdast positions to the public `MdvMarkdownRenderable.blockStates` array.
- `measureBlockLine` uses code wrap offsets or rendered child positions and falls back to proportional heights.
- Paint cursor, search and selection highlights on the document and sidebar scroll box. `ScrollBox.content` is a geometry facade, not a renderable.

### Selection Model

- **Character-level selection** (mouse drag): handled natively by OpenTUI's renderer (`TextBufferRenderable` with `selectable: true`). Blue highlight, yanked with `y` via `renderer.getSelection()`
- **Line-level selection** (keyboard `V` mode): custom visual mode via `CursorManager`. Yellow tint over theme bg, yanked with `y` via `cursor.getSelectedContent()`
- Yank priority: character selection > visual line selection > `yy` document yank
- `Esc` clears both selection types; `V` clears character selection before entering line mode
- Renderer emits `"selection"` event on mouse-up to sync cursor position after character-level interactions

### Cursor Movement Model

- Cursor only lands on lines covered by a parsed markdown token AND that contain non-whitespace text (predicate: `isLineCursorable` in `container.ts`)
- `moveCursor`/`setCursor`/`moveToFirst`/`moveToLast` snap in the move direction past blanks; falls back to opposite direction at file boundaries
- The initial state is reading. Only cursor and visual modes paint a source-line tint.

### Cursor Highlight (color compositing)

- OpenTUI's `fillRect` blends alpha against the _empty_ cell buffer (which counts as transparent), so `RGBA.fromHex(c); rgba.a = 0.2` renders as 20% color on black, not 20% color on theme bg
- `blendOver(fg, bg, alpha)` in `container.ts` pre-computes the visible tint as a fully opaque RGBA so the result matches "color over bg" on any theme
- Cursor row uses `themeColors.cyan` blended at 22%; visual selection uses `themeColors.yellow` at 28%; same accent in sidebar via `colors.cyan`

### Search System

- Pager-style `/` search with `n`/`N` navigation, works in both content pane and sidebar
- `stripMarkdownInline` strips concealed syntax (headings, links, bold, code spans) to compute accurate column offsets matching rendered output
- Underscore-based bold/italic intentionally not stripped — too ambiguous with code identifiers like `__tests__`
- Index-based match navigation: `nextMatch`/`prevMatch` cycle through individual matches including multiple hits on the same line
- Search highlights drawn via `renderAfter` as per-match `fillRect` at exact `(x + col, y, length, 1)` positions

### Scroll System

- In reading mode the viewport owns position. Arrows scroll one rendered row, paging uses the viewport height minus one row, half pages use half its height.
- `getVisibleLine` looks up measured source spans when entering selection, revealing the cursor or starting search. Don't use a scroll percentage to guess a line.
- Cursor commands move by source line and reveal offscreen targets. Paging or using the wheel dismisses the cursor; visual selection can extend with the arrow and page keys. A click positions the cursor without scrolling.

### Inline Content Rendering

- Paragraphs and list items with mixed-style inline nodes (bold, code, links) use `StyledText` + `TextChunk[]` to render as a single `TextRenderable`
- This ensures word-wrapping happens naturally across style boundaries rather than at flex item boundaries
- Same pattern used by `codeBlockToSpec` for syntax-highlighted code
- Table rows also use this pattern — each row is a single `StyledText` `TextRenderable` to avoid Yoga flex layout adding extra space between cells

### Table Rendering

- Adaptive layout: normal mode (`| ` padded borders) when content fits, compact mode (`|` tight borders) when it doesn't
- Layout decision based on actual shrunk column widths, not natural widths — tries normal first, falls back to compact only if it truly overflows
- Multi-pass column width algorithm: locks small columns (≤10 chars) at natural width, proportionally shrinks large columns, corrects floor-rounding overshoot
- ASCII borders (`|`, `-`) instead of Unicode box-drawing to avoid terminal-dependent width measurement issues
- Separator uses `|` for cross characters so yanked tables are valid markdown
- Table utilities in `src/rendering/table-utils.ts`: `calculateColumnWidths`, `chooseLayout`, `buildSeparatorLine`, `padCell`, `truncateCell`

### Heading Rendering

- All headings are bold. TUI headings use the terminal foreground, with h1 underlined. Colored stdout retains its depth-based theme colors.
- h1/h2 show clean text, h3+ show `###` prefix markers

### Directory Browsing Mode

- Activated when a directory path is passed instead of a file
- Two-pane layout: sidebar (30 cols, file tree) + content (markdown viewer)
- `FocusManager` tracks active pane; single `keypress` listener dispatches to sidebar or content handler
- File switch via sidebar `Enter`: replaces `markdown.document` via `container.reloadContent` and resets cursor and selection.
- Pane switching: `Tab`, `Ctrl-h` (sidebar), `Ctrl-l` (content), `Esc` (back to content)
- `\` toggles the sidebar. Hiding it transfers focus to the reader; focusing it makes it visible before routing keys.
- Zero-cost for single-file mode — all sidebar code behind `isDirectory` branch

### Watch Mode (`--watch`)

- Single-file mode: `fs.watch` on the file path, re-established on `close` to survive macOS rename-based saves
- Directory mode: recursive `fs.watch` on root dir, filtered to known `.md` paths from initial scan
- Debounced at 150ms to collapse rapid editor write events
- Content-diffing guard skips reload if file was touched but not changed
- Currently viewed file: reloads with a "File reloaded" notification
- Other files: marked with `●` in sidebar, cleared when opened

## Key Dependencies

- `@opentui/core` - Terminal UI framework (BoxRenderable, ScrollBox, TextRenderable). `MarkdownRenderable` was the original parser host but is no longer used; `MdvMarkdownRenderable` in `src/ui/markdown.ts` replaces it.
- `shiki` - Syntax highlighting engine
- `unified` + `remark-parse` + `remark-gfm` + `remark-rehype` + `rehype-stringify` - Markdown pipeline shared between the TUI and `mdv serve`
- `remark-frontmatter`, `remark-github-blockquote-alert`, `remark-math` + `rehype-katex`, `remark-wiki-link`, `remark-deflist`, `remark-directive`, `remark-flexible-markers`, `remark-supersub` - Plugin set; full coverage matrix in `README.md`
- The document renderer uses no `marked` APIs. Mermaid has a transitive dependency for its own diagram syntax.

## HTML rendering and delivery

- `src/html/` must not depend on `src/server/`. The caller chooses the delivery target before rendering. Never turn document references into disk or network reads during export.
- `src/html/export.ts` - One standalone page to stdout. No browser chrome, live reload or routes. Escape raw author HTML, turn images into links after reference resolution, render math as native MathML, and embed the local Mermaid module only for actual diagram blocks. Hosted pages accept trusted raw HTML and linked assets. GFM alone applies §6.11 to author HTML; this is not sanitization.

- `src/server/index.ts` - HTTP routes, interactive shell, browser launch and watch lifecycle. Passes the hosted or print target to the renderer.
- `src/html/renderer.ts` - Creates a reusable Markdown processor, highlighter and code adapters. No server, paths or watcher required.
- `--print` implies `--serve --open`, forces the `github-light` Shiki palette, and adds `mdv--print` for the paper-like serif reading layout; directory mode keeps its file list on screen but hides it in `@media print`; `--paper` supports A3/A4/A5/Letter/Legal/Tabloid with A4 as default
- `src/html/styles.ts` combines the reader and paper styles from `src/html/assets/`. The standalone page embeds these; hosted pages prepend them to the application CSS. Only print preview applies the paper rules outside `@media print`.
- `reader.css` owns the document palette and typography. Only dual Shiki blocks use `--shiki-light` and `--shiki-dark`; named themes carry inline colors. `print.css` overrides both for paper. `src/server/assets/app.css` owns the optional directory controls, overlays and preview frame.
- Keep layout relative to the document pane, not the viewport: ordinary blocks share a left edge; top-level tables can grow to fit the pane and scroll locally. CSS background attachment supplies the overflow cues without JavaScript. The same paper styles (11pt/1.45, 20mm side margins, 9pt code) apply to preview and print.
- The window owns scrolling. Hosted pages add plain-key motions without taking over Tab, native scrolling keys, editing or modified shortcuts. Keep single-document pages free of persistent controls.
- `src/html/adapters/shiki.ts` - Code-block adapter; `dual` opt routes to `shikiToHtmlDual`
- `src/html/adapters/mermaid.ts` - Lazy Mermaid loader; paper stays light, otherwise it uses `matchMedia("(prefers-color-scheme: dark)")` and re-renders SVGs on system flips
- The HTML renderer prepares grammars in an async remark transform before synchronous block conversion. Skip languages claimed by another adapter. The server reuses the processor and highlighter across requests; export disposes its renderer after one document.
- Keep the direct KaTeX version and override aligned. Mermaid, rehype-katex and micromark-extension-math still request the older 0.16 line affected by GHSA-238p-pmpm-9mq7. Recheck their ranges on upgrades, regenerate Mermaid, and verify hosted markup, MathML and compiled assets together.
- KaTeX assets (CSS + 60 fonts) are mounted under `/_static/vendor/katex/` via `collectKatexStaticAssets` (`src/server/assets/katex.ts`); `build:binary` embeds the stylesheet and fonts via `--asset`. Only development reads `node_modules/katex/dist/`. Verify the compiled routes with `bun scripts/check-assets.ts ./mdv`
- Only extended syntax reserves `~text~` for subscripts. GFM enables single-tilde strikethrough and extends literal email links with mailto:/xmpp: protocols before layout; CommonMark treats tildes as text.

## Performance Notes

- Terminal views call `parseDocument` once per source revision and dialect. Reuse the tree for Mermaid and `layoutDocument`. Width changes rebuild Specs and mounted children, not the parse. Measure `markdown:parse` separately from `markdown:construct`.
- Shiki highlighter creation is lazy (~15 ms vs ~150 ms eager); fence languages load on demand per file
- Renderer runs at 60 fps target / 120 fps max (OpenTUI defaults are 30/60); j-key handler measures at 1.5–2 ms p50 with plenty of headroom

## Testing

Tests use `bun:test` and are in `src/__tests__/`. Use `src/__tests__/helpers/render-harness.ts` to check the production Spec tree, unwrapped chunks and ANSI layout; `src/__tests__/golden/` holds HTML and TUI snapshots regenerated via `bun run regen-golden` whenever rendering output legitimately changes.

## Commits

- Use conventional commits
- Only use `-` delimited bullet points in commit bodies
