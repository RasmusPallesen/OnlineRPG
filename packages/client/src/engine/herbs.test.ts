import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { HERBS, HERB_VARIANTS, herbGeometry } from "./herbs";

const size = (g: THREE.BufferGeometry) => new THREE.Box3().setFromBufferAttribute(g.getAttribute("position") as THREE.BufferAttribute).getSize(new THREE.Vector3());
const faces = (g: THREE.BufferGeometry) => g.index!.count / 3;

describe("urterne i Dalen (6.182)", () => {
  it("hver art kan tegnes tæt på og på afstand uden at koste for meget", () => {
    for (const id of HERBS)
      for (let v = 0; v < HERB_VARIANTS; v++) {
        const [fine, far] = [herbGeometry(id, v, true), herbGeometry(id, v, false)];
        expect(faces(fine), id).toBeLessThan(40_000);
        expect(faces(far), id).toBeLessThan(4_500);
        for (const g of [fine, far]) for (const name of ["position", "normal", "color"]) expect(g.getAttribute(name).array.every(Number.isFinite), `${id} ${name}`).toBe(true);
        // Den grove udgave står samme sted, så planten ikke springer, når man går tættere på.
        const [a, b] = [size(fine), size(far)];
        for (const k of ["x", "y", "z"] as const) expect(Math.abs(a[k] - b[k]), `${id} ${k}`).toBeLessThan(0.09);
      }
  });
  it("to udgaver af samme art er forskellige, og den samme er altid ens", () => {
    const at = (v: number) => [...herbGeometry("yarrow", v, false).getAttribute("position").array];
    expect(at(0)).toEqual(at(0));
    expect(at(0)).not.toEqual(at(1));
  });
});
