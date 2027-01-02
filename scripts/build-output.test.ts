import { afterEach, describe, expect, it } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const SCRIPT = join(import.meta.dir, "build-output.sh");
const TREE = "tree456";
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "build-output-"));
  dirs.push(dir);
  return dir;
};

const posix = (path: string) => (process.platform === "win32" ? Bun.spawnSync(["cygpath", "-u", path]).stdout.toString().trim() : path);

const files = (root: string, contents: Record<string, string>) => {
  for (const [path, text] of Object.entries(contents)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
};

const run = (mode: string, workspace: string, paths: string, env: Record<string, string> = {}, bin = "") => {
  const temp = tempDir();
  const output = join(temp, "output");
  writeFileSync(output, "");
  const result = Bun.spawnSync(["bash", SCRIPT, mode], {
    env: { ...process.env, PATH: bin ? `${bin}${process.platform === "win32" ? ";" : ":"}${process.env.PATH}` : process.env.PATH, GITHUB_OUTPUT: posix(output), GITHUB_REPOSITORY: "owner/repo", GITHUB_WORKSPACE: posix(workspace), RUNNER_TEMP: posix(temp), OUTPUT_PATH: paths, NAME: `build-output-abc-${TREE}`, TREE, ...env },
  });
  return { temp, exitCode: result.exitCode, log: result.stdout.toString() + result.stderr.toString(), output: readFileSync(output, "utf8") };
};

interface Artifact {
  sha?: string;
  digest?: string;
  treeOfSha?: string;
}

const zipOf = (archive: string) => {
  const zip = join(tempDir(), "artifact.zip");
  const python = Bun.which("python") ?? "python3";
  const made = Bun.spawnSync([python, "-c", "import sys,zipfile\nwith zipfile.ZipFile(sys.argv[2],'w') as z: z.write(sys.argv[1],'build-output.tgz')", archive, zip]);
  expect(made.exitCode).toBe(0);
  return zip;
};

const github = (zip: string, { sha = "commit1", digest, treeOfSha = TREE }: Artifact = {}, listExit = 0) => {
  const bin = tempDir();
  const row = [7, digest ?? `sha256:${new Bun.CryptoHasher("sha256").update(readFileSync(zip)).digest("hex")}`, sha].join("\t");
  writeFileSync(
    join(bin, "gh"),
    `#!/usr/bin/env bash\ncase "$2" in\n  */zip) cat '${posix(zip)}' ;;\n  */commits/${sha}) echo '${treeOfSha}' ;;\n  *artifacts?name=*) echo '${row}'; exit ${listExit} ;;\nesac\n`,
  );
  chmodSync(join(bin, "gh"), 0o755);
  return bin;
};

const BUILT = { "public/sample/a.svg": "<svg/>", "node_modules/.cache/sample.json": "{}", "secret.txt": "never" };
const PATHS = "public/sample\nnode_modules/.cache/sample.json\n";

const packed = (paths = PATHS) => {
  const result = run("pack", files(tempDir(), BUILT), paths);
  expect(result.exitCode).toBe(0);
  return zipOf(join(result.temp, "build-output.tgz"));
};

describe("build-output.sh", () => {
  it("puts a packed output back at the same paths, hidden files included", () => {
    const workspace = files(tempDir(), { "public/sample/a.svg": "old", "public/index.html": "kept" });
    const result = run("restore", workspace, PATHS, {}, github(packed()));
    expect(result.output).toBe("restored=true\n");
    expect(readFileSync(join(workspace, "public/sample/a.svg"), "utf8")).toBe("<svg/>");
    expect(readFileSync(join(workspace, "node_modules/.cache/sample.json"), "utf8")).toBe("{}");
    expect(readFileSync(join(workspace, "public/index.html"), "utf8")).toBe("kept");
  });

  it("writes nothing outside the named paths", () => {
    const workspace = tempDir();
    const result = run("restore", workspace, "public/sample", {}, github(packed(`${PATHS}secret.txt`)));
    expect(result.output).toBe("restored=true\n");
    expect(existsSync(join(workspace, "secret.txt"))).toBe(false);
  });

  it.each<[string, Artifact]>([
    ["a run of another tree made it", { treeOfSha: "othertree" }],
    ["its digest differs", { digest: "sha256:0000" }],
    ["it lists no digest", { digest: "" }],
  ])("is a miss when %s", (_, artifact) => {
    const workspace = tempDir();
    const result = run("restore", workspace, PATHS, {}, github(packed(), artifact));
    expect(result.exitCode).toBe(0);
    expect(result.output).toBe("restored=false\n");
    expect(existsSync(join(workspace, "public"))).toBe(false);
  });

  it("is a miss with a warning when the token cannot read artifacts", () => {
    const result = run("restore", tempDir(), PATHS, {}, github(packed(), {}, 1));
    expect(result.exitCode).toBe(0);
    expect(result.output).toBe("restored=false\n");
    expect(result.log).toContain("::warning::");
  });

  it("fails to pack an output the gate did not build", () => {
    expect(run("pack", files(tempDir(), BUILT), "public/missing").exitCode).not.toBe(0);
  });

  it.each(["../outside", "/etc", "public/../../outside", ".", ""])("refuses the path '%s'", (path) => {
    expect(run("pack", files(tempDir(), BUILT), path).exitCode).toBe(1);
  });
});
