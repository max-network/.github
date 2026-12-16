import { describe, expect, it } from "bun:test";
import { nextVersion } from "./next-version";

describe("nextVersion", () => {
  it("bumps the patch of the latest release when package.json carries that release", () => {
    expect(nextVersion({ packageVersion: "1.4.2", registryLatest: "1.4.2", tags: ["v1.4.2"] })).toBe("1.4.3");
  });

  it("keeps a package.json version set ahead of every release", () => {
    expect(nextVersion({ packageVersion: "2.0.0", registryLatest: "1.4.2", tags: ["v1.4.2"] })).toBe("2.0.0");
  });

  it("reads the release from the tags when the registry cannot be asked, as with a private one", () => {
    expect(nextVersion({ packageVersion: "0.8.4", registryLatest: null, tags: ["v0.8.4"] })).toBe("0.8.5");
  });

  it("takes the newer of registry and tags", () => {
    expect(nextVersion({ packageVersion: "0.8.4", registryLatest: "0.8.4", tags: ["v0.8.6"] })).toBe("0.8.7");
    expect(nextVersion({ packageVersion: "0.8.4", registryLatest: "0.8.9", tags: ["v0.8.6"] })).toBe("0.8.10");
  });

  it("ignores tags that are not a stable release", () => {
    expect(nextVersion({ packageVersion: "1.2.0", registryLatest: "1.2.0", tags: ["v1.3.0-beta.1", "v2", "nightly", "", "v1.2.0"] })).toBe("1.2.1");
  });

  it("finds the newest tag whatever order they come in", () => {
    expect(nextVersion({ packageVersion: "0.9.0", registryLatest: null, tags: ["v0.9.0", "v0.10.1", "v0.9.12"] })).toBe("0.10.2");
  });

  it("releases package.json as it is for a first release", () => {
    expect(nextVersion({ packageVersion: "0.1.0", registryLatest: null, tags: [] })).toBe("0.1.0");
  });

  it("compares numerically, not as text", () => {
    expect(nextVersion({ packageVersion: "0.10.0", registryLatest: "0.9.12", tags: [] })).toBe("0.10.0");
  });

  it("refuses a version that is not major.minor.patch", () => {
    expect(() => nextVersion({ packageVersion: "latest", registryLatest: null, tags: [] })).toThrow(/latest/);
  });
});
