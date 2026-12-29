import * as THREE from "three";
import { CAMP_PLACED, type CampThingKind, TRADE_CAMP, campPlace, toTown } from "@onlinerpg/shared";
import type { Mason, V3 } from "./architecture";
import type { Town } from "./floddalHouses";
import { BUILD, DARK, IRON, MOSSY, PALE, WOOD, c, cloth, crate, pick, sack, wheel } from "./floddalThings";

/**
 * Karavanepladsens telte, vogne og bål (6.141). Mures som tingene i Floddal; pladserne og kollisionen står i
 * shared/world/tradeCamp.ts.
 */
const CANVAS = [0xcfc3a4, 0xc2b08c, 0xb7a98a, 0xa8553f, 0x4f6a72, 0x77804f];
const LINEN = c(0xd9cfb6);
const ROPE = c(0x8d7c58);

/** En bardun fra teltet til en pløk i jorden. */
function guy(m: Mason, from: V3, to: V3) {
  m.beam(from, to, 0.02, 0.02, ROPE);
  m.beam([to[0], -0.1, to[2]], [to[0] * 1.02, 0.2, to[2] * 1.02], 0.05, 0.05, WOOD);
}
const ring = (n: number, r: number, y: number, turn = 0) => Array.from({ length: n }, (_, i): V3 => [Math.cos((i / n) * 6.2832 + turn) * r, y, Math.sin((i / n) * 6.2832 + turn) * r]);

export const CAMP: Record<CampThingKind, (m: Mason) => void> = {
  tent_ridge(m) {
    const tint = pick(m, CANVAS);
    const [w, h, d] = [1.65, 2.35, 2.1];
    // Dugen hænger lidt mellem rygningen og jorden, i tre fag på langs.
    for (const s of [-1, 1])
      for (let i = 0; i < 3; i++) {
        const [z0, z1] = [-d + (i * 2 * d) / 3, -d + ((i + 1) * 2 * d) / 3];
        const top = (z: number): V3 => [0, h - 0.07 * (1 - (z / d) ** 2), z];
        const mid = (z: number): V3 => [s * w * 0.46, h * 0.5 - 0.08, z];
        const low = (z: number): V3 => [s * w, 0.03, z];
        cloth(m, [top(z0), top(z1), mid(z1), mid(z0)], tint, [s, 0.75, 0]);
        cloth(m, [mid(z0), mid(z1), low(z1), low(z0)], tint, [s, 0.6, 0]);
      }
    // Bagvæggen, og forhænget slået til side.
    cloth(m, [[0, h - 0.02, -d + 0.05], [-w * 0.98, 0.03, -d + 0.05], [w * 0.98, 0.03, -d + 0.05]], tint, [0, 0, -1]);
    for (const s of [-1, 1]) cloth(m, [[0, h - 0.04, d - 0.04], [s * w * 0.97, 0.03, d - 0.04], [s * w * 0.55, 0.03, d + 0.25], [s * w * 0.3, h * 0.45, d + 0.1]], tint, [0, 0, 1]);
    // Mørket derinde og en halmmadras.
    m.poly([[0, h - 0.15, d - 0.5], [-w * 0.9, 0.05, d - 0.5], [w * 0.9, 0.05, d - 0.5]], "plaster", c(0x14100c), [0, 0, 1]);
    m.beam([0, h + 0.03, -d - 0.25], [0, h + 0.03, d + 0.3], 0.08, 0.08, WOOD);
    for (const z of [-d, d]) m.box([0.09, h, 0.09], [0, h / 2, z], "timber", WOOD);
    for (const s of [-1, 1]) {
      guy(m, [0, h, s * (d + 0.2)], [0, 0, s * (d + 1.2)]);
      for (const z of [-d * 0.6, d * 0.6]) guy(m, [s * w * 0.6, h * 0.42, z], [s * (w + 0.5), 0, z]);
    }
  },
  tent_round(m) {
    const tint = pick(m, CANVAS);
    const N = 12;
    const turn = Math.PI / N;
    const [low, eave, crown] = [ring(N, 2.2, 0.02, turn), ring(N, 2.25, 1.75, turn), ring(N, 0.32, 3.25, turn)];
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const a = ((i + 1) / N) * 6.2832;
      const out: V3 = [Math.cos(a), 0, Math.sin(a)];
      // Skiftevis lyse og farvede baner; banen mod forsiden (+z) er døren.
      const stripe = i % 2 ? tint : LINEN;
      const door = Math.sin(a) > 0.95;
      if (door) m.poly([low[i]!, low[j]!, eave[j]!, eave[i]!].map(([x, y, z]): V3 => [x * 0.9, y, z * 0.9]), "plaster", c(0x17120d), out);
      else cloth(m, [eave[i]!, eave[j]!, low[j]!, low[i]!], stripe, out);
      cloth(m, [crown[i]!, crown[j]!, eave[j]!, eave[i]!], stripe, [out[0], 1.4, out[2]]);
      // Flæsen under tagskægget.
      const drop = (p: V3, y: number): V3 => [p[0] * 1.05, y, p[2] * 1.05];
      cloth(m, [drop(eave[i]!, 1.78), drop(eave[j]!, 1.78), drop(eave[j]!, 1.52), drop([(eave[i]![0] + eave[j]![0]) / 2, 0, (eave[i]![2] + eave[j]![2]) / 2], 1.42), drop(eave[i]!, 1.52)], tint, out);
      if (i % 2 === 0 && !door) guy(m, eave[i]!, [eave[i]![0] * 1.45, 0, eave[i]![2] * 1.45]);
    }
    for (const s of [-1, 1]) cloth(m, [[s * 0.5, 1.72, 2.18], [s * 0.78, 1.72, 2.12], [s * 0.8, 0.03, 2.2], [s * 0.62, 0.03, 2.3]], tint, [0, 0, 1]);
    m.lathe(0, 0, [[0.34, 3.2], [0.3, 3.36], [0, 3.42]], N, "thatch", tint);
    m.box([0.08, 4.1, 0.08], [0, 2.05, 0], "timber", WOOD);
    cloth(m, [[0.04, 4.1, 0], [0.04, 3.72, 0], [0.75, 3.88, 0.06]], tint, [0, 0, 1]);
  },
  pavilion(m) {
    const [a, b] = [c(0x7d2f28), LINEN];
    const [w, d, eave, top] = [3.4, 2.4, 2.45, 3.7];
    for (const x of [-w, 0, w]) for (const z of [-d, d]) {
      m.box([0.12, eave, 0.12], [x, eave / 2, z], "timber", WOOD);
      guy(m, [x, eave, z], [x * 1.2, 0, z * 1.55]);
    }
    for (const x of [-w * 0.55, w * 0.55]) m.box([0.12, top, 0.12], [x, top / 2, 0], "timber", WOOD);
    m.beam([-w * 0.6, top, 0], [w * 0.6, top, 0], 0.09, 0.09, WOOD);
    const N = 10;
    const sag = (t: number) => -0.1 * Math.sin(t * Math.PI);
    for (const s of [-1, 1]) {
      for (let i = 0; i < N; i++) {
        const [t0, t1] = [i / N, (i + 1) / N];
        const ridge = (t: number): V3 => [(-0.55 + 1.1 * t) * w, top + sag(t), 0];
        const edge = (t: number): V3 => [(-1.06 + 2.12 * t) * w, eave + sag(t * 2 % 1) * 0.6, s * d * 1.06];
        const tint = i % 2 ? a : b;
        cloth(m, [ridge(t0), ridge(t1), edge(t1), edge(t0)], tint, [0, 1.6, s]);
        const [p, q] = [edge(t0), edge(t1)];
        cloth(m, [p, q, [q[0], q[1] - 0.26, q[2]], [(p[0] + q[0]) / 2, p[1] - 0.38, p[2]], [p[0], p[1] - 0.26, p[2]]], tint, [0, 0, s]);
      }
      // Gavlene.
      cloth(m, [[s * w * 0.55, top, 0], [s * w * 1.06, eave, -d * 1.06], [s * w * 1.06, eave, d * 1.06]], b, [s, 1, 0]);
      cloth(m, [[s * w * 1.06, eave, -d * 1.06], [s * w * 1.06, eave, d * 1.06], [s * w * 1.06, eave - 0.28, d * 1.06], [s * w * 1.06, eave - 0.28, -d * 1.06]], a, [s, 0, 0]);
    }
    // Et tæppe på jorden.
    m.poly([[-w * 0.8, 0.05, -d * 0.7], [w * 0.8, 0.05, -d * 0.7], [w * 0.8, 0.05, d * 0.4], [-w * 0.8, 0.05, d * 0.4]], "plaster", c(0x5c2a2a), [0, 1, 0]);
  },
  caravan(m) {
    const [w, l, y] = [1.5, 3.9, 0.88];
    const tint = pick(m, [0xcfc3a4, 0xc2b08c, 0xb7a98a]);
    m.box([w, 0.1, l], [0, y, 0], "boards", PALE, 2);
    for (const s of [-1, 1]) {
      m.beam([s * w * 0.5, y + 0.3, -l / 2], [s * w * 0.5, y + 0.3, l / 2], 0.06, 0.55, WOOD, "boards", [1, 0, 0]);
      for (const z of [-l * 0.32, l * 0.32]) wheel(m, s * (w / 2 + 0.2), 0.56, z, 0.54);
      m.beam([s * 0.4, y - 0.1, l / 2], [s * 0.32, 0.12, l / 2 + 1.5], 0.08, 0.09, WOOD);
    }
    for (const z of [-l * 0.32, l * 0.32]) m.box([w + 0.4, 0.12, 0.12], [0, 0.56, z], "timber", DARK, 0);
    // Lærredet over fire buer; det synker lidt mellem dem.
    const N = 7;
    const hoop = (z: number, r: number) => Array.from({ length: N + 1 }, (_, i): V3 => {
      const a = (i / N) * Math.PI;
      return [Math.cos(a) * (w / 2 + 0.08) * r, y + 0.55 + Math.sin(a) * 1.4 * r, z];
    });
    const F = 6;
    for (let k = 0; k < F; k++) {
      const at = (i: number) => hoop(-l / 2 + (i * l) / F, i % 2 ? 0.95 : 1);
      const [p, q] = [at(k), at(k + 1)];
      for (let i = 0; i < N; i++) {
        const a = ((i + 0.5) / N) * Math.PI;
        cloth(m, [p[i]!, p[i + 1]!, q[i + 1]!, q[i]!], tint, [Math.cos(a), Math.sin(a), 0]);
      }
    }
    for (const s of [-1, 1]) {
      const arc = hoop(s * (l / 2 - 0.12), 0.97);
      m.poly([...arc], "plaster", c(0x1c1610), [0, 0, s]);
      for (let i = 0; i < N; i++) m.beam(hoop(s * (l / 2), 1.01)[i]!, hoop(s * (l / 2), 1.01)[i + 1]!, 0.06, 0.06, WOOD);
    }
    crate(m, 0.5, 0, l / 2 + 0.5, 0.5, 0.3);
  },
  campfire(m) {
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * 6.2832;
      const r = 0.13 + m.rng() * 0.06;
      m.lathe(Math.cos(a) * 0.68, Math.sin(a) * 0.68, [[r * 0.9, -0.06], [r, r * 0.7], [r * 0.55, r * 1.5], [0, r * 1.6]], 6, "rubble", MOSSY, m.rng() * 6, [0.5, 0.9, 1, 1]);
    }
    m.lathe(0, 0, [[0.6, 0.05], [0, 0.09]], 10, "plaster", c(0x1a1512));
    for (let i = 0; i < 5; i++) {
      const a = i * 1.2566 + 0.3;
      m.beam([Math.cos(a) * 0.5, 0.08, Math.sin(a) * 0.5], [Math.cos(a) * -0.05, 0.42, Math.sin(a) * -0.05], 0.1, 0.1, DARK);
    }
    // Trefod med gryde.
    const top: V3 = [0, 1.75, 0];
    for (let i = 0; i < 3; i++) m.beam([Math.cos(i * 2.094 + 0.5) * 0.78, 0, Math.sin(i * 2.094 + 0.5) * 0.78], top, 0.05, 0.05, WOOD);
    m.beam([0, 1.72, 0], [0, 1.16, 0], 0.02, 0.02, IRON);
    m.lathe(0, 0, [[0.05, 0.78], [0.2, 0.84], [0.25, 0.98], [0.21, 1.14], [0.24, 1.17], [0.18, 1.16]], 10, "timber", IRON);
  },
  pennant(m) {
    m.box([0.1, 5, 0.1], [0, 2.4, 0], "timber", WOOD);
    m.lathe(0, 0, [[0.3, -0.1], [0.26, 0.16], [0, 0.26]], 7, "rubble", MOSSY);
    const tint = c(0xa03a2a);
    for (let i = 0; i < 4; i++) {
      const p = (k: number, s: number): V3 => [0.06 + k * 0.42, 4.55 - k * 0.05 + s * (0.34 - k * 0.075), 0.09 * Math.sin(k * 1.9)];
      cloth(m, [p(i, 1), p(i + 1, 1), p(i + 1, -1), p(i, -1)], i % 2 ? c(0xd1a546) : tint, [0, 0, 1]);
    }
  },
  wares(m) {
    m.poly([[-1.2, 0.04, -0.75], [1.2, 0.04, -0.75], [1.2, 0.04, 0.75], [-1.2, 0.04, 0.75]], "plaster", pick(m, [0x6b2b2b, 0x2f4a5c, 0x5a4a2a]), [0, 1, 0]);
    m.poly([[-1.05, 0.05, -0.6], [1.05, 0.05, -0.6], [1.05, 0.05, 0.6], [-1.05, 0.05, 0.6]], "plaster", pick(m, [0xa88a4c, 0x8c5a3a, 0x9a9070]), [0, 1, 0]);
    // Krukker, ruller af stof og en lille kiste.
    for (let i = 0; i < 4; i++) {
      const r = 0.1 + m.rng() * 0.06;
      m.lathe(-0.85 + i * 0.34, -0.3 + m.rng() * 0.16, [[r * 0.6, 0.05], [r, 0.05 + r], [r * 0.5, 0.05 + r * 2.1], [r * 0.7, 0.05 + r * 2.5]], 9, "tile", pick(m, [0x8a5a3c, 0x5d6b70, 0xa8763f]));
    }
    for (let i = 0; i < 3; i++) m.beam([-0.85, 0.12, 0.12 + i * 0.17], [-0.15, 0.12, 0.14 + i * 0.17], 0.14, 0.14, pick(m, CANVAS), "plaster");
    m.box([0.5, 0.28, 0.32], [0.65, 0.18, 0.2], "boards", PALE, 0, 0.3);
    m.box([0.53, 0.05, 0.35], [0.65, 0.33, 0.2], "timber", IRON, 0, 0.3);
    sack(m, 0.8, 0.04, -0.35, 0.6);
  },
};

/** Bygger lejren i ét net og giver røgen fra bålet videre. */
export function buildCamp(cell: (a: number, b: number) => Town) {
  const town = cell(...toTown(TRADE_CAMP.x, TRADE_CAMP.z));
  const { mason } = town;
  for (const [kind, a, b, face] of CAMP_PLACED) {
    const p = campPlace(a, b, face);
    mason.place(p.x, p.y, p.z, p.rotY);
    if (kind in CAMP) CAMP[kind as CampThingKind](mason);
    else BUILD[kind as keyof typeof BUILD](mason);
  }
  const fire = campPlace(0, 0);
  town.smoke.push([fire.x, fire.y + 1.1, fire.z]);
}
