# GitHub Flavored Markdown examples

[GitHub Flavored Markdown Spec, version 0.29-gfm](https://github.github.com/gfm/)
(2019-04-06), GitHub, based on the CommonMark Spec by John MacFarlane.
The examples and their JSON adaptation are licensed under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), not mdv's code license.

This is the published spec, **not** the test file from a cmark-gfm release.
The two differ even when the version and date agree. For example, the published
page includes protocol autolinks and single-tilde strikethrough. The JSON
pairs all 677 numbered Markdown and HTML examples, decodes presentation
markup (including spaces and tabs), and adds section names and HTML source
line numbers. Link to examples with e.g. <https://github.github.com/gfm/#example-633>.

To reproduce from this directory (only for updates, never during tests):

```sh
curl -fsSL https://github.github.com/gfm/ | python3 extract.py > candidate.json
cmp 0.29-gfm.json candidate.json
```

Review both the source checksum in `extract.py` and the JSON checksum in
`scripts/lib/spec-bench.ts` before updating. The benchmark runs the same
GFM grammar for **every** example. It reconciles void tag serialization,
task-list classes and checkbox attribute syntax, and the reader's table
wrappers and labels. It does not remove links or normalize away comments.
`bun run bench:gfm --verbose` exits nonzero for any difference.
Use `--section '(extension)'` to select the five GFM extension sections.
