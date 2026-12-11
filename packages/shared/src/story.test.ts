import { describe, expect, it } from "vitest";
import { ARC_KEEP_DONE, mergeArcs, noteDaysLeft, parseArcUpdates, parseNotes, pruneNotes, sanitizeArcs } from "./story";

describe("noter", () => {
  it("tekst bliver en tråd; objekter kan have type og dage (højst 14)", () => {
    const now = 1_000_000;
    const notes = parseNotes(["  Hej  ", { text: "x", kind: "løfte", days: 99 }, { text: "", kind: "plan" }, { text: "y", kind: "ukendt" }, 5], now);
    expect(notes).toEqual([
      { text: "Hej", kind: "tråd" },
      { text: "x", kind: "løfte", until: now + 14 * 86_400_000 },
      { text: "y", kind: "tråd" },
    ]);
    expect(noteDaysLeft(notes[1]!, now)).toBe(14);
    expect(noteDaysLeft(notes[0]!, now)).toBeNull();
  });
  it("udløbne noter fjernes, men et løfte bliver", () => {
    const n = parseNotes([{ text: "a", kind: "plan", days: 1 }, { text: "b", kind: "løfte", days: 1 }], 0);
    expect(pruneNotes(n, 3 * 86_400_000).map((x) => x.text)).toEqual(["b"]);
  });
});

describe("fortællebuer", () => {
  const u = (o: object = {}) => parseArcUpdates([{ key: "bue", title: "En bue", chapters: 3, chapter: 1, summary: "s", next: "n", ...o }]);
  it("ugyldige nøgler og tomme tekster afvises; kapitler holdes i rammerne", () => {
    const warns: string[] = [];
    expect(parseArcUpdates([{ key: "Bad Key", title: "x", summary: "s" }, { key: "ok", title: "", summary: "s" }], (m) => warns.push(m))).toEqual([]);
    expect(warns).toHaveLength(2);
    expect(u({ chapters: 99, chapter: 99 })[0]).toMatchObject({ chapters: 6, chapter: 6 });
  });
  it("en ny bue starter i kapitel 1 og kan ikke springe", () => {
    const first = mergeArcs([], u({ chapter: 3 }), 10);
    expect(first.arcs[0]).toMatchObject({ chapter: 1 });
    const second = mergeArcs(first.arcs, u({ chapter: 3 }), 20);
    expect(second.arcs[0]!.chapter).toBe(2);
    expect(mergeArcs(second.arcs, u({ chapter: 1 }), 30).arcs[0]!.chapter).toBe(2);
  });
  it("kun de seneste afsluttede gemmes, og sanitize tåler rod", () => {
    let arcs = mergeArcs([], parseArcUpdates([{ key: "a0", title: "t", chapters: 2, chapter: 1, summary: "s" }]), 1).arcs;
    for (let i = 0; i < ARC_KEEP_DONE + 2; i++) {
      arcs = mergeArcs(arcs, parseArcUpdates([{ key: `b${i}`, title: "t", chapters: 2, chapter: 1, summary: "s" }]), 10 + i).arcs;
      arcs = mergeArcs(arcs, parseArcUpdates([{ key: `b${i}`, title: "t", chapters: 2, chapter: 2, summary: "s", done: true }]), 100 + i).arcs;
    }
    expect(arcs.filter((a) => a.done)).toHaveLength(ARC_KEEP_DONE);
    expect(arcs.find((a) => a.id === "a0")!.done).toBe(false);
    expect(sanitizeArcs([{ id: "xy", title: "T", chapters: 2, chapter: 9, summary: "s" }, { id: "BAD", title: "T" }, 5])).toHaveLength(1);
  });
});
