import type * as THREE from "three";
import type { Pass } from "three/examples/jsm/postprocessing/Pass.js";

/** Udvidelsen EXT_disjoint_timer_query_webgl2 (konstanterne findes kun på den). */
interface TimerExt {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

export interface PerfSample {
  /** Kan browseren måle grafikkortet? */
  supported: boolean;
  /** Millisekunder pr. trin på grafikkortet, i tegnerækkefølge. */
  gpu: Array<{ label: string; ms: number }>;
  gpuTotal: number;
  /** Processorens tid pr. billede: spillets opdatering og tegnekaldene. */
  cpu: number;
  triangles: number;
}

/** Nye målinger tæller så meget i gennemsnittet. */
const SMOOTH = 0.08;

/**
 * Måler, hvor længe grafikkortet er om hvert trin. Svarene kommer nogle billeder senere, så
 * tegningen aldrig venter på dem. Slået fra koster det ingenting. Målinger kan ikke ligge
 * inden i hinanden, så trinene måles efter hinanden og lægges sammen.
 */
export class PerfMeter {
  enabled = false;
  private gl: WebGL2RenderingContext | null = null;
  private ext: TimerExt | null = null;
  private active: { label: string; query: WebGLQuery } | null = null;
  private pending: Array<{ label: string; query: WebGLQuery }> = [];
  private readonly free: WebGLQuery[] = [];
  private readonly ms = new Map<string, number>();
  private order: string[] = [];
  private seen: string[] = [];
  private cpuMs = 0;
  private triangles = 0;

  attach(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as TimerExt | null;
  }

  /** Slår målingen til eller fra; gamle tal glemmes. */
  setEnabled(on: boolean) {
    this.enabled = on;
    this.ms.clear();
    this.order = [];
    this.cpuMs = 0;
  }

  /** Kører `fn` og måler grafikkortets tid under navnet `label`. */
  time(label: string, fn: () => void) {
    const { gl, ext } = this;
    // Et trin inde i et andet hører med til det yderste.
    if (!this.enabled || !gl || !ext || this.active) return fn();
    const query = this.free.pop() ?? gl.createQuery();
    if (!query) return fn();
    this.active = { label, query };
    this.seen.push(label);
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    try {
      fn();
    } finally {
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      this.pending.push(this.active);
      this.active = null;
    }
  }

  /** Måler et efterbehandlingstrin, hver gang det tegner. */
  timePass<T extends Pass>(pass: T, label: string): T {
    const render = pass.render.bind(pass);
    pass.render = (...args: Parameters<Pass["render"]>) => this.time(label, () => render(...args));
    return pass;
  }

  /** Efter hvert billede: henter de svar, der er klar. */
  endFrame(cpuMs: number, info: THREE.WebGLInfo) {
    const { gl, ext } = this;
    if (!this.enabled) {
      if (this.pending.length > 0) this.dropPending();
      return;
    }
    this.cpuMs += (cpuMs - this.cpuMs) * (this.cpuMs === 0 ? 1 : SMOOTH);
    this.triangles = info.render.triangles;
    this.order = this.seen;
    this.seen = [];
    if (!gl || !ext) return;
    // Grafikkortet har skiftet fart eller været afbrudt: målingerne er ikke til at stole på.
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) return this.dropPending();
    while (this.pending.length > 0) {
      const { label, query } = this.pending[0]!;
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;
      const ms = (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6;
      const old = this.ms.get(label);
      this.ms.set(label, old === undefined ? ms : old + (ms - old) * SMOOTH);
      this.pending.shift();
      this.free.push(query);
    }
  }

  sample(): PerfSample {
    const gpu = this.order.flatMap((label) => {
      const ms = this.ms.get(label);
      return ms === undefined ? [] : [{ label, ms }];
    });
    return { supported: this.ext !== null, gpu, gpuTotal: gpu.reduce((sum, s) => sum + s.ms, 0), cpu: this.cpuMs, triangles: this.triangles };
  }

  private dropPending() {
    for (const p of this.pending) this.gl?.deleteQuery(p.query);
    this.pending = [];
  }
}

/** Spillets måler (én renderer). `?perf=1` i adressen slår den til fra starten. */
export const perf = new PerfMeter();
