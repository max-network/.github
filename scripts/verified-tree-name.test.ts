import { afterEach, describe, expect, it } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SCRIPT = join(import.meta.dir, "verified-tree-name.sh");
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const name = (env: Record<string, string>, ghStdout = "apitree", ghExit = 0) => {
  const dir = mkdtempSync(join(tmpdir(), "verified-tree-name-"));
  dirs.push(dir);
  const calls = join(dir, "calls");
  writeFileSync(calls, "");
  const gh = join(dir, "gh");
  writeFileSync(gh, `#!/usr/bin/env bash\necho "$*" >> '${calls}'\nprintf '%s' '${ghStdout}'\nexit ${ghExit}\n`);
  chmodSync(gh, 0o755);
  const output = join(dir, "output");
  writeFileSync(output, "");
  Bun.spawnSync(["bash", SCRIPT], {
    env: { PATH: `${dir}:${process.env.PATH}`, GITHUB_OUTPUT: output, GITHUB_REPOSITORY: "owner/repo", GITHUB_SHA: "sha1", KEY: "gate", ...env },
  });
  return { output: readFileSync(output, "utf8"), calls: readFileSync(calls, "utf8") };
};

const keyHash = new Bun.CryptoHasher("sha256").update("gate").digest("hex").slice(0, 12);

describe("verified-tree-name.sh", () => {
  it("names the record after the tree of the commit under test", () => {
    const result = name({});
    expect(result.calls).toContain("repos/owner/repo/commits/sha1");
    expect(result.output).toBe(`tree=apitree\nname=verified-${keyHash}-apitree\n`);
  });

  it("uses a given tree without asking the API", () => {
    const result = name({ TREE: "giventree" });
    expect(result.calls).toBe("");
    expect(result.output).toBe(`tree=giventree\nname=verified-${keyHash}-giventree\n`);
  });

  it("names another kind of record by its prefix", () => {
    expect(name({ TREE: "giventree", RECORD_PREFIX: "build-output" }).output).toBe(`tree=giventree\nname=build-output-${keyHash}-giventree\n`);
  });

  it("names nothing when the tree cannot be read", () => {
    const result = name({}, "", 1);
    expect(result.output).toBe("tree=\n");
  });
});
