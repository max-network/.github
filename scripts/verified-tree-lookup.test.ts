import { afterEach, describe, expect, it } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SCRIPT = join(import.meta.dir, "verified-tree-lookup.sh");
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const lookup = (ghStdout: string, ghExit = 0) => {
  const dir = mkdtempSync(join(tmpdir(), "verified-tree-"));
  dirs.push(dir);
  const gh = join(dir, "gh");
  writeFileSync(gh, `#!/usr/bin/env bash\nprintf '%s' '${ghStdout}'\nexit ${ghExit}\n`);
  chmodSync(gh, 0o755);
  const output = join(dir, "output");
  writeFileSync(output, "");
  const result = Bun.spawnSync(["bash", SCRIPT], {
    env: {
      PATH: `${dir}:${process.env.PATH}`,
      GITHUB_OUTPUT: output,
      GITHUB_REPOSITORY: "owner/repo",
      NAME: "verified-abc123-tree456",
    },
  });
  return {
    exitCode: result.exitCode,
    log: result.stdout.toString(),
    output: readFileSync(output, "utf8"),
  };
};

describe("verified-tree-lookup.sh", () => {
  it("skips the gate when a record exists", () => {
    const result = lookup("1");
    expect(result.output).toBe("verified=true\n");
    expect(result.log).toContain("::notice::Tree tree456 already passed this gate");
  });

  it("runs the gate when no record exists", () => {
    const result = lookup("0");
    expect(result.output).toBe("verified=false\n");
    expect(result.log).not.toContain("::warning::");
  });

  it("warns and runs the gate when the token cannot read artifacts", () => {
    const result = lookup('{"message":"Resource not accessible by integration","status":"403"}', 1);
    expect(result.exitCode).toBe(0);
    expect(result.output).toBe("verified=false\n");
    expect(result.log).toContain("::warning::");
    expect(result.log).toContain("actions: read");
  });

  it("treats an answer that is not a count as a miss", () => {
    const result = lookup("unexpected");
    expect(result.output).toBe("verified=false\n");
    expect(result.log).toContain("::warning::");
  });
});
