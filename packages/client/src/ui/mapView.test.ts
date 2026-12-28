import { describe, expect, it } from "vitest";
import { ZONES, ZONE_IDS } from "@onlinerpg/shared";
import { fromMap, placeMarker, spanIndex, toMap, viewCenter, zoomSpans, type MapMarker, type MapView } from "./mapView";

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
