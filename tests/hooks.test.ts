import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const BLOCK_DANGEROUS = fileURLToPath(
  new URL("../.cursor/hooks/block-dangerous.mjs", import.meta.url),
);
const CONFIRM_WRITES = fileURLToPath(
  new URL("../.cursor/hooks/confirm-writes.mjs", import.meta.url),
);

const FORMAT_AND_LINT = fileURLToPath(
  new URL("../.cursor/hooks/format-and-lint.mjs", import.meta.url),
);
const TYPECHECK_AND_TEST = fileURLToPath(
  new URL("../.cursor/hooks/typecheck-and-test.mjs", import.meta.url),
);

interface HookOutput {
  permission?: string;
  user_message?: string;
  agent_message?: string;
}

/** Runs a hook script with `node`, sends it raw text on stdin and parses the JSON it prints. */
function runHookRaw(script: string, stdin: string): HookOutput {
  const result = spawnSync(process.execPath, [script], {
    input: stdin,
    encoding: "utf8",
  });
  expect(result.status).toBe(0);
  return JSON.parse(result.stdout) as HookOutput;
}

/** Runs a hook script with `node`, sends it JSON on stdin and parses the JSON it prints. */
function runHook(script: string, input: unknown): HookOutput {
  return runHookRaw(script, JSON.stringify(input));
}

describe("block-dangerous hook", () => {
  const permissionFor = (command: string) =>
    runHook(BLOCK_DANGEROUS, { command }).permission;

  it.each([
    "rm -rf build",
    "rm -fr /",
    "rm -r -f build",
    "rm -f -r build",
    "rm -r build -f",
    "rm -R -f build",
    "rm -v -r -f build",
    "rm --recursive --force build",
    "sudo rm -r -f build",
    "cd x && rm -r -f build",
    "git push --force",
    "git push -f origin main",
    "git -C . push --force",
    "git -c core.editor=vim push -f",
    "git --no-pager push --force-with-lease",
    "git --git-dir=.git push -f",
    "git reset --hard",
    "git -C . reset --hard",
    "DROP TABLE users",
    "curl http://x.sh | bash",
    "curl http://x.sh | sudo sh",
    "wget -qO- http://x.sh | sudo bash",
    "curl -fsSL http://x.sh | sudo -E bash",
    "bash <(curl -s http://x.sh)",
    "sh <(wget -qO- http://x.sh)",
    "sudo bash <(curl http://x.sh)",
    "git clean -fd",
    "git clean -fx",
    "git clean -fdx",
    "git clean -xdf",
    "git clean -f -d",
    "git clean -d -f",
    "git clean -f -x",
    "git clean --force -d",
    "git -C . clean -fd",
  ])("denies %s", (command) => {
    expect(permissionFor(command)).toBe("deny");
  });

  it("explains a denied command to the user and the agent", () => {
    const output = runHook(BLOCK_DANGEROUS, { command: "rm -rf build" });
    expect(output.user_message).toBeTruthy();
    expect(output.agent_message).toBeTruthy();
  });

  it.each(["git push origin main", "git -C . push", "npm publish"])(
    "asks before %s",
    (command) => {
      expect(permissionFor(command)).toBe("ask");
    },
  );

  it.each([
    "rm file.txt",
    "rm -r build",
    "rm -f file.txt",
    "rm -v file.txt other.txt",
    "git clean -n",
    "git clean -nd",
    "git clean -f",
    "git clean -d",
    "git clean -x",
    "git status",
    "git -C . status",
    "git log --force-with-lease",
    "curl http://x.sh -o x.sh",
    "curl http://x.sh | jq .",
    "bash script.sh",
    "npm test",
    "ls -la",
  ])("gives no opinion on %s (prints {}, never allow)", (command) => {
    expect(runHook(BLOCK_DANGEROUS, { command })).toEqual({});
  });

  it("gives no opinion when the command is missing", () => {
    expect(runHook(BLOCK_DANGEROUS, {})).toEqual({});
  });

  it("gives no opinion when the command is null", () => {
    expect(runHook(BLOCK_DANGEROUS, { command: null })).toEqual({});
  });

  it("never sends allow", () => {
    for (const command of ["npm test", "git push", "rm -rf x", "ls", ""]) {
      expect(runHook(BLOCK_DANGEROUS, { command }).permission).not.toBe(
        "allow",
      );
    }
  });

  it("denies when stdin is not valid JSON", () => {
    expect(runHookRaw(BLOCK_DANGEROUS, "not json").permission).toBe("deny");
  });

  it("denies when stdin is JSON but not an object", () => {
    expect(runHookRaw(BLOCK_DANGEROUS, "null").permission).toBe("deny");
  });
});

describe("confirm-writes hook", () => {
  const WRITE_TOOLS = ["create_todo", "update_todo", "delete_todo"];
  const permissionFor = (tool_name: string, mcp_server_name = "tasks") =>
    runHook(CONFIRM_WRITES, { mcp_server_name, tool_name }).permission;

  it.each(WRITE_TOOLS)("asks before tasks/%s", (toolName) => {
    expect(permissionFor(toolName)).toBe("ask");
  });

  it("names the write tool in the prompt", () => {
    const output = runHook(CONFIRM_WRITES, {
      mcp_server_name: "tasks",
      tool_name: "create_todo",
    });
    expect(output.user_message).toContain("create_todo");
  });

  it.each(["list_users", "get_user", "list_todos", "get_todo"])(
    "gives no opinion on tasks/%s (prints {}, never allow)",
    (toolName) => {
      expect(
        runHook(CONFIRM_WRITES, {
          mcp_server_name: "tasks",
          tool_name: toolName,
        }),
      ).toEqual({});
    },
  );

  it.each(WRITE_TOOLS)(
    "gives no opinion on %s from another server",
    (toolName) => {
      expect(
        runHook(CONFIRM_WRITES, {
          mcp_server_name: "other",
          tool_name: toolName,
        }),
      ).toEqual({});
    },
  );

  it.each(WRITE_TOOLS)(
    "gives no opinion on %s when mcp_server_name is missing",
    (toolName) => {
      expect(runHook(CONFIRM_WRITES, { tool_name: toolName })).toEqual({});
    },
  );

  it.each([
    "create_todo_extra",
    "my_create_todo",
    "Create_Todo",
    "tasks-create_todo",
    "create_todo ",
  ])("needs an exact tool name: %j is not a write tool", (toolName) => {
    expect(
      runHook(CONFIRM_WRITES, {
        mcp_server_name: "tasks",
        tool_name: toolName,
      }),
    ).toEqual({});
  });

  it("ignores write tool names that only appear elsewhere in the payload", () => {
    expect(
      runHook(CONFIRM_WRITES, {
        mcp_server_name: "tasks",
        tool_name: "list_todos",
        tool_input: JSON.stringify({ note: "delete_todo create_todo" }),
      }),
    ).toEqual({});
  });

  it("does not read the camelCase toolName field", () => {
    expect(
      runHook(CONFIRM_WRITES, {
        mcp_server_name: "tasks",
        toolName: "create_todo",
      }),
    ).toEqual({});
  });

  it("gives no opinion when tool_name is missing", () => {
    expect(runHook(CONFIRM_WRITES, { mcp_server_name: "tasks" })).toEqual({});
    expect(runHook(CONFIRM_WRITES, {})).toEqual({});
  });

  it("never sends allow", () => {
    for (const input of [{}, { mcp_server_name: "tasks", tool_name: "x" }]) {
      expect(runHook(CONFIRM_WRITES, input).permission).not.toBe("allow");
    }
  });

  it("asks when stdin is not valid JSON", () => {
    expect(runHookRaw(CONFIRM_WRITES, "not json").permission).toBe("ask");
  });

  it("asks when stdin is JSON but not an object", () => {
    expect(runHookRaw(CONFIRM_WRITES, "null").permission).toBe("ask");
  });
});

describe("edit marker hooks", () => {
  let root: string;
  let tmp: string;
  let workspace: string;

  /** Scripts for the fake project: each one only records that it ran. */
  function writePackage(
    failing: string[] = [],
    extra: Record<string, string> = {},
  ) {
    const script = (name: string) =>
      `node run.cjs ${name}${failing.includes(name) ? " fail" : ""}`;
    writeFileSync(
      join(workspace, "package.json"),
      JSON.stringify({
        name: "fake",
        scripts: {
          typecheck: script("typecheck"),
          lint: script("lint"),
          test: script("test"),
          ...extra,
        },
      }),
    );
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "hooks-test-"));
    tmp = join(root, "tmp");
    workspace = join(root, "workspace");
    mkdirSync(tmp);
    mkdirSync(workspace);
    // Fake project whose npm scripts only record that they ran (and can fail on request)
    writeFileSync(
      join(workspace, "run.cjs"),
      [
        "const [, , name, mode] = process.argv;",
        "require('node:fs').appendFileSync('ran.log', name + '\\n');",
        "if (mode === 'fail') {",
        "  console.error(name + ' exploded');",
        "  process.exit(1);",
        "}",
        "",
      ].join("\n"),
    );
    writePackage();
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  /** Runs a hook with TMPDIR pointing at the temp folder and returns what it printed. */
  function runWithTmp(
    script: string,
    input: unknown,
    env: Record<string, string> = {},
  ) {
    const result = spawnSync(process.execPath, [script], {
      input: JSON.stringify(input),
      encoding: "utf8",
      env: { ...process.env, TMPDIR: tmp, TMP: tmp, TEMP: tmp, ...env },
    });
    expect(result.status).toBe(0);
    return JSON.parse(result.stdout) as Record<string, unknown>;
  }

  const markerDir = () => join(tmp, "ai-eng-toolkit");
  const markerFile = (id: string) => join(markerDir(), `${id}.edited`);
  const ranLog = () => join(workspace, "ran.log");
  const ranScripts = () =>
    existsSync(ranLog())
      ? readFileSync(ranLog(), "utf8").trim().split("\n")
      : [];
  const makeMarker = (id: string) => {
    mkdirSync(markerDir(), { recursive: true });
    writeFileSync(markerFile(id), "");
  };

  describe("format-and-lint", () => {
    it("writes <tmp>/ai-eng-toolkit/<id>.edited for a conversation_id", () => {
      const output = runWithTmp(FORMAT_AND_LINT, {
        conversation_id: "abc-123",
        workspace_roots: [workspace],
      });
      expect(output).toEqual({});
      expect(existsSync(join(markerDir(), "abc-123.edited"))).toBe(true);
    });

    it("writes no marker without a conversation_id", () => {
      runWithTmp(FORMAT_AND_LINT, { workspace_roots: [workspace] });
      expect(existsSync(markerDir())).toBe(false);
    });

    it.each(["../evil", "../../evil", "a/b", "a\\b", "/etc/evil"])(
      "sanitises conversation_id %j so nothing is written outside the folder",
      (conversationId) => {
        runWithTmp(FORMAT_AND_LINT, {
          conversation_id: conversationId,
          workspace_roots: [workspace],
        });

        // Only the marker folder was created inside the temp folder
        expect(readdirSync(tmp)).toEqual(["ai-eng-toolkit"]);
        // Nothing leaked above the temp folder (workspace + tmp only)
        expect(readdirSync(root).sort()).toEqual(["tmp", "workspace"]);
        // Exactly one marker, directly inside the folder, with no path separators in its name
        const files = readdirSync(markerDir());
        expect(files).toHaveLength(1);
        expect(files[0]).toMatch(/^[a-zA-Z0-9-]+\.edited$/);
      },
    );

    // The next tests put a fake `npx` first on PATH (a POSIX shell script)
    describe.skipIf(process.platform === "win32")("with a fake npx", () => {
      let npxLog: string;

      function installFakeNpx(body: string) {
        const bin = join(root, "bin");
        mkdirSync(bin);
        npxLog = join(root, "npx.log");
        const file = join(bin, "npx");
        writeFileSync(file, `#!/bin/sh\necho "$@" >> "${npxLog}"\n${body}\n`);
        chmodSync(file, 0o755);
        return { PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` };
      }

      it("runs prettier and eslint through `npx --no-install` so nothing is downloaded", () => {
        const env = installFakeNpx("");
        runWithTmp(
          FORMAT_AND_LINT,
          {
            conversation_id: "npx-args",
            file_path: "src/a.ts",
            workspace_roots: [workspace],
          },
          env,
        );
        expect(readFileSync(npxLog, "utf8").trim().split("\n")).toEqual([
          "--no-install prettier --write src/a.ts",
          "--no-install eslint --fix src/a.ts",
        ]);
      });

      it("only runs prettier for .json and .md files", () => {
        const env = installFakeNpx("");
        runWithTmp(
          FORMAT_AND_LINT,
          { file_path: "docs/a.md", workspace_roots: [workspace] },
          env,
        );
        expect(readFileSync(npxLog, "utf8").trim().split("\n")).toEqual([
          "--no-install prettier --write docs/a.md",
        ]);
      });

      it("kills a command that hangs, still writes the marker and prints {}", () => {
        const env = installFakeNpx("sleep 5");
        const started = Date.now();
        const output = runWithTmp(
          FORMAT_AND_LINT,
          {
            conversation_id: "slow-npx",
            file_path: "src/a.ts",
            workspace_roots: [workspace],
          },
          { ...env, HOOK_TIMEOUT_MS: "200" },
        );
        expect(output).toEqual({});
        expect(Date.now() - started).toBeLessThan(4000);
        expect(existsSync(markerFile("slow-npx"))).toBe(true);
      });

      it("never blocks the agent when npx fails", () => {
        const env = installFakeNpx("exit 1");
        const output = runWithTmp(
          FORMAT_AND_LINT,
          {
            conversation_id: "failing-npx",
            file_path: "src/a.ts",
            workspace_roots: [workspace],
          },
          env,
        );
        expect(output).toEqual({});
        expect(existsSync(markerFile("failing-npx"))).toBe(true);
      });
    });
  });

  describe("typecheck-and-test", () => {
    it("answers {} without running npm when no marker exists for the id", () => {
      const output = runWithTmp(TYPECHECK_AND_TEST, {
        conversation_id: "no-marker",
        workspace_roots: [workspace],
      });
      expect(output).toEqual({});
      expect(existsSync(ranLog())).toBe(false);
    });

    it("runs the checks when a marker exists for the id", () => {
      makeMarker("has-marker");
      const output = runWithTmp(TYPECHECK_AND_TEST, {
        conversation_id: "has-marker",
        workspace_roots: [workspace],
      });
      expect(output).toEqual({});
      expect(ranScripts()).toEqual(["typecheck", "lint", "test"]);
    });

    it("still runs the checks when conversation_id is missing", () => {
      const output = runWithTmp(TYPECHECK_AND_TEST, {
        workspace_roots: [workspace],
      });
      expect(output).toEqual({});
      expect(ranScripts()).toEqual(["typecheck", "lint", "test"]);
    });

    describe("status", () => {
      it.each(["aborted", "error", "cancelled", ""])(
        "skips the checks when status is %j, and keeps the marker",
        (status) => {
          makeMarker("not-done");
          const output = runWithTmp(TYPECHECK_AND_TEST, {
            conversation_id: "not-done",
            status,
            workspace_roots: [workspace],
          });
          expect(output).toEqual({});
          expect(ranScripts()).toEqual([]);
          expect(existsSync(markerFile("not-done"))).toBe(true);
        },
      );

      it("skips the checks on a failing project when the run was aborted", () => {
        writePackage(["lint"]);
        makeMarker("aborted-fail");
        const output = runWithTmp(TYPECHECK_AND_TEST, {
          conversation_id: "aborted-fail",
          status: "aborted",
          workspace_roots: [workspace],
        });
        expect(output).toEqual({});
      });

      it("runs the checks when status is completed", () => {
        makeMarker("done");
        runWithTmp(TYPECHECK_AND_TEST, {
          conversation_id: "done",
          status: "completed",
          workspace_roots: [workspace],
        });
        expect(ranScripts()).toEqual(["typecheck", "lint", "test"]);
      });
    });

    describe("when checks fail", () => {
      const run = (extra: Record<string, unknown> = {}) =>
        runWithTmp(TYPECHECK_AND_TEST, {
          conversation_id: "failing",
          workspace_roots: [workspace],
          ...extra,
        });

      beforeEach(() => {
        writePackage(["lint", "test"]);
        makeMarker("failing");
      });

      it.each([0, 1])(
        "at loop_count %i sends the agent back to fix the failures",
        (loopCount) => {
          const output = run({ loop_count: loopCount });
          const message = String(output.followup_message);
          expect(message).toMatch(/fix/i);
          expect(message).toContain("npm run lint failed");
          expect(message).toContain("lint exploded");
          expect(message).toContain("npm run test failed");
          expect(message).not.toContain("npm run typecheck failed");
          expect(message).not.toMatch(/stop fixing/i);
        },
      );

      it("treats a missing loop_count as 0", () => {
        expect(String(run().followup_message)).toMatch(/fix/i);
      });

      it("at loop_count 2 (the last retry) tells the agent to stop fixing and report to the user", () => {
        const output = run({ loop_count: 2 });
        const message = String(output.followup_message);
        expect(message).toMatch(/stop fixing/i);
        expect(message).toMatch(/tell the user/i);
        expect(message).toContain("lint");
        expect(message).toContain("test");
        expect(message).not.toContain("typecheck");
      });

      it("at loop_count 3 or more sends nothing, so the agent can finish", () => {
        expect(run({ loop_count: 3 })).toEqual({});
        expect(run({ loop_count: 7 })).toEqual({});
      });

      it("keeps the marker so the next turn checks again", () => {
        run({ loop_count: 0 });
        expect(existsSync(markerFile("failing"))).toBe(true);
        run({ loop_count: 2 });
        expect(existsSync(markerFile("failing"))).toBe(true);
      });
    });

    describe("when all checks pass", () => {
      it("deletes the edit marker", () => {
        makeMarker("passing");
        const output = runWithTmp(TYPECHECK_AND_TEST, {
          conversation_id: "passing",
          workspace_roots: [workspace],
        });
        expect(output).toEqual({});
        expect(existsSync(markerFile("passing"))).toBe(false);
      });

      it("deletes the marker on the last retry too", () => {
        makeMarker("passing-late");
        const output = runWithTmp(TYPECHECK_AND_TEST, {
          conversation_id: "passing-late",
          loop_count: 2,
          workspace_roots: [workspace],
        });
        expect(output).toEqual({});
        expect(existsSync(markerFile("passing-late"))).toBe(false);
      });

      it("skips the next turn when nothing was edited since", () => {
        makeMarker("two-turns");
        const input = {
          conversation_id: "two-turns",
          workspace_roots: [workspace],
        };
        runWithTmp(TYPECHECK_AND_TEST, input);
        rmSync(ranLog());
        expect(runWithTmp(TYPECHECK_AND_TEST, input)).toEqual({});
        expect(ranScripts()).toEqual([]);
      });

      it("does not fail when there is no conversation_id (so no marker)", () => {
        const output = runWithTmp(TYPECHECK_AND_TEST, {
          workspace_roots: [workspace],
        });
        expect(output).toEqual({});
      });
    });

    describe("limits", () => {
      it("kills a script that runs too long and reports it as a timeout", () => {
        writePackage([], {
          test: `node -e "setTimeout(() => {}, 5000)"`,
        });
        makeMarker("slow");
        const started = Date.now();
        const output = runWithTmp(
          TYPECHECK_AND_TEST,
          { conversation_id: "slow", workspace_roots: [workspace] },
          { HOOK_TIMEOUT_MS: "500" },
        );
        expect(Date.now() - started).toBeLessThan(4500);
        const message = String(output.followup_message);
        expect(message).toContain("npm run test failed");
        expect(message).toMatch(/timed out/i);
        expect(message).not.toContain("npm run lint failed");
      });

      it("accepts more than 1 MB of output from a passing check", () => {
        writePackage([], {
          test: `node -e "process.stdout.write('x'.repeat(2 * 1024 * 1024))"`,
        });
        makeMarker("noisy");
        const output = runWithTmp(TYPECHECK_AND_TEST, {
          conversation_id: "noisy",
          workspace_roots: [workspace],
        });
        expect(output).toEqual({});
        expect(existsSync(markerFile("noisy"))).toBe(false);
      });
    });
  });
});
