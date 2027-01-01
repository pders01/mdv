# mdv

Read Markdown in the terminal, pipe it to another tool, or open it in a
browser. The terminal reader starts like a pager: no cursor or status bar
until you need one.

```sh
mdv README.md                       # Interactive terminal
mdv --stdout README.md | less       # Rendered text
mdv --html README.md > README.html  # Standalone HTML
mdv serve --open README.md          # Browser
mdv --print README.md               # Print preview
```

All five views read from stdin. Omit the path when piping, or pass `-`.
A named path takes priority over a pipe. If the path is called `serve`,
use `mdv -- serve` to distinguish it from the command.

```sh
git show HEAD:README.md | mdv
git show HEAD:README.md | mdv --html > previous.html
git show HEAD:README.md | mdv serve -
git show HEAD:README.md | mdv --print
```

## Install

Download the [latest release](https://github.com/pders01/mdv/releases/latest)
for your platform. The executable includes its runtime, syntax grammars and
browser assets. **You don't need Bun to run it.**

| Platform | Archive |
| --- | --- |
| macOS, Apple Silicon | [mdv-darwin-arm64.tar.gz](https://github.com/pders01/mdv/releases/latest/download/mdv-darwin-arm64.tar.gz) |
| macOS, Intel | [mdv-darwin-x64.tar.gz](https://github.com/pders01/mdv/releases/latest/download/mdv-darwin-x64.tar.gz) |
| Linux, x86-64 (glibc) | [mdv-linux-x64.tar.gz](https://github.com/pders01/mdv/releases/latest/download/mdv-linux-x64.tar.gz) |

In the download directory, set `name` to the archive name without `.tar.gz`:

```sh
name=mdv-darwin-arm64
tar -xzf "$name.tar.gz"
mkdir -p "$HOME/.local/bin"
install -m 755 "$name" "$HOME/.local/bin/mdv"
export PATH="$HOME/.local/bin:$PATH"
mdv --version
```

If `~/.local/bin` isn't already on your path, add the `export` line to your
shell's startup file. For a source build, see [Development](#development).

## Read in the terminal

Use the arrows to scroll through wrapped text. Press Space to turn the page,
`/` to find a passage, and `q` to quit. Prose wraps at up to 84 columns.
Tables, code and diagrams can use the full pane.

| Keys | Action |
| --- | --- |
| ↑ / ↓ | Scroll one screen row |
| Space, `f`, Ctrl-f, PageDown | Page forward with one row of overlap |
| `b`, Ctrl-b, PageUp | Page back |
| `d` / `u`, Ctrl-d / Ctrl-u | Move half a page down / up |
| `gg` / `G`, Home / End | Jump to the start / end |
| `/`, then Enter | Search the active pane |
| `n` / `N` | Next / previous match |
| `=` | Briefly show the filename and source position |
| Esc | Clear the selection, cursor or search without losing your place |
| `q`, Ctrl-c | Quit |

### Copy Markdown or rendered text

Search highlights follow the displayed heading and table text, including
visible deletion markers and table padding.

To copy a passage, search for it, press **`V`** at the match, extend the
selection with `j` / `k` or the arrows, then press **`y`**. You get the
original Markdown, including formatting and intervening blank lines.

- Press `V` while reading to start at the first visible source line.
- Press `j` or `k` to reveal the cursor there, then move by source line.
- Press `yy` with no selection to copy the whole document.
- To copy rendered text instead, drag with the mouse and press `y`.
  Use `--no-mouse` to leave mouse handling to the terminal.

Terminal copying uses `pbcopy` on macOS and requires `xclip` on Linux.

### Browse and watch files

```sh
mdv .
mdv -e drafts -e tmp ./docs
mdv --start-file guides/setup.md ./docs
mdv --watch README.md
mdv --watch ./docs
```

A directory opens a sidebar of `.md` files. Press Tab to switch panes,
Ctrl-h to focus the sidebar, Ctrl-l to focus the reader, or `\` to hide or
show the list. In the sidebar, use the arrows or `j` / `k`, search with `/`,
and press Enter to open a file. Esc returns to the reader.

Use `--start-file` to open a specific file without losing the sidebar. Give its
path relative to the directory. It must appear in the file list. Without this
option the terminal reader opens the first file.

`--watch` reloads the open file. In a terminal directory session, a dot marks
other changed files in the original list. Reopen the directory to discover
new files. A pipe supplies a single snapshot, so it can't be watched.

Repeat `--exclude <dir>` (or `-e`) to skip directory names in scans. By
default mdv skips `.git`, `.hg`, `.svn`, `node_modules`, `vendor`, `dist`,
`build`, `.next`, `.nuxt`, `__pycache__`, `.venv` and `target`.

## Render text for a pipeline

```sh
mdv --stdout --width 100 README.md > readme.txt
mdv --stdout --color always README.md | less -R
git show HEAD:README.md | mdv --stdout --color never
git show HEAD:README.md | mdv --stdout --layout terminal --width 60 --color always - | less -R
```

Use `--stdout` explicitly. It renders once without opening the interactive
reader. Both `--stdout` and `--html` take a single file or stdin, not a
directory. Diagnostics go to stderr.

- **Width:** terminal columns, or 80 when redirected. Set `--width` to a
  positive integer to override the reader's default 84-column prose limit.
- **Tables:** With the default `--layout auto`, redirected top-level Markdown
  tables keep their original rows, including alignment, escaped pipes and
  inline syntax. A table can exceed the width so the next tool can still
  parse it. Use `--layout terminal` for display rows even in a pipe. Tables
  that don't fit become labeled records, with long values wrapped to width.
- **Color:** `--color auto` uses ANSI colors on a terminal and plain text in
  a pipe. It honors `NO_COLOR` before `FORCE_COLOR` (`0` disables color).
  Explicit `always` or `never` overrides both. Layout, width and color flags
  apply only to `--stdout`.

For a fixed-width display, pass the available width in terminal cells. With
`--layout terminal --color always`, each styled row resets before its newline.
The only escape sequences are ANSI styles, not cursor or screen commands.
Empty input emits nothing. At width 1 a two-cell character becomes `�`.

## Save a standalone HTML file

```sh
mdv --html guide.md > guide.html
mdv --html --no-mermaid guide.md > smaller.html
```

Open the file directly in a modern browser. It includes the same reading and
print styles as the hosted view, without navigation controls or a server.
Equations use native MathML. A document with Mermaid diagrams embeds one
copy of the renderer (about 4.7 MB). Use `--no-mermaid` for highlighted
source instead. Exports without diagrams contain no scripts.

Export doesn't fetch URLs or read files referenced by Markdown. Raw HTML
appears as text. Images become links labeled with their alternatives;
linked images keep the outer link. Relative links resolve from the saved
HTML file. Links can also use fragments, HTTP(S), `mailto:` and `tel:`.

## Read in a browser

```sh
mdv serve --open ./docs
mdv serve --watch --port 0 README.md
mdv serve --contained-tables ./docs
```

`mdv serve` (also `mdv --serve`) listens on `http://localhost:4280` by
default. Use `--open` to launch a browser, `--port 0` for a free port, or
`--host` to change the bind address. Stop the server with Ctrl-c.
`--watch` refreshes the page on Markdown changes and restores your reading
position when browser storage is available.

**Serve and print only trusted documents.** These views allow raw HTML.
A file also makes its containing directory available for relative links
and images. Directory exclusions filter the file list, not HTTP access.
Keep the default local address unless you intend to share that content.
Piped Markdown is served from memory without a local file root.

Browser scrolling, selection, Tab and Find work as usual. Optional shortcuts
include `j` / `k`, `d` / `u`, `f` / `b`, `gg` / `G` and `/`, `n`, `N`.
A directory adds a collapsible file list. Toggle it with `\` and open a
file with Enter. On a served page, `yy` copies the text of the block nearest
the top of the window, not the whole Markdown source.

Wide tables can use the pane and scroll horizontally. Use
`--contained-tables` to keep them in the reading column.

### Print or save a PDF

```sh
mdv --print README.md
mdv --print --paper letter ./docs
```

`--print` starts the local server and opens a continuous paper preview.
The paper stays in place when you toggle the file list. On narrow screens
the list opens over the preview.
Use the browser's print dialog to paginate, print or save a PDF. Choose
`a4` (default), `a3`, `a5`, `letter`, `legal` or `tabloid` with `--paper`.

Printing a hosted or saved page uses the same serif typography. Navigation
disappears, code wraps, and labeled Markdown tables with six or more columns
and data rows print as records. Smaller tables stay side by side.

## Markdown and highlighting

Choose the grammar independently of the view, for example
`mdv --dialect commonmark README.md` or `mdv --html --dialect gfm README.md`.

- **`extended`** (default) supports tables, tasks, footnotes, frontmatter,
  math, Mermaid diagrams, alerts, wiki links, definition lists, directives,
  highlights, subscripts and superscripts. Use `~~text~~` for strikethrough;
  single tildes mark subscripts. Alert names are case-insensitive. Both
  `> [!WARNING]` and `:::warning` produce a labeled warning. A quote marker
  must start the first paragraph of the quote; later markers stay literal.
- **`gfm`** enables [GitHub Flavored Markdown](https://github.github.com/gfm/)
  extensions including tables, task lists, strikethrough and automatic links.
  The GFM tag filter is not HTML sanitization.
- **`commonmark`** uses [CommonMark 0.31.2](https://spec.commonmark.org/0.31.2/)
  without extension syntax. Mermaid fences remain code.

Plain stdout and terminal labels such as table cells keep `~~` around deleted
text. Styled terminal prose uses the strikethrough attribute instead.
The terminal shows equations as source and footnote definitions where they
occur. For diagrams, install the optional `mermaid-ascii` command. If the
command is missing or the result is too wide, mdv shows the source.
Browser diagrams use a bundled renderer. `--no-mermaid` keeps the source in
every view.

All [Shiki languages and aliases](https://shiki.style/languages) are
available offline. Fence labels such as `perl`, `sql`, `tsx` and `c#` are
case-insensitive. Grammars load on demand. Unknown labels leave code plain.

```sh
mdv --list-themes
mdv --theme dracula README.md
MDV_APPEARANCE=light mdv ./docs
```

The interactive reader and colored `--stdout` use your terminal's colors for
prose. With the default theme, colored stdout skips syntax setup unless the
document contains a code block or display math. Themes control code and
interactive highlights. Automatic syntax colors
adjust low-contrast GitHub tokens; explicit themes retain their own colors.
The default `auto` checks `MDV_APPEARANCE` (`light` or `dark`), `COLORFGBG`,
then the system appearance, falling back to dark. HTML follows the browser
preference; a named theme changes syntax colors only. Print stays light.

## Development

Use the [Bun](https://bun.sh) version in [`.bun-version`](.bun-version).

```sh
git clone https://github.com/pders01/mdv.git
cd mdv
bun install --frozen-lockfile
bun run src/index.ts README.md
bun run typecheck
bun run lint
bun test
bun run build
bun scripts/check-assets.ts ./mdv
```

`bun run build` creates a self-contained `./mdv`. Use the project command
so the executable includes all browser and print assets. See
[the rendering model](src/render/SPEC.md) for how Markdown becomes a view.

Bun applies a [local patch to remark-deflist](patches/remark-deflist@1.0.0.patch)
during installation. It keeps parsed inline nodes instead of serializing and
reparsing terms and definitions. Recheck the cross-view definition-list tests
before upgrading or removing the patch.

The offline HTML checks require all 652 CommonMark and all 28 published GFM
extension examples to pass. The full GFM comparison reports 665/677 and
exits nonzero. Tests pin the exact output for the twelve
[documented differences](src/__tests__/fixtures/gfm/README.md) instead of
skipping them.

```sh
bun run bench:commonmark
bun run bench:gfm --section '(extension)'
```

Run `bun run audit:views` to compare the same [fixture](src/__tests__/fixtures/views/README.md)
across all five views. It writes TUI text and styled spans, ANSI and plain
stdout, and offline browser snapshots to `out/views/`. Open the HTML files
directly or capture them with an installed Playwright CLI and Chromium:

```sh
cd out/views
for page in hosted standalone print print-collapsed; do
  playwright screenshot --viewport-size 1440,900 "file://$PWD/$page.html" "$page.png"
done
```

### Publishing to Homebrew

After a stable GitHub release, the [release workflow](.github/workflows/release.yml)
calls [Update Homebrew tap](.github/workflows/homebrew.yml). It downloads the
three published tarballs, calculates SHA-256 checksums, and commits only
`Formula/mdv.rb` to `pders01/homebrew-md`. No commit is made if the formula
already matches. Older versions, drafts and prereleases are rejected.

**One-time setup:** In `pders01/mdv`, add the Actions repository secret
`HOMEBREW_TAP_TOKEN`. Use a fine-grained GitHub token restricted to
`pders01/homebrew-md` with **Contents: Read and write** and permission to push
to its `main` branch. The default workflow token cannot write to another repo.

**Recovery:** If publishing the formula fails, the GitHub release remains
available. Run **Actions → Update Homebrew tap → Run workflow** on `main`
with the published tag, or use:

```sh
gh workflow run homebrew.yml --repo pders01/mdv --ref main -f tag=v0.32.11
```

This also works for releases made before automation was enabled. Do not
rebuild or retag a release just to refresh Homebrew.

Run `mdv --help` for all options. See [release notes](CHANGELOG.md) for changes.

[MIT license](LICENSE)
