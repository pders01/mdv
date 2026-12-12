# mdv

A terminal Markdown reader with pager controls and Vim-style selection, built with [OpenTUI](https://opentui.com) and [shiki](https://shiki.style) for syntax highlighting.

## Requirements

- [Bun](https://bun.sh) v1.0 or later

## Installation

### From GitHub Releases (recommended)

Download the latest binary for your platform from [Releases](https://github.com/pders01/mdv/releases):

```bash
# macOS (Apple Silicon)
curl -LO https://github.com/pders01/mdv/releases/latest/download/mdv-darwin-arm64.tar.gz
tar xzf mdv-darwin-arm64.tar.gz && sudo mv mdv-darwin-arm64 /usr/local/bin/mdv

# macOS (Intel)
curl -LO https://github.com/pders01/mdv/releases/latest/download/mdv-darwin-x64.tar.gz
tar xzf mdv-darwin-x64.tar.gz && sudo mv mdv-darwin-x64 /usr/local/bin/mdv

# Linux (x64)
curl -LO https://github.com/pders01/mdv/releases/latest/download/mdv-linux-x64.tar.gz
tar xzf mdv-linux-x64.tar.gz && sudo mv mdv-linux-x64 /usr/local/bin/mdv
```

### From source

```bash
git clone https://github.com/pders01/mdv.git
cd mdv
bun install

# Build for current platform
bun run build
sudo mv mdv /usr/local/bin/

# Or use the install script
bun run install-global
```

### Run without installing

```bash
bun run src/index.ts README.md
```

## Usage

```bash
# View a markdown file
mdv README.md

# Browse a directory of markdown files
mdv ./docs
mdv .

# Read from stdin (pipe)
cat README.md | mdv
curl -s https://example.com/doc.md | mdv

# Render once to stdout (no TUI)
mdv --stdout README.md
cat README.md | mdv --stdout -

# Save a standalone HTML document
mdv --html README.md > README.html

# Watch a file for live reload
mdv -w README.md

# Watch a directory (reloads active file, marks changed files in sidebar)
mdv -w ./docs

# Serve a directory over HTTP with Vim-style navigation on the web
mdv serve ./docs

# Serve with live reload — page refreshes on every save
mdv serve ./docs --watch

# Open a distraction-free, paper-like reading and print view
mdv --print README.md

# With a specific theme
mdv -t dracula README.md

# Exclude directories when browsing
mdv -e drafts -e tmp ./docs

# List available themes
mdv --list-themes
```

All views accept a named file, `-` for stdin, or a pipe without an input path.
An explicit path takes priority over redirected stdin. A pipe supplies one
snapshot: `--watch` requires a file or directory. In the browser and print
views, mdv serves the snapshot from memory without exposing the current
directory. Relative files such as local images are not available in that mode.
Stop the server with Ctrl-C.

```sh
git show HEAD:README.md | mdv --print
git show HEAD:README.md | mdv serve -
```

## Markdown dialects

Choose syntax independently of the view:

```sh
mdv --dialect commonmark guide.md
mdv --stdout --dialect gfm README.md
mdv serve --dialect extended docs/
```

- **commonmark** uses the [CommonMark 0.31.2](https://spec.commonmark.org/0.31.2/) grammar.
  Bare URLs, wiki links, frontmatter delimiters and pipe tables have no special
  extension syntax. Mermaid fences remain code.
- **gfm** enables remark-gfm, including tables, task lists, strikethrough and
  automatic links. This is not a claim of full GitHub renderer parity.
- **extended** (default) retains the existing grammar, including frontmatter,
  math, Mermaid diagrams, alerts, wiki links, directives and sub/superscripts.

The offline `bun run bench:commonmark` check requires all 652 official examples
to match plain HTML in CommonMark mode, allowing equivalent text escapes and
a final newline. The terminal views share the parser but present the document
as terminal text, not HTML.

`bun run bench:gfm --section '(extension)'` checks all 28 extension examples
from the [published GFM spec](https://github.github.com/gfm/). The full
`bun run bench:gfm` reports **665/677** and exits nonzero. We run every example
with all GFM extensions enabled: five base examples omit automatic links, five
expect unfiltered script or style tags, and two use older HTML comment rules.
Tests pin these differences rather than silently skipping them.

Hosted pages accept raw HTML. GFM filters the nine tags specified in
[§6.11](https://github.github.com/gfm/#disallowed-raw-html-extension-), but
this is not sanitization. Only serve or print documents you trust. Standalone
export has a separate policy for author HTML and references.

## Stdout Mode

Use `--stdout` for one-shot terminal output, shell pipelines, or a pager:

```bash
mdv --stdout --theme dracula README.md
cat README.md | mdv --stdout --width 100 -
mdv --stdout --color always README.md | less -R
mdv --stdout --color never README.md > rendered.txt
```

This mode shares the TUI's Markdown parser, Shiki syntax highlighting, adaptive tables, and Mermaid ASCII rendering. Colored stdout uses the selected theme for prose as well as code. `--no-mermaid` keeps diagrams as source code; the optional `mermaid-ascii` binary is used otherwise, with source fallback when unavailable or too wide.

Width defaults to the terminal's columns, or **80** when redirected. Override it with `--width <positive integer>`. `--color auto` (the default) enables truecolor ANSI only on a terminal, honors `NO_COLOR` and `FORCE_COLOR` (`0` disables), and emits plain text when redirected. Explicit `always` or `never` overrides those environment variables. `--theme auto` detects system appearance only for colored output. Plain output skips syntax highlighting but still validates explicit theme names.

When redirected, top-level Markdown tables keep their source rows, including
alignment, escaped pipes and inline syntax. These rows may exceed `--width`
so downstream tools can still parse them. Prose still wraps, and the overall
output is rendered text, not a lossless Markdown export.

Pass one regular file or use stdin. Empty input produces no output. Directories, `--watch`, and browser/server options are rejected; errors go to stderr. Stdout mode is never selected automatically, does not enter the alternate screen, and does not capture keyboard or mouse input. `--print` remains the browser print view.

## Standalone HTML

```sh
mdv --html README.md > README.html
git show HEAD:guide.md | mdv --html --theme github-light > guide.html
mdv --html --no-mermaid - < notes.md > notes.html
```

Open the file directly in a modern browser. No server, project checkout,
or network connection is needed to read the document. Like `--stdout`,
`--html` accepts one file or stdin, not directories or watch mode.

- Styles and syntax highlighting are inline. The default theme follows the
  reader's light/dark preference. Print from the browser for a paper layout.
- In extended mode, equations use native MathML. A document with Mermaid
  diagrams embeds one copy of the renderer (about 4.7 MB after encoding).
  Use `--no-mermaid` to keep the source instead. Other exports have no scripts.
- Export never downloads or reads files named by the Markdown. Images become
  links labeled with their alternative text; linked images keep the outer
  link. Relative links resolve from the **saved HTML file**, not the original
  Markdown. Move related files with it if you want those links to work.
- Raw HTML is shown as text. Links allow relative destinations, fragments,
  HTTP(S), email and phone numbers. Use `mdv serve` for trusted documents that
  rely on embedded HTML or adjacent images.

## Directory Browsing

Pass a directory instead of a file to open a sidebar file browser:

```bash
mdv ./docs
```

This recursively scans for `.md` files and displays them in a navigable sidebar. The following directories are excluded by default: `node_modules`, `.git`, `vendor`, `dist`, `build`, `.next`, `.nuxt`, `__pycache__`, `.venv`, `target`, `.hg`, `.svn`.

Use `-e`/`--exclude` to add custom exclusions (repeatable).

## Serve Mode

Use `mdv serve` to read Markdown over HTTP. A file or pipe opens directly
on the document, without a sidebar, status bar or startup hints. A directory
adds a collapsible file list labeled with the directory name:

```bash
mdv serve ./docs
```

The served reader and standalone HTML share one layout. Prose wraps at
70ch, and code has a wider column with the same left edge. Wide tables
and diagrams can use the full pane. Tables and default code blocks show
subtle edge shadows where there is more to scroll. To keep tables at the
prose width in the served view, use `--contained-tables`:

```bash
mdv serve ./docs --contained-tables
```

The default URL is `http://localhost:4280`. The reader follows the browser's
light/dark preference, independent of the host running mdv. With `--theme auto`,
highlighted code follows that preference too. A named theme such as
`--theme dracula` changes highlighted code, not prose, diagrams or navigation.

The browser owns scrolling, selection, Tab, Find and modified shortcuts.
For optional Vim motions in served pages, use `j`/`k` for one line,
`d`/`u` for half a page, `f`/`b` for a page and `gg`/`G` for the start/end.
Use `/` to search the current pane and `n`/`N` to cycle results. In directory
mode, toggle the file list with `\`, navigate the list with arrows or `j`/`k`,
press Enter to open a file, and Esc to return to the document.

### Print view

Use `--print` for a distraction-free, paper-like reading view:

```bash
mdv --print README.md
```

Browser printing from `--html` or `serve` uses the same serif paper styles
as `--print`. Code wraps, ordinary tables keep their columns and wide Markdown
tables with labels (six or more columns) print as records. Controls are not
printed.

`--print` implies `--serve --open`. It also applies the paper styles on screen,
with a continuous A4 preview rather than simulated page breaks. The shared
paper layout favors comfortable reading over page count: 11pt serif text,
1.45 line spacing, 20mm side margins, and 9pt code. The browser determines
pagination in its print dialog.

Choose another common paper format with `--paper`:

```bash
mdv --print --paper letter README.md
mdv --print --paper a5 README.md
```

Supported sizes are `a3`, `a4`, `a5`, `letter`, `legal`, and `tabloid`.

### Live reload

Pass `--watch` and the page refreshes whenever a markdown file in the served tree changes (creates and renames included):

```bash
mdv serve ./docs --watch
```

Scroll position, sidebar cursor, and pane focus are preserved across reloads via `sessionStorage`, so saving a file lands you back at the same place — no manual re-scrolling.

### Mermaid diagrams

Fenced ` ```mermaid ` blocks render client-side from a locally-vendored mermaid bundle. The bundle is lazy-loaded only when a page actually contains a mermaid fence, so docs without diagrams pay zero bytes. Pass `--no-mermaid` to show the syntax-highlighted diagram source instead.

### Serve options

```
    --serve           Serve over HTTP instead of TUI (or use the `serve` subcommand)
-p, --port <port>     Port to bind (default: 4280)
    --host <host>     Host to bind (default: localhost)
-o, --open            Open the URL in the default browser
    --print           Open a paper-like web reading and print view
    --paper <size>    Paper size: a3, a4, a5, letter, legal, tabloid (default: a4)
    --contained-tables Keep web tables within the centered text column
-q, --quiet           Suppress startup banner and access log
-w, --watch           Live reload on file changes
    --no-mermaid      Skip the mermaid adapter
```

## Themes

Default `--theme=auto` picks `github-light` or `github-dark` based on system appearance. Detection ladder:

1. `MDV_APPEARANCE=light|dark` env var (explicit override)
2. `COLORFGBG` env var (set by some terminals)
3. macOS: `defaults read -g AppleInterfaceStyle`
4. Linux: `gsettings get org.gnome.desktop.interface color-scheme`
5. Falls back to `dark`

In the terminal reader, body text uses your terminal's foreground and
background. Headings use bold rather than a different color for each level.
Links are underlined. Links, inline code, dividers and alert labels use your
terminal palette. The Shiki theme controls code blocks, the sidebar and
interaction highlights.

In `mdv serve` and `--html`, the browser picks the appearance. `--theme` controls syntax highlighting only.

```bash
# Force light/dark for one run regardless of system
MDV_APPEARANCE=light mdv ./docs

# Pick an explicit theme
mdv -t dracula README.md

# Browse all available themes
mdv --list-themes
```

All [Shiki languages and aliases](https://shiki.style/languages) are available offline.
Use a fence label such as `perl`, `sql`, `tsx`, `dockerfile` or `c#`. Labels are
case-insensitive. mdv loads grammars on demand for actual code blocks, including
those nested in lists and quotes. Unknown labels leave the code unhighlighted.
Plain stdout never loads a grammar.

## Keybindings

Prose wraps at up to 84 columns in the terminal reader. Tables, code and
diagrams can use the full pane. They share the same left edge. This reading
width does not apply to `--stdout`.

The terminal opens in reading mode, without a highlighted line or a permanent
status bar. Use the arrows or page keys to read. Press `j` or `k` to reveal
the first visible source line, then move by line. Press `Esc` to go back to
reading without losing your place.

### Terminal navigation

| Key                                  | Action                                              |
| ------------------------------------ | --------------------------------------------------- |
| `↑` / `↓`                            | Scroll one screen row, including within wrapped text |
| `Space` / `f` / `Ctrl-f` / `PageDown` | Page forward, keeping one row of context             |
| `b` / `Ctrl-b` / `PageUp`             | Page backward                                       |
| `d` / `Ctrl-d` · `u` / `Ctrl-u`        | Half page down / up                                 |
| `gg` / `Home` · `G` / `End`           | Jump to the top / bottom                            |
| `j` / `k`                            | Reveal the cursor, then move down / up a source line |
| `=`                                  | Briefly show file and source position               |

The browser retains its own line-based navigation. The pager keys and
on-demand cursor above describe the terminal.

### Terminal directory mode

| Key      | Action                 |
| -------- | ---------------------- |
| `Tab`    | Switch panes           |
| `Ctrl-h` | Focus sidebar          |
| `Ctrl-l` | Focus reader           |
| `\`      | Toggle sidebar         |
| `Enter`  | Open file from sidebar |
| `Esc`    | Back to reader pane    |

In the sidebar, use the arrows or `j` / `k` to choose a file and `Enter` to open it.
In the terminal, `Tab` or `Ctrl-h` brings back a hidden sidebar. A `›` next to
the directory name shows when the sidebar has keyboard focus.

### Yank (Copy)

In the terminal, press `V` directly to select the first visible line, or use
`/` to find a passage and `V` to start at the match. Extend with `j` / `k`
or the arrows. `y` copies the original Markdown, including formatting and
any blank lines between the endpoints, then hides the cursor. Drag with the
mouse and press `y` to copy just the selected rendered text instead.

| Key                  | Action                            |
| -------------------- | --------------------------------- |
| `yy`                 | Copy entire document to clipboard |
| `V`                  | Enter visual line mode            |
| `y` (in visual mode) | Copy selection to clipboard       |
| `Esc`                | Exit visual mode                  |

### Search

| Key   | Action                      |
| ----- | --------------------------- |
| `/`   | Start search                |
| `n`   | Next match                  |
| `N`   | Previous match              |
| `Esc` | Clear search / cancel input |

Search works in both the reader pane and the sidebar file list. Matches are highlighted inline with exact position awareness (accounts for markdown conceal).

### General

| Key            | Action |
| -------------- | ------ |
| `q` / `Ctrl-c` | Quit   |

## Features

- Selectable CommonMark, GFM and extended Markdown syntax
- Built on the `unified` / `remark` / `rehype` ecosystem — same parser the web uses
- Syntax highlighting for all bundled Shiki languages and aliases
- Theme support via shiki (auto-detects light/dark from system, 60+ explicit themes available)
- One binary for interactive reading, text pipelines, HTML export, HTTP serving and print preview
- Live reload with `--watch` in the terminal reader and served pages; the web mode preserves scroll and cursor across reloads
- Directory browsing with sidebar file tree
- Pager-style search (`/`, `n`/`N`) with inline match highlighting (works against the active pane in both modes)
- Vim-style navigation shared between the TUI and the web UI

### Markdown formats supported

The table describes the default extended dialect.

| Format                                             | TUI render                                     | Web render                                |
| -------------------------------------------------- | ---------------------------------------------- | ----------------------------------------- |
| CommonMark basics                                  | styled terminal text                           | HTML                                      |
| GFM (tables, task lists, strikethrough, autolinks) | terminal layout and task markers               | HTML                                      |
| Frontmatter (YAML / TOML)                          | hidden                                         | hidden                                    |
| GitHub-style alerts (`> [!NOTE]` etc)              | colored bar + icon + label                     | styled `<div class=markdown-alert>`       |
| Footnotes (`[^N]` + definitions)                   | `[N]` refs + numbered defs at bottom           | `<section>` with backrefs                 |
| Math (`$inline$` and `$$block$$`)                  | LaTeX source preserved                         | KaTeX rendered                            |
| Wiki links (`[[Page]]`, `[[Page\|Label]]`)         | link to `#/page/slug`                          | `<a class="internal new">`                |
| Definition lists (`term\n: def`)                   | indented stack                                 | `<dl><dt><dd>`                            |
| Container directives (`:::name`)                   | alert (if name matches) or labelled blockquote | hast tree via `remark-directive`          |
| Highlight (`==text==`)                             | yellow bold                                    | `<mark>`                                  |
| Subscript / superscript (`H~2~O`, `x^2^`)          | unicode `₂` `²`                                | `<sub>` / `<sup>`                         |
| Mermaid diagrams                                   | pre-rendered ASCII                             | client-side SVG (locally bundled, no CDN) |

## Options

```
    --dialect <name>  Markdown syntax: commonmark, gfm, extended (default)
-t, --theme <name>    Set syntax highlighting theme (default: auto, follows system light/dark)
-T, --list-themes     List available themes
-w, --watch           Live reload on file changes
-e, --exclude <dir>   Exclude directory from scan (repeatable)
    --no-mouse        Disable mouse input (TUI only)
    --no-mermaid      Disable mermaid diagram rendering
    --html            Write a standalone HTML document to stdout
    --stdout          Render once to stdout instead of opening the TUI
    --width <columns> Output width (stdout only; default: terminal columns or 80)
    --color <mode>    auto, always, never (stdout only; default: auto)
    --serve           Serve over HTTP instead of TUI
-p, --port <port>     Port for serve mode (default: 4280)
    --host <host>     Host for serve mode (default: localhost)
-o, --open            Open the served URL in the default browser
    --print           Open a paper-like web reading and print view
    --paper <size>    Paper size: a3, a4, a5, letter, legal, tabloid (default: a4)
    --contained-tables Keep web tables within the centered text column
-q, --quiet           Suppress startup banner and access log (serve mode)
    --debug           Enable debug logging
-v, --version         Show version
-h, --help            Show help
```

Run `mdv --help` for the same list grouped by section.

## Development

```bash
# Run with hot reload
bun dev

# Run directly
bun run src/index.ts <file.md>

# Run tests / lint
bun test
bun run lint

# Performance benches (TestRenderer-backed, no TTY needed)
bun run bench:scroll        # j-key scroll loop, prints per-frame stats
bun run bench:keys           # per-action timing for j/k, gg/G, search, etc.
bun run bench:reload         # construction, replacement and width-only reflow
bun run bench:gen-fixture    # regenerate src/__tests__/fixtures/big.md
```

Press `Ctrl-G` inside the running TUI to toggle a live fps overlay. Run with `--debug` to print a phase breakdown (shiki create / theme extract / mermaid prerender / markdown construct / etc.) on startup.

For a worked example of what changes when you edit a table, open the sidebar,
or move the cursor, see [How terminal rendering works](src/render/SPEC.md).

## Built With

- [OpenTUI](https://opentui.com) - Terminal UI framework
- [shiki](https://shiki.style) - Syntax highlighting
- [remark](https://remark.js.org/) - Markdown parsing and extensions
- [Bun](https://bun.sh) - JavaScript runtime

## License

MIT
