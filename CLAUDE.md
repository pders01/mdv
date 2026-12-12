# Working on mdv

mdv is a Markdown reader with five views in one Bun executable. See
[README.md](README.md) for user-facing behavior and
[src/render/SPEC.md](src/render/SPEC.md) **before changing terminal layout
or update behavior**. Keep the two documents in sync with implementation.

## Commands

Use the Bun version in `.bun-version`. From the repository root:

```sh
bun install --frozen-lockfile
bun run src/index.ts README.md
bun run dev README.md
bun run typecheck
bun run lint
bun test
bun test src/__tests__/render/fidelity.test.ts
bun run build
bun scripts/check-assets.ts ./mdv
```

`bun run build` replaces `./mdv`. To keep an existing local binary use
`bun run build:binary --outfile /path/to/other-mdv`. Use the project scripts:
`--splitting` preserves lazy imports inside one executable and `--asset`
embeds the KaTeX stylesheet and fonts. The Linux target uses glibc. Define
`process.env.OPENTUI_LIBC` at build time so Bun drops OpenTUI's musl import
before resolving optional packages. Source-mode and unsplit builds do not
represent release startup costs.

## Ownership and boundaries

- `src/cli.ts` defines options, validation and help. `src/index.ts` lazily
  dispatches the selected view. Keep help/version free of renderer imports.
  `src/source.ts` owns path precedence, stdin snapshots and single-document
  validation. A snapshot has no filesystem root.
- `src/markdown.ts` configures one remark grammar per dialect. Terminal
  views retain source, dialect and transformed mdast per revision. HTML
  uses the same grammar with presentation plugins. Keep extension behavior
  out of CommonMark. A single tilde means subscript in extended mode,
  strikethrough in GFM and ordinary text in CommonMark.
- `src/highlighting/shiki.ts` walks real code nodes with
  `src/util/markdown.ts`. Import only grammars selected from Shiki's bundled
  registry. Don't maintain a second language list, regex scanner or dynamic
  module path. Plain stdout normally needs no Shiki runtime.
- `src/fs/tree.ts` prunes excluded directories, visits files before subtrees
  and feeds both sidebars. Preserve contiguous subtree order. Exclusion is
  a scanning rule, not authorization for HTTP requests.

## Terminal reader and stdout

`src/render/document.ts` indexes references and passes mdast blocks directly
to `src/rendering/index.ts`. Reuse the dispatcher for nested blocks, in
source order. `src/rendering/inline.ts` handles styled chunks and compact
labels. Avoid intermediate token trees, mutation of mdast and flattening
containers into text. Use terminal cell widths, not string lengths.

- Specs are ordinary data. Only `src/render/mount.ts` turns document chunks
  into OpenTUI colors and attribute bits. Keep native foreground, indexed
  accents and restrained typography in `src/rendering/reader.ts`. Shiki owns
  code, interaction highlights and sidebar colors. `src/render/ansi.ts`
  owns one-shot layout, ANSI serialization and control filtering. Never
  import OpenTUI from stdout or HTML, even through a re-export.
- `src/tui.ts` coordinates source changes, diagrams, watches and reflow.
  `src/ui/markdown.ts` retains the document container and paint hooks,
  destroys old subtrees recursively and exposes live `blockStates`. Read
  the getter again after rebuilding. Input reads the displayed revision
  until its replacement is ready; ignore stale asynchronous results.
- `src/ui/container.ts` maps source lines to mounted blocks.
  `measureBlockLine` uses child positions and wrap offsets before falling
  back to approximate heights. Don't infer source positions from scroll
  percentages. Paint on the document or sidebar scroll box, not the
  `ScrollBox.content` geometry facade. Pre-blend tints: OpenTUI's
  `fillRect` composites against an empty cell buffer.
- `src/input/keyboard.ts` and `pane-keyboard.ts` route input. Reading uses
  rendered rows; the on-demand cursor and visual selection use source
  lines. Skip blank and concealed lines for movement but retain intervening
  lines when copying. Mouse selection takes priority, then visual lines,
  then `yy` for the whole document. Clear collapsed native selections.
- `src/input/search.ts` tracks individual matches, including several on
  one line. Its conceal-aware offsets intentionally leave ambiguous
  underscores alone. `src/ui/statusbar.ts` overlays transient feedback
  without changing viewport size. Hiding the sidebar transfers focus to
  the reader; focusing a hidden sidebar reveals it.
- The terminal watcher follows the initial file list. The HTTP watcher
  also handles new files. Both debounce editor events. Don't add sleeps
  to layout or input handling.

## HTML rendering and delivery

`src/html/` must not depend on `src/server/`. The caller selects hosted,
standalone or print output. `src/html/renderer.ts` owns the processor,
highlighter and adapter registry. Prepare Shiki languages before synchronous
block conversion; skip fences claimed by another adapter. The server reuses
a renderer across requests. Dispose it after export or server shutdown.

- `src/html/export.ts`: one portable document, no application shell. Never
  read or fetch author references. Escape raw HTML, turn images into links,
  use MathML and include the local Mermaid module only for actual diagrams.
  Hosted and print pages accept trusted raw HTML. GFM §6.11 filtering is
  Markdown behavior, **not sanitization**.
- `src/html/styles.ts` composes `reader.css` and `print.css` for all HTML.
  Paper rules apply on screen only in print preview. Keep layout relative
  to the document pane. Named themes style syntax only. Automatic dual
  themes pass just light and dark slots to Shiki. Diagrams follow the
  viewer's preference except on paper.
- `src/server/index.ts` owns routes, assets, watching, browser launch and
  lifecycle. Keep hosted controls in `src/server/assets/`. The window owns
  scrolling; don't override native selection, Tab, modified shortcuts,
  editing or IME input. Single-document views have no persistent chrome.
- Keep the direct KaTeX version and override aligned. Mermaid, rehype-katex
  and micromark-extension-math request the older 0.16 line affected by
  GHSA-238p-pmpm-9mq7. Recheck their ranges when upgrading. Regenerate
  Mermaid with `bun run bundle:mermaid` after changing its dependency tree;
  verify hosted markup, standalone MathML and compiled font routes together.

## Verification

- Use `src/__tests__/helpers/render-harness.ts` to test production Specs,
  chunks and ANSI layout. Check painted frames and source geometry for TUI
  changes. Inspect each changed golden before accepting it; use
  `bun run regen-golden <fixture-name>` for intentional updates.
- `bun run bench:commonmark` must pass 652/652 offline. Use the published
  GFM page, not an implementation fixture. Require all 28 extension
  examples; `bun run bench:gfm` reports all 677 and exits nonzero for the
  [known differences](src/__tests__/fixtures/gfm/README.md). Tests pin
  exact output. Don't change grammars per example.
- Use `bun run bench:scroll` and `bun run bench:keys` for headless frame
  timings; `bun run bench:reload` measures construction, replacement and
  width-only reflow before painting. Distinguish parse, layout, mounting
  and first frame. Ctrl-G toggles the performance overlay; `--debug`
  enables startup tracing.

## Commits

- Use conventional commits
- Only use `-` delimited bullet points in commit bodies
