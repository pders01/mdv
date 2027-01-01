# Changelog

## 0.33.0

- Open a directory at a specific file with `mdv --start-file guides/setup.md ./docs`.
  The sidebar reveals the selected file without changing the order, and
  `--watch` follows it from the start.
- Use `--stdout --layout terminal --width 80` to fit Markdown tables to
  terminal columns even in a pipe. Wide tables become labeled records with
  wrapped values. By default, redirected output still preserves the original
  top-level table rows.
- Speed up colored `--stdout` with the default theme by skipping appearance
  detection and syntax highlighting setup when there is no code block or
  display math.

## 0.32.11

- Colored `--stdout` now uses the interactive reader's native prose colors,
  typography and spacing. Terminal prose wraps at 84 columns by default;
  explicit widths and redirected table rows are still respected.
- Improve automatic syntax contrast and paint code backgrounds and selection
  tints inside lists and blockquotes.
- Preserve strikethrough across links and line breaks. Plain output and
  compact labels keep visible deletion markers, and search highlights
  follow the displayed heading and table text.
- Recognize alerts only at the start of a quote in all five views. HTML
  now labels block directives and keeps inline directives inside paragraphs.
- Fix a crash when terms or definitions contain strikethrough. Definition
  lists retain inline formatting and reference links.
- Keep the paper and file-list toggle in place when opening or closing
  the sidebar in print preview.

## 0.32.2

- The browser sidebar now adjusts indentation to the deepest directory
  so nested files stay readable without losing the folder hierarchy.

## 0.32.1

- Fix the Linux x86-64 release build. It now bundles OpenTUI's glibc
  library without requiring the optional musl package.
- Build the Linux executable in regular CI as well as on release tags.

## 0.32.0

mdv opens as a pager. Scroll through a document without a cursor, then
select and copy the original Markdown when you need it.

### Reading and copying

- The arrows scroll rendered rows. Space and `b` turn pages. Press `j` or
  `k` to reveal the source cursor, `V` to select lines and `y` to copy.
  Esc returns to reading. Press `=` for file and position information.
- Terminal prose uses your terminal's colors and wraps at 84 columns.
  Tables, code and diagrams have the full pane available.
- Nested lists, quotes, tasks, tables and multi-paragraph footnotes keep
  their content and order. Redirected `--stdout` preserves top-level table
  source rows, even when they exceed `--width`.

### Input and output

- All views accept stdin. Try `git show HEAD:README.md | mdv --print`.
  A path takes precedence over a pipe. Watching requires a file or directory.
- Save a portable document with `mdv --html README.md > README.html`.
  It needs no server, treats raw HTML as text and links to images instead
  of reading or downloading them.
- Hosted and saved HTML share a reading layout and print stylesheet.
  Browser navigation and selection stay native. Print preview uses a
  light serif layout; use the browser's print dialog to save a PDF.
- Choose `--dialect commonmark`, `gfm` or `extended`. Extended remains the
  default. All bundled Shiki languages and aliases load on demand.

### Upgrading from 0.31

- The terminal no longer highlights a line or shows a status bar by default.
  Existing Vim motions are available alongside pager controls.
- Use `serve` or `--print` with browser-only flags such as `--open` and
  `--port`. Use `--paper` with `--print`. Misplaced options now report an
  error instead of being ignored.
- Startup loads only the modules needed by the selected view. Directory
  scans skip excluded subtrees. Reloading and resizing release old widgets.
- Release binaries now include the KaTeX stylesheet and fonts needed for
  browser and print equations. No local package installation is required.
