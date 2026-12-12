import { describe, expect, it } from "bun:test";
import { parseCliArgs } from "../cli.js";
import { resolveInput } from "../source.js";

const args = (...flags: string[]) => parseCliArgs(["bun", "mdv", ...flags]);

describe("input selection", () => {
  it("uses redirected stdin consistently, including empty input", async () => {
    for (const flags of [[], ["--stdout"], ["serve"], ["--print"]]) {
      for (const operand of [[], ["-"]]) {
        const input = await resolveInput(args(...flags, ...operand), {
          isTTY: false,
          read: async () => "",
        });
        expect(input).toEqual({ kind: "stdin", content: "" });
      }
    }
  });

  it("prioritizes explicit paths, rejects ambiguous invocations and never watches a pipe", async () => {
    const pipe = {
      isTTY: false,
      read: async (): Promise<string> => {
        throw new Error("unexpected read");
      },
    };
    expect((await resolveInput(args(import.meta.path), pipe)).kind).toBe("file");
    expect((await resolveInput(args(import.meta.dir), pipe)).kind).toBe("directory");
    await expect(resolveInput(args("--watch"), pipe)).rejects.toThrow("--watch");
    await expect(resolveInput(args("-"), { isTTY: true, read: async () => "ok" })).resolves.toEqual(
      { kind: "stdin", content: "ok" },
    );
    await expect(resolveInput(args(), { ...pipe, isTTY: true })).rejects.toThrow("--help");
    expect(() => args("serve", "one", "two")).toThrow("one file");
    expect(() => args("--print", "--port", "42oops")).toThrow("--port");
  });
});
