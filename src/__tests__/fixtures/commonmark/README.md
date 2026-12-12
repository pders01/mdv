# CommonMark examples

[CommonMark Spec 0.31.2](https://spec.commonmark.org/0.31.2/) by John MacFarlane,
licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
[0.31.2.json](https://spec.commonmark.org/0.31.2/spec.json) is the unmodified
official JSON corpus, not covered by mdv's source code license.

Run `bun run bench:commonmark` offline. When upgrading the spec, review changes
to the examples, attribution, SHA-256 in `scripts/lib/commonmark-bench.ts` and
the example count in the regression test together. Keep the upstream bytes intact.
