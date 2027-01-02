import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { headOf, pickCommit } from "../../scripts/commit";

const SHA = "7348ab2".padEnd(40, "0");
let git: string;
beforeEach(() => {
  git = fs.mkdtempSync(path.join(os.tmpdir(), "git-"));
});
afterEach(() => fs.rmSync(git, { recursive: true }));
const write = (name: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(git, name)), { recursive: true });
  fs.writeFileSync(path.join(git, name), text);
};

describe("versionen på startskærmen", () => {
  it("finder commit'en på en gren, i de pakkede grene og uden en gren", () => {
    write("HEAD", "ref: refs/heads/main\n");
    expect(headOf(git)).toBeNull();
    write("packed-refs", `# pack-refs\n${"1".repeat(40)} refs/heads/main2\n${SHA} refs/heads/main\n`);
    expect(headOf(git)).toBe(SHA);
    write("refs/heads/main", `${"2".repeat(40)}\n`);
    expect(headOf(git)).toBe("2".repeat(40));
    write("HEAD", `${SHA}\n`);
    expect(headOf(git)).toBe(SHA);
  });
  it("springer sammenfletninger over og viser kun første linje", () => {
    const merge = { sha: "a".repeat(40), parents: [{}, {}], commit: { message: "Merge branch" } };
    const real = { sha: SHA, parents: [{}], commit: { message: "Jævn gang\n\nForklaring" } };
    expect(pickCommit([merge, real])).toEqual({ hash: "7348ab2", subject: "Jævn gang" });
    expect(pickCommit({ message: "rate limit" })).toBeNull();
  });
});
