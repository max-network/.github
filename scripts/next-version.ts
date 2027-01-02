/**
 * The version changelog-release.yml releases next, run by bun with node built-ins only.
 *
 *   git tag --list | bun next-version.ts <package.json version> <registry latest or "">
 *
 * The latest release is the newer of the registry's and the repository's own stable tags, so a package
 * on a registry the gate cannot read (GitHub Packages) still gets the right number.
 */

import { readFileSync } from "node:fs";

type Version = readonly [number, number, number];

export interface VersionSources {
  packageVersion: string;
  registryLatest: string | null;
  tags: readonly string[];
}

const STABLE_TAG = /^v\d+\.\d+\.\d+$/;

export function parseVersion(value: string): Version {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(value.trim());
  if (!match) throw new Error(`${value} is not a major.minor.patch version`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function compareVersions(a: Version, b: Version): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

export const formatVersion = (v: Version): string => v.join(".");

export function nextVersion({ packageVersion, registryLatest, tags }: VersionSources): string {
  const pkg = parseVersion(packageVersion);
  const released = [...(registryLatest ? [registryLatest] : []), ...tags.filter((tag) => STABLE_TAG.test(tag))]
    .map(parseVersion)
    .sort(compareVersions)
    .at(-1);
  if (!released || compareVersions(pkg, released) > 0) return formatVersion(pkg);
  return formatVersion([released[0], released[1], released[2] + 1]);
}

if (import.meta.main) {
  const [packageVersion = "", registryLatest = ""] = process.argv.slice(2);
  const tags = readFileSync(0, "utf8").split(/\r?\n/);
  console.log(nextVersion({ packageVersion, registryLatest: registryLatest.trim() || null, tags }));
}
