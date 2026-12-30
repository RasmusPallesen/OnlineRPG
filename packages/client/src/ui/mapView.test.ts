import { describe, expect, it } from "vitest";
import { MONSTERS, ZONES, ZONE_IDS } from "@onlinerpg/shared";
import { fromMap, monsterMarker, placeMarker, spanIndex, toMap, viewCenter, zoomSpans, type MapMarker, type MapView } from "./mapView";

const view: MapView = { x: 10, z: -20, span: 100, px: 200 };

describe("minimappets udsnit", () => {
  it("har zoomtrin fra tæt på til hele zonen, i små zoner og i dalen", () => {
    for (const id of ZONE_IDS) {
      const spans = zoomSpans(ZONES[id].size);
      expect(spans[0]).toBe(40);
      expect(spans.at(-1)).toBe(ZONES[id].size);
      expect(spans.length).toBeGreaterThanOrEqual(3);
      for (let i = 1; i < spans.length; i++) expect(spans[i]).toBeGreaterThan(spans[i - 1]!);
    }
  });

  it("finder det gemte trin igen", () => {
    const spans = zoomSpans(5120);
    spans.forEach((s, i) => expect(spanIndex(spans, s)).toBe(i));
    expect(spans[spanIndex(spans)]).toBe(160);
  });

  it("har nord opad og øst (-x) til højre", () => {
    const north = toMap(view, view.x, view.z + 10);
    expect(north).toEqual({ left: 100, top: 80 });
    const east = toMap(view, view.x - 10, view.z);
    expect(east).toEqual({ left: 120, top: 100 });
    expect(fromMap(view, east.left, east.top)).toEqual({ x: 0, z: -20 });
  });

  it("følger spilleren, men viser ikke uden for zonen", () => {
    expect(viewCenter(30, 40, 200)).toBe(30);
    expect(viewCenter(95, 40, 200)).toBe(80);
    expect(viewCenter(-95, 40, 200)).toBe(-80);
    expect(viewCenter(50, 200, 200)).toBe(0);
  });
});

describe("mærker på minimappet", () => {
  const at = (kind: MapMarker["kind"], x: number, z: number): MapMarker => ({ kind, x, z, name: "" });

  it("skjuler det, der er uden for udsnittet", () => {
    expect(placeMarker(view, at("monster", 10, -20))).toEqual({ left: 100, top: 100, pinned: false });
    expect(placeMarker(view, at("monster", 10, 500))).toBeNull();
    expect(placeMarker(view, at("npc", 10, 500))).toBeNull();
  });

  it("holder porte og gruppen i kanten i den rigtige retning", () => {
    expect(placeMarker(view, at("gate", 10, 500), 7)).toEqual({ left: 100, top: 7, pinned: true });
    const p = placeMarker(view, at("group", -990, -1020), 7)!;
    expect(p.pinned).toBe(true);
    expect(p.left).toBeCloseTo(193);
    expect(p.top).toBeCloseTo(193);
  });
});

describe("sporing på minimappet", () => {
  const me = { x: 0, z: 0, level: 10 };
  const elite = Object.values(MONSTERS).find((m) => m.elite)!;
  const far = (m: { kind?: string; level?: number } = {}, z = 60) => ({ name: "Ulv", level: 14, x: 0, z, ...m });
  const at = (value: number, boosted = false) => ({ value, boosted });

  it("uden sporing ses kun monstre tæt på, som før", () => {
    expect(monsterMarker(far(), me, null)).toBeNull();
    expect(monsterMarker(far({}, 30), me, null)).toEqual({ kind: "monster", x: 0, z: 30, name: "Ulv (niveau 14)" });
  });

  it("en begynder fornemmer kun, at der er noget; en øvet ser arten og siden styrken", () => {
    expect(monsterMarker(far(), me, at(1))).toEqual({ kind: "monster", x: 0, z: 60, name: "Ukendt spor\n60 m væk", faint: true });
    expect(monsterMarker(far(), me, at(15))).toMatchObject({ name: "Ulv\n60 m væk" });
    expect(monsterMarker(far(), me, at(30))).toMatchObject({ name: "Ulv (niveau 14)\n60 m væk", threat: "red" });
    expect(monsterMarker(far({ level: 2 }, 30), me, at(30))).toMatchObject({ threat: "gray" });
  });

  it("rækkevidden vokser med færdigheden og lige efter evnen Spor", () => {
    expect(monsterMarker(far({}, 80), me, at(1))).toBeNull();
    expect(monsterMarker(far({}, 80), me, at(1, true))).not.toBeNull();
    expect(monsterMarker(far({}, 290), me, at(100))).not.toBeNull();
  });

  it("elitefjender får eget mærke og bliver hos mesteren stående i kanten", () => {
    const m = far({ kind: elite.kind }, 90);
    expect(monsterMarker(m, me, at(49))?.champion).toBeUndefined();
    const known = monsterMarker(m, me, at(50))!;
    expect(known).toMatchObject({ champion: true });
    const v: MapView = { x: 0, z: 0, span: 40, px: 200 };
    expect(placeMarker(v, known)).toBeNull();
    expect(placeMarker(v, monsterMarker(m, me, at(75))!)).toMatchObject({ pinned: true });
  });
});
