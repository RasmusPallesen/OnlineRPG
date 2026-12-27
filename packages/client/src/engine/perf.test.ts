import { describe, expect, it, vi } from "vitest";
import type { WebGLInfo } from "three";
import { PerfMeter } from "./perf";

/** Et grafikkort, hvor hver måling tager `ns`, og svaret er klar, når `ready` er sand. */
function fakeGl() {
  const state = { ready: false, disjoint: false, ns: 2e6, created: 0 };
  const gl = {
    QUERY_RESULT: 1,
    QUERY_RESULT_AVAILABLE: 2,
    getExtension: () => ({ TIME_ELAPSED_EXT: 3, GPU_DISJOINT_EXT: 4 }),
    createQuery: () => ({ id: ++state.created }),
    deleteQuery: vi.fn(),
    beginQuery: vi.fn(),
    endQuery: vi.fn(),
    getParameter: () => state.disjoint,
    getQueryParameter: (_q: unknown, p: number) => (p === 2 ? state.ready : state.ns),
  };
  return { state, gl };
}
const INFO = { render: { triangles: 1234 } } as WebGLInfo;

function meter() {
  const { state, gl } = fakeGl();
  const m = new PerfMeter();
  m.attach(gl as unknown as WebGL2RenderingContext);
  m.setEnabled(true);
  return { m, state, gl };
}

describe("måling af grafikkortet", () => {
  it("venter på svarene og lægger trinene sammen", () => {
    const { m, state } = meter();
    m.time("Scene", () => {});
    m.time("Glød", () => {});
    m.endFrame(5, INFO);
    expect(m.sample().gpu).toEqual([]);
    state.ready = true;
    m.time("Scene", () => {});
    m.time("Glød", () => {});
    m.endFrame(5, INFO);
    expect(m.sample()).toMatchObject({ supported: true, gpuTotal: 4, cpu: 5, triangles: 1234, gpu: [{ label: "Scene", ms: 2 }, { label: "Glød", ms: 2 }] });
    // Forespørgslerne genbruges.
    m.time("Scene", () => {});
    expect(state.created).toBe(4);
  });

  it("måler ikke inden i en anden måling og rydder op efter en fejl", () => {
    const { m, gl } = meter();
    m.time("Ydre", () => m.time("Indre", () => {}));
    expect(gl.beginQuery).toHaveBeenCalledTimes(1);
    expect(() => m.time("Fejl", () => { throw new Error("x"); })).toThrow("x");
    expect(gl.endQuery).toHaveBeenCalledTimes(2);
  });

  it("smider målinger væk, når grafikkortet blev afbrudt", () => {
    const { m, state } = meter();
    state.ready = true;
    state.disjoint = true;
    m.time("Scene", () => {});
    m.endFrame(5, INFO);
    expect(m.sample().gpu).toEqual([]);
  });

  it("koster ingenting, når den er slået fra", () => {
    const { m, gl } = meter();
    m.setEnabled(false);
    const fn = vi.fn();
    m.time("Scene", fn);
    expect(fn).toHaveBeenCalledOnce();
    expect(gl.beginQuery).not.toHaveBeenCalled();
  });
});
