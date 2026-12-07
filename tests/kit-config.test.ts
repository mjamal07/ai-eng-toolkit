import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const fromRoot = (path: string) =>
  fileURLToPath(new URL(`../${path}`, import.meta.url));

interface HookEntry {
  command: string;
  failClosed?: boolean;
}

const hooksConfig = JSON.parse(
  readFileSync(fromRoot(".cursor/hooks.json"), "utf8"),
) as { hooks: Record<string, HookEntry[]> };

describe(".cursor/hooks.json", () => {
  it("blocks every shell command when block-dangerous breaks (fail-closed)", () => {
    const entries = hooksConfig.hooks.beforeShellExecution ?? [];
    expect(entries).toHaveLength(1);
    expect(entries[0]?.command).toContain("block-dangerous.mjs");
    expect(entries[0]?.failClosed).toBe(true);
  });

  it("blocks every MCP tool call when confirm-writes breaks (fail-closed)", () => {
    const entries = hooksConfig.hooks.beforeMCPExecution ?? [];
    expect(entries).toHaveLength(1);
    expect(entries[0]?.command).toContain("confirm-writes.mjs");
    expect(entries[0]?.failClosed).toBe(true);
  });

  it("leaves the format and stop hooks fail-open, so they never block the agent", () => {
    for (const event of ["afterFileEdit", "stop"]) {
      for (const entry of hooksConfig.hooks[event] ?? []) {
        expect(entry.failClosed, event).toBeUndefined();
      }
    }
  });

  it("points every hook at a script that exists", () => {
    for (const entries of Object.values(hooksConfig.hooks)) {
      for (const { command } of entries) {
        const script = command.replace(/^node /, "");
        expect(existsSync(fromRoot(script)), command).toBe(true);
      }
    }
  });
});

describe("code-review checklist", () => {
  const checklist = readFileSync(
    fromRoot(".agents/skills/code-review/references/checklist.md"),
    "utf8",
  );

  it("flags any change to .cursor/ or ALLOW_WRITES as high severity", () => {
    expect(checklist).toContain(
      "Flag any change to .cursor/ (hooks, mcp.json, rules) or to ALLOW_WRITES as high severity: these change what the AI may do.",
    );
  });

  it("keeps that item as a checklist bullet in the Safety section", () => {
    const safety = checklist.split(/^## /m).find((s) => s.startsWith("Safety"));
    expect(safety).toMatch(/^- Flag any change to \.cursor\//m);
  });
});
