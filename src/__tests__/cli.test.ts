/**
 * CLI module tests
 */

import { describe, test, expect } from "bun:test";
import { buildHelp, parseCliArgs } from "../cli.js";

describe("parseCliArgs", () => {
  const parse = (...args: string[]) => parseCliArgs(["bun", "mdv", ...args]);

  test("the option terminator protects literal filenames and directory names", () => {
    expect(parse("--", "serve")).toMatchObject({ filePath: "serve", serve: false });
    expect(parse("--stdout", "--", "serve")).toMatchObject({ filePath: "serve", serve: false });
    expect(parse("--html", "--", "--print")).toMatchObject({ filePath: "--print", print: false });
    expect(parse("--watch", "serve", "--", "serve")).toMatchObject({
      filePath: "serve",
      serve: true,
    });
  });

  test("--start-file selects a path only in the terminal directory reader", () => {
    expect(parse("--watch", "--start-file", "docs/guide.md", "--", "serve")).toMatchObject({
      startFile: "docs/guide.md",
      filePath: "serve",
      watch: true,
    });
    for (const args of [[], ["-"], ["serve", "."], ["--stdout", "."], ["--html", "."]]) {
      expect(() => parse("--start-file", "a.md", ...args)).toThrow("--start-file");
    }
  });

  test("only explicit browser options require a browser view", () => {
    for (const flags of [
      ["--open"],
      ["-p", "4280"],
      ["--host=localhost"],
      ["-q"],
      ["--contained-tables"],
    ]) {
      for (const mode of [[], ["--stdout"], ["--html"]]) {
        expect(() => parse(...mode, ...flags, "doc.md")).toThrow("requires serve");
      }
      for (const mode of ["serve", "--serve", "--print"]) {
        expect(parse(mode, ...flags, "doc.md").serve).toBe(true);
      }
    }
    expect(() => parse("serve", "--paper", "letter", "doc.md")).toThrow("--paper requires --print");
  });

  test("help distinguishes text-only flags, default address and print preview", () => {
    const help = buildHelp();
    expect(help).toContain("--stdout only");
    expect(help).toContain("localhost");
    expect(help).toContain("4280");
    expect(help).toContain("implies --serve --open");
    expect(help.split("\n").filter((line) => line.length > 80)).toEqual([]);
  });

  test("parses file path", () => {
    const args = parseCliArgs(["node", "mdv", "README.md"]);
    expect(args.filePath).toBe("README.md");
    expect(args.showHelp).toBe(false);
    expect(args.listThemes).toBe(false);
  });

  test("parses theme option short form", () => {
    const args = parseCliArgs(["node", "mdv", "-t", "nord", "file.md"]);
    expect(args.theme).toBe("nord");
    expect(args.filePath).toBe("file.md");
  });

  test("parses theme option long form", () => {
    const args = parseCliArgs(["node", "mdv", "--theme", "dracula", "file.md"]);
    expect(args.theme).toBe("dracula");
  });

  test("uses default theme when not specified", () => {
    const args = parseCliArgs(["node", "mdv", "file.md"]);
    expect(args.theme).toBe("auto");
  });

  test("parses help flag short form", () => {
    const args = parseCliArgs(["node", "mdv", "-h"]);
    expect(args.showHelp).toBe(true);
  });

  test("parses help flag long form", () => {
    const args = parseCliArgs(["node", "mdv", "--help"]);
    expect(args.showHelp).toBe(true);
  });

  test("parses list-themes flag", () => {
    const args = parseCliArgs(["node", "mdv", "--list-themes"]);
    expect(args.listThemes).toBe(true);
  });

  test("returns null filePath when no file provided", () => {
    const args = parseCliArgs(["node", "mdv"]);
    expect(args.filePath).toBeNull();
  });

  test("handles multiple options together", () => {
    const args = parseCliArgs(["node", "mdv", "-t", "monokai", "test.md"]);
    expect(args.theme).toBe("monokai");
    expect(args.filePath).toBe("test.md");
    expect(args.showHelp).toBe(false);
    expect(args.listThemes).toBe(false);
  });

  test("parses list-themes short form", () => {
    const args = parseCliArgs(["node", "mdv", "-T"]);
    expect(args.listThemes).toBe(true);
  });

  test("parses debug flag", () => {
    const args = parseCliArgs(["node", "mdv", "--debug", "file.md"]);
    expect(args.debug).toBe(true);
    expect(args.filePath).toBe("file.md");
  });

  test("defaults debug to false", () => {
    const args = parseCliArgs(["node", "mdv", "file.md"]);
    expect(args.debug).toBe(false);
  });

  test("parses no-mouse flag", () => {
    const args = parseCliArgs(["node", "mdv", "--no-mouse", "file.md"]);
    expect(args.noMouse).toBe(true);
    expect(args.filePath).toBe("file.md");
  });

  test("defaults noMouse to false", () => {
    const args = parseCliArgs(["node", "mdv", "file.md"]);
    expect(args.noMouse).toBe(false);
  });

  test("parses watch flag short form", () => {
    const args = parseCliArgs(["node", "mdv", "-w", "file.md"]);
    expect(args.watch).toBe(true);
    expect(args.filePath).toBe("file.md");
  });

  test("parses watch flag long form", () => {
    const args = parseCliArgs(["node", "mdv", "--watch", "file.md"]);
    expect(args.watch).toBe(true);
  });

  test("defaults watch to false", () => {
    const args = parseCliArgs(["node", "mdv", "file.md"]);
    expect(args.watch).toBe(false);
  });

  test("print view implies serve mode and opening the browser", () => {
    const args = parseCliArgs(["node", "mdv", "--print", "file.md"]);
    expect(args.filePath).toBe("file.md");
    expect(args.print).toBe(true);
    expect(args.paper).toBe("a4");
    expect(args.serve).toBe(true);
    expect(args.open).toBe(true);
  });

  test("parses print paper size", () => {
    const args = parseCliArgs(["node", "mdv", "--print", "--paper", "letter", "file.md"]);
    expect(args.paper).toBe("letter");
  });

  test("defaults print view and contained tables to false", () => {
    const args = parseCliArgs(["node", "mdv", "file.md"]);
    expect(args.print).toBe(false);
    expect(args.paper).toBe("a4");
    expect(args.containedTables).toBe(false);
  });

  test("parses contained-tables option", () => {
    const args = parseCliArgs(["node", "mdv", "serve", "docs", "--contained-tables"]);
    expect(args.containedTables).toBe(true);
  });

  test("parses version flag short form", () => {
    const args = parseCliArgs(["node", "mdv", "-v"]);
    expect(args.showVersion).toBe(true);
  });

  test("parses version flag long form", () => {
    const args = parseCliArgs(["node", "mdv", "--version"]);
    expect(args.showVersion).toBe(true);
  });

  test("defaults showVersion to false", () => {
    const args = parseCliArgs(["node", "mdv", "file.md"]);
    expect(args.showVersion).toBe(false);
  });
});
