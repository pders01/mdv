import { describe, expect, it } from "bun:test";
import { mkdtemp, writeFile, chmod, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseCliArgs, buildHelp } from "../cli.js";
import { renderStdout, stdoutColorEnabled } from "../stdout.js";
import { terminalText } from "../render/ansi.js";
import { cellWidth } from "../util/width.js";
import { parseDocument } from "../markdown.js";

const entry = join(import.meta.dir, "../index.ts");
const fixture = join(import.meta.dir, "golden/inputs/18-wide-tables.md");
function args(...values: string[]) {
  return parseCliArgs(["bun", "mdv", ...values]);
}
async function cli(values: string[], input = "", env: Record<string, string> = {}) {
  const cleanEnv = { ...process.env };
  delete cleanEnv.NO_COLOR;
  delete cleanEnv.FORCE_COLOR;
  const child = Bun.spawn([process.execPath, entry, ...values], {
    stdin: new Blob([input]),
    stdout: "pipe",
    stderr: "pipe",
    env: { ...cleanEnv, MDV_APPEARANCE: "dark", ...env },
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { stdout, stderr, code };
}

describe("stdout CLI", () => {
  it("keeps the TUI default and parses explicit stdout controls", () => {
    expect(args("file.md").stdout).toBe(false);
    expect(args("--stdout", "-")).toMatchObject({
      stdout: true,
      filePath: "-",
      layout: "auto",
      width: null,
      color: "auto",
      serve: false,
    });
    expect(args("--stdout", "--width", "42", "--color", "always", "file.md")).toMatchObject({
      width: 42,
      color: "always",
    });
    expect(args("--stdout", "--layout", "terminal", "-").layout).toBe("terminal");
    expect(buildHelp()).toContain("--stdout");
    expect(buildHelp()).toContain("--layout <mode>");
    expect(buildHelp()).toContain("--color <mode>");
  });

  it("validates layouts, widths, colors, and incompatible modes", () => {
    expect(() => args("--stdout", "--layout", "unknown", "-")).toThrow("auto or terminal");
    for (const mode of [[], ["--html"], ["serve"], ["--print"]]) {
      expect(() => args(...mode, "--layout", "auto", "-")).toThrow("require --stdout");
    }
    for (const width of ["0", "-1", "1.2", "12px", "", "Infinity", "1e2", "9007199254740992"]) {
      expect(() => args("--stdout", `--width=${width}`, "-")).toThrow("positive integer");
    }
    expect(() => args("--stdout", "--color", "yes", "-")).toThrow("auto, always, or never");
    for (const values of [
      ["--watch"],
      ["--serve"],
      ["serve"],
      ["--print"],
      ["--open"],
      ["--port", "5000"],
    ]) {
      expect(() => args("--stdout", ...values, "-")).toThrow();
    }
    expect(() => args("--stdout", "one.md", "two.md")).toThrow("one file");
    expect(() => args("--width", "40", "file.md")).toThrow("require --stdout");
    expect(() => args("--color", "never", "file.md")).toThrow("require --stdout");
  });

  it("honors color modes, TTY detection, and environment overrides", () => {
    expect(stdoutColorEnabled("auto", true, {})).toBe(true);
    expect(stdoutColorEnabled("auto", false, {})).toBe(false);
    expect(stdoutColorEnabled("auto", true, { NO_COLOR: "1", FORCE_COLOR: "1" })).toBe(false);
    expect(stdoutColorEnabled("auto", false, { FORCE_COLOR: "1" })).toBe(true);
    expect(stdoutColorEnabled("auto", true, { FORCE_COLOR: "0" })).toBe(false);
    expect(stdoutColorEnabled("always", false, { NO_COLOR: "1" })).toBe(true);
    expect(stdoutColorEnabled("never", true, { FORCE_COLOR: "1" })).toBe(false);
  });

  it("renders stdin without ANSI or TUI lifecycle output when redirected", async () => {
    const result = await cli(
      ["--stdout", "-"],
      "# Hello **world**\n\nA [link](https://example.com).",
    );
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toContain("Hello world");
    expect(result.stdout).toContain("A link");
    expect(result.stdout).not.toContain("\x1b");
  });

  it("uses 80 columns when redirected and honors --width", async () => {
    const content = "a".repeat(90);
    const normal = await cli(["--stdout", "-"], content);
    expect(normal.stdout.split("\n")[0]).toHaveLength(80);
    const narrow = await cli(["--stdout", "--width", "30", "-"], content);
    expect(narrow.stdout).toBe(`${"a".repeat(30)}\n`.repeat(3));
  });

  it("preserves complete table rows when redirected, even with a narrow width", async () => {
    const original = await Bun.file(fixture).text();
    const result = await cli(["--stdout", "--width", "40", "--no-mermaid", fixture], "ignored");
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    const rows = (text: string) => text.split("\n").filter((line) => line.startsWith("|"));
    expect(rows(original).length).toBeGreaterThan(10);
    expect(rows(result.stdout)).toEqual(rows(original));
  });

  it("keeps a piped table parseable after frontmatter and strips terminal controls", async () => {
    const table = "| A | B |\n|:---|---:|\n| x\\|y | [界](https://example.org) **bold** |\n";
    const source = "---\ntitle: T\n---\n\n" + table.replace("界", "\x1b[31m界\x1b[0m");
    for (const width of ["4", "28", "120"]) {
      const result = await cli(["--stdout", "--width", width], source);
      expect(result.stdout).toBe(table);
      const first = parseDocument(result.stdout, "gfm").tree.children[0];
      expect(first?.type).toBe("table");
      if (first?.type === "table") {
        expect(first.align).toEqual(["left", "right"]);
        expect(first.children[1]?.children).toHaveLength(2);
      }
    }
  });

  it("fits piped terminal tables to the actual cell budget, even below 20 columns", async () => {
    const table = "| A | 水 |\n|:---|---:|\n| **x** | 👩‍💻é |\n";
    const flags = ["--stdout", "--layout", "terminal"];
    const narrow = await cli([...flags, "--width", "12", "-"], table);
    expect(narrow).toEqual({
      code: 0,
      stderr: "",
      stdout: "2 fields\n────────────\nA: x\n水: 👩‍💻é\n",
    });
    const wide = await cli([...flags, "--width", "80", "-"], table);
    expect(wide.stdout).toBe("| A  |    水 |\n|----|-------|\n| x  |   👩‍💻é |\n");

    const options = args(...flags);
    for (const width of [1, 2, 5, 10, 13, 14, 19, 20, 40, 80]) {
      const output = await renderStdout(table, options, width, false, true);
      for (const row of output.split("\n")) expect(cellWidth(row)).toBeLessThanOrEqual(width);
      expect(output.replaceAll("\n", "")).toContain(width === 1 ? "�é" : "👩‍💻é");
    }
  });

  it("wraps stacked values at words before hard-wrapping long tokens", async () => {
    const table = "| Task |\n| --- |\n| Check the wrapping in the notebook |\n";
    const result = await cli(["--stdout", "--layout", "terminal", "--width", "20", "-"], table);
    expect(result.stdout).toContain("Task: Check the\nwrapping in the\nnotebook\n");
  });

  it("emits only row-local SGR for colored terminal layout, not document controls", async () => {
    const table = "| Name | Details |\n| --- | --- |\n| **水** | abcdefghijklmnopqrstuvwxyz |\n";
    const source = "# Title\n\n" + table.replace("水", "\x1b[2J水\x1b]0;injected\x07");
    const result = await cli(
      ["--stdout", "--layout", "terminal", "--width", "20", "--color", "always", "-"],
      source,
      { NO_COLOR: "1" },
    );
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toEndWith("\n");
    const styling = new RegExp(`${String.fromCharCode(27)}\\[[\\d;]*m`, "g");
    const visible = result.stdout.replace(styling, "");
    expect(visible).toBe(
      "Title\n\n2 fields\n────────────────\nName: 水\nDetails:\nabcdefghijklmnopqrst\nuvwxyz\n",
    );
    for (const row of result.stdout.split("\n")) {
      if (row) expect(row).toEndWith("\x1b[0m");
      expect(cellWidth(row.replace(styling, ""))).toBeLessThanOrEqual(20);
    }

    // Neither explicit color nor an explicit auto layout should opt pipes into reflow.
    for (const layout of [[], ["--layout", "auto"]]) {
      const raw = await cli(
        ["--stdout", ...layout, "--width", "20", "--color", "always", "-"],
        table,
      );
      expect(terminalText(raw.stdout)).toBe(table);
    }
  });

  it("uses the chosen grammar and preserves nonvisual document information", async () => {
    const source =
      "7. Seven\n8. Eight\n\n![Map](map.png)\n\nFirst  \nSecond\n\n> [!NOTE]\n> example\n\n[[Page]]";
    const strict = await cli(["--stdout", "--dialect", "commonmark"], source);
    expect(strict.code).toBe(0);
    for (const text of ["7. Seven", "8. Eight", "Map", "First\nSecond", "[!NOTE]", "[[Page]]"]) {
      expect(strict.stdout).toContain(text);
    }
    const tasks = await cli(["--stdout", "--dialect", "gfm", "-"], "- [ ] same\n- [x] same");
    expect(tasks.stdout).toContain("[ ] same");
    expect(tasks.stdout).toContain("[x] same");
  });

  it("skips Shiki for plain output and automatically themed prose and tables", () => {
    // Use a fresh module cache: other tests deliberately initialize Shiki.
    const probe = `
      await import("./index.ts");
      if (require.resolve("shiki") in require.cache) throw new Error("Loaded Shiki");
    `;
    function render(color: string, input: string) {
      const flags = ["--stdout", "--layout", "terminal", "--color", color, "-"];
      const result = Bun.spawnSync([process.execPath, "-e", probe, "--", "mdv", ...flags], {
        cwd: join(import.meta.dir, ".."),
        stdin: Buffer.from(input),
      });
      expect(result.stderr.toString()).toBe("");
      expect(result.exitCode).toBe(0);
      return result.stdout.toString();
    }
    expect(render("never", "```ts\nconst x = 1;\n```")).toBe(" const x = 1;\n");
    const styled = render("always", "# Title\n\n`inline`\n\n| A |\n|---|\n| 水 |");
    expect(styled).toContain("\x1b[0;1;4mTitle");
    expect(styled).toContain("\x1b[0;38;5;6minline");
    expect(terminalText(styled)).toContain("水");
  });

  it("keeps automatic syntax colors on block math and nested unlabelled code", async () => {
    const flags = ["--stdout", "--layout", "terminal", "--color", "always", "-"];
    for (const source of ["$$\nx + y\n$$", "> ```\n> text\n> ```"]) {
      const dark = await cli(flags, source, { MDV_APPEARANCE: "dark" });
      const light = await cli(flags, source, { MDV_APPEARANCE: "light" });
      expect(dark.stdout).toContain("48;2;");
      expect(light.stdout).toContain("48;2;");
      expect(dark.stdout).not.toBe(light.stdout);
      expect(terminalText(dark.stdout)).toBe(terminalText(light.stdout));
    }
  });

  it("validates explicit themes even for uncolored output", async () => {
    const plain = ["--stdout", "--color", "never", "--theme"];
    for (const name of ["github-light", "none"]) {
      expect(await cli([...plain, name, "-"], "Hello")).toEqual({
        code: 0,
        stdout: "Hello\n",
        stderr: "",
      });
    }
    const invalid = await cli([...plain, "not-a-real-theme", "-"], "Hello");
    expect(invalid.code).toBe(1);
    expect(invalid.stdout).toBe("");
    expect(invalid.stderr).toContain("not-a-real-theme");
  });

  it("marks deletions across nested styles before wrapping plain text", async () => {
    const source = "~~not **safe**~~ and <del>old</del>\n\n- ~~remove~~";
    const options = args("--stdout");
    const plain = await renderStdout(source, options, 80, false);
    expect(plain).toBe("~~not safe~~ and ~~old~~\n\n• ~~remove~~\n");
    expect(await renderStdout("~~old~~", options, 5, false)).toBe("~~old\n~~\n");
    const ansi = await renderStdout(source, options, 80, true);
    expect(ansi).toContain("\x1b[0;1;9;38;5;8msafe");
    expect(terminalText(ansi)).toBe("not safe and old\n\n• remove\n");
  });

  it("uses native prose, indexed accents and reader gaps regardless of Shiki theme", async () => {
    const source = "# Title\n\nBody [link](url) and `code`\n\n## Next\n\n> quote";
    const render = (theme: string) =>
      renderStdout(source, args("--stdout", "--theme", theme), 80, true);
    const output = await render("github-light");
    expect(output).toBe(await render("dracula"));
    expect(output).not.toContain("38;2;");
    expect(output).toContain("\x1b[0;1;4mTitle");
    expect(output).toContain("\x1b[0;4;38;5;4mlink");
    expect(output).toContain("\x1b[0;38;5;6mcode");
    expect(terminalText(output)).toBe("Title\n\nBody link (url) and code\n\n\nNext\n\n  │ quote\n");
  });

  it("caps default terminal prose but respects explicit widths and wide pipes", async () => {
    const source = "x".repeat(100);
    const options = args("--stdout");
    expect(await renderStdout(source, options, 120, false)).toBe(
      source.slice(0, 84) + "\n" + source.slice(84) + "\n",
    );
    for (const pipe of [false, true]) {
      const explicit = args("--stdout", "--width", "120");
      expect(await renderStdout(source, explicit, 120, false, pipe)).toBe(source + "\n");
    }
    const table = "| A |\n|---|\n| B |";
    const input = "intro\n\n" + table + "\n\nend\n";
    expect(await renderStdout(input, options, 80, false, true)).toBe(input);
  });

  it("corrects automatic code contrast without changing named GitHub themes", async () => {
    const code = "```ts\n// comment\n```";
    for (const [scheme, rgb] of [["dark", "155;168;181"], ["light", "89;101;115"]] as const) {
      const auto = await cli(["--stdout", "--color", "always"], code, { MDV_APPEARANCE: scheme });
      expect(auto.stdout).toContain("38;2;" + rgb);
      const named = args("--stdout", "--theme", "github-" + scheme);
      expect(await renderStdout(code, named, 80, true)).toContain("38;2;106;115;125");
    }
  });

  it("preserves themes and syntax colors without terminal cursor sequences", async () => {
    const content = "# Heading\n\n```ts\nconst x = 42;\n```";
    const dark = await cli(
      ["--stdout", "--color", "always", "--theme", "github-dark", "-"],
      content,
    );
    const light = await cli(
      ["--stdout", "--color", "always", "--theme", "github-light", "-"],
      content,
    );
    expect(dark.code).toBe(0);
    expect(light.code).toBe(0);
    expect(dark.stdout).toContain("38;2;");
    expect(dark.stdout).toContain("48;2;");
    expect(dark.stdout).not.toBe(light.stdout);
    expect(terminalText(dark.stdout)).toBe(terminalText(light.stdout));
    const styling = new RegExp(`${String.fromCharCode(27)}\\[[\\d;]*m`, "g");
    expect(dark.stdout.replace(styling, "")).not.toContain("\x1b");
    const never = await cli(["--stdout", "--color", "never", "-"], content, { FORCE_COLOR: "1" });
    expect(never.stdout).not.toContain("\x1b");
    // Colored code backgrounds pad the row; plain pipes trim trailing spaces.
    expect(never.stdout).toBe(terminalText(dark.stdout).replace(/ +$/gm, ""));
    const forced = await cli(["--stdout", "-"], content, { FORCE_COLOR: "1" });
    expect(forced.stdout).toContain("\x1b[");
    const disabled = await cli(["--stdout", "-"], content, { NO_COLOR: "1" });
    expect(disabled.stdout).not.toContain("\x1b");
  });

  it("preserves styled graphemes and long code indentation through the CLI", async () => {
    for (const color of ["never", "always"]) {
      const emoji = await cli(
        ["--stdout", "--width", "2", "--color", color, "-"],
        "❤**️**x\n\n👩‍**💻**",
      );
      expect(emoji.code).toBe(0);
      expect(emoji.stderr).toBe("");
      expect(terminalText(emoji.stdout)).toBe("❤️\nx\n\n👩‍💻\n");
      const code = await cli(
        ["--stdout", "--width", "10", "--color", color, "-"],
        "```text\n     abcdefghijklmnop\n```",
      );
      expect(code.code).toBe(0);
      expect(terminalText(code.stdout).split("\n")[0]!.trimEnd()).toBe("      abc");
    }
  });

  it("handles empty input without emitting anything", async () => {
    for (const content of ["", " \n\n"])
      expect(await cli(["--stdout", "-"], content)).toEqual({ code: 0, stdout: "", stderr: "" });
  });

  it("reports errors only on stderr", async () => {
    for (const values of [
      ["--stdout", "--dialect", "guess"],
      ["--stdout", import.meta.dir],
      ["--stdout", "/nonexistent/mdv/file.md"],
      ["--stdout", "--width", "0", "-"],
      ["--stdout", "--layout", "unknown", "-"],
      ["--stdout", "--theme", "not-a-real-theme", "-"],
    ]) {
      const result = await cli(values, "text");
      expect(result.code).toBe(1);
      expect(result.stdout).toBe("");
      expect(result.stderr).toStartWith("mdv: ");
    }
  });

  it("reuses Mermaid ASCII rendering and honors --no-mermaid", async () => {
    const dir = await mkdtemp(join(tmpdir(), "mdv-stdout-"));
    try {
      const bin = join(dir, "mermaid-ascii");
      await writeFile(bin, "#!/bin/sh\ncat >/dev/null\nprintf 'ASCII diagram\\n'\n");
      await chmod(bin, 0o755);
      const env = { MDV_MERMAID_BIN: bin, MDV_MERMAID_CACHE: join(dir, "cache") };
      const content = "```mermaid\ngraph TD\nA --> B\n```";
      const rendered = await cli(["--stdout", "-"], content, env);
      expect(rendered.stdout).toContain("ASCII diagram");
      expect(rendered.stdout).not.toContain("graph TD");
      const disabled = await cli(["--stdout", "--no-mermaid", "-"], content, env);
      expect(disabled.stdout).toContain("graph TD");
      expect(disabled.stdout).not.toContain("ASCII diagram");
      const strict = await cli(["--stdout", "--dialect", "commonmark"], content, env);
      expect(strict.stdout).toContain("graph TD");
      expect(strict.stdout).not.toContain("ASCII diagram");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
