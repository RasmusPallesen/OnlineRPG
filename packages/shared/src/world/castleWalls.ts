import { CASTLE_FLOORS, CASTLE_SIZE, type CastleDoor, type CastleFloorId } from "./castle";
import { castleFurniture } from "./castleFurniture";
import type { Prop } from "./layout";
import type { MonsterCamp } from "./spawns";

/**
 * Slottets vægge: kollisionen og de grå klodser, som zonen kan gås igennem med, før Blender-modellen findes.
 * Alt kommer af layoutet i castle.ts (rum og døre er sandheden); intet her er tegnet i hånden.
 *
 * Hvert rums fire sider bliver til mure. Murene mellem to rum ligger oven i hinanden, så siderne samles pr. linje
 * (samme akse og koordinat) til sammenhængende stykker, og dørene skæres ud som åbninger med en overligger.
 * Døre mod "uden for" (porten) og skjulte døre lukkes af en blok, så man ikke kan gå igennem.
 */
const T = 1.2;
/** Højden under overliggeren. */
const DOOR_H = 3.6;
/** Loftpladens tykkelse (kun kælderen har loft). */
const ROOF = 0.5;

type Interval = [number, number];

/** Slår overlappende eller rørende intervaller sammen. */
function union(list: Interval[]): Interval[] {
  const sorted = [...list].sort((a, b) => a[0] - b[0]);
  const out: Interval[] = [];
  for (const [a, b] of sorted) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1e-6) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

const closed = (d: CastleDoor) => d.b === null || d.kind === "secret" || d.kind === "gate";

export function generateCastleLayout(floorId: CastleFloorId): Prop[] {
  const floor = CASTLE_FLOORS[floorId];
  const H = floor.ceiling;
  const lines = new Map<string, { axis: "x" | "z"; at: number; spans: Interval[] }>();
  const add = (axis: "x" | "z", at: number, a: number, b: number) => {
    const key = `${axis}:${at}`;
    const line = lines.get(key) ?? { axis, at, spans: [] };
    line.spans.push([a, b]);
    lines.set(key, line);
  };
  for (const r of floor.rooms) {
    add("x", r.z0, r.x0, r.x1);
    add("x", r.z1, r.x0, r.x1);
    add("z", r.x0, r.z0, r.z1);
    add("z", r.x1, r.z0, r.z1);
  }

  const props: Prop[] = [];
  const piece = (axis: "x" | "z", at: number, from: number, to: number, y: number, h: number, part: string, thick = T) => {
    if (to - from < 0.05 || h < 0.05) return;
    const mid = (from + to) / 2;
    const len = to - from;
    props.push({
      kind: "block",
      x: axis === "x" ? mid : at,
      y,
      z: axis === "x" ? at : mid,
      rotY: 0,
      sx: axis === "x" ? len : thick,
      sy: h,
      sz: axis === "x" ? thick : len,
      part,
    });
  };

  for (const line of lines.values()) {
    const doors = floor.doors.filter((d) => d.axis === line.axis && d.at === line.at).sort((a, b) => a.from - b.from);
    for (const [a, b] of union(line.spans)) {
      // Murene stikker T/2 ud i enderne, så hjørner lukker.
      let cursor = a - T / 2;
      for (const d of doors) {
        if (d.to <= a || d.from >= b) continue;
        piece(line.axis, line.at, cursor, d.from, 0, H, "wall");
        piece(line.axis, line.at, d.from, d.to, DOOR_H, H - DOOR_H, "lintel");
        if (closed(d)) piece(line.axis, line.at, d.from, d.to, 0, DOOR_H, d.kind === "secret" ? "secret_door" : "portcullis", 0.4);
        cursor = d.to;
      }
      piece(line.axis, line.at, cursor, b + T / 2, 0, H, "wall");
    }
  }

  // Fakler midt på rummenes lange mure (indersiden), medmindre en dør sidder der.
  const gapAt = (axis: "x" | "z", at: number, pos: number) => floor.doors.some((d) => d.axis === axis && d.at === at && pos > d.from - 1 && pos < d.to + 1);
  for (const r of floor.rooms) {
    if (r.kind === "cell" || r.kind === "courtyard") continue;
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    if (w >= d) {
      if (!gapAt("x", r.z1, cx)) props.push({ kind: "torch", x: cx, y: 0, z: r.z1 - T / 2, rotY: Math.PI, lit: true, mount: "wall" });
      if (!gapAt("x", r.z0, cx)) props.push({ kind: "torch", x: cx, y: 0, z: r.z0 + T / 2, rotY: 0, lit: true, mount: "wall" });
    } else {
      if (!gapAt("z", r.x1, cz)) props.push({ kind: "torch", x: r.x1 - T / 2, y: 0, z: cz, rotY: -Math.PI / 2, lit: true, mount: "wall" });
      if (!gapAt("z", r.x0, cz)) props.push({ kind: "torch", x: r.x0 + T / 2, y: 0, z: cz, rotY: Math.PI / 2, lit: true, mount: "wall" });
    }
  }
  // Loftet: en plade over hvert rum (oven på murene), så kameraets kugle støder imod og bliver i rummet.
  // Den ligger over figurernes højde, så den hverken spærrer vejfindingen eller bevægelsen.
  if (floor.roof) {
    for (const r of floor.rooms) {
      props.push({ kind: "block", x: (r.x0 + r.x1) / 2, y: H, z: (r.z0 + r.z1) / 2, rotY: 0, sx: r.x1 - r.x0 + T, sy: ROOF, sz: r.z1 - r.z0 + T, part: "ceiling" });
    }
  }
  // Inventar og trapper (castleFurniture.ts), så kollisionen også dækker dem.
  return [...props, ...castleFurniture(floorId)];
}

/** Slottets gulve er flade (ét niveau pr. zone). */
export const castleHeight = (): number => 0;

/**
 * Kloakrenden i fangekælderen: en sænket rende midt i Kloakken (x -38 til -4, z -52 til -38), som man kan gå
 * nede i. Bunden er 2 m bred og DUNGEON_CHANNEL.depth dyb, med 2 m skråning på hver side og i enderne. Knækkene
 * ligger på terrænets 2 m-gitter (zonen er 160 m med 80 celler), så højdefeltet i fysikken og funktionen er ens.
 */
export const DUNGEON_CHANNEL = { x0: -36, x1: -6, z0: -48, z1: -42, depth: 0.3 } as const;

export function dungeonHeight(x: number, z: number): number {
  const c = DUNGEON_CHANNEL;
  if (x <= c.x0 || x >= c.x1 || z <= c.z0 || z >= c.z1) return 0;
  // Andel af dybden langs hver akse: 0 ved kanten, 1 på bunden (2 m inde).
  const fx = Math.min(1, (x - c.x0) / 2, (c.x1 - x) / 2);
  const fz = Math.min(1, (z - c.z0) / 2, (c.z1 - z) / 2);
  return -c.depth * Math.min(fx, fz);
}

/**
 * Fangekælderens fjender (niveau 20-25, 6.98). Niveauet stiger fra Kældertrappen mod Slægtens krypt: hoffets kælder
 * (20-23), bag Den sorte jerndør Den gamle slægts dyb (24-25) og Stamfaderen. Celle N4 er tom: der sidder Ebbe.
 */
export const DUNGEON_CAMPS: readonly MonsterCamp[] = [
  // Vagtstuen og Fangevogterens kammer (20). Lejren står et stykke fra trappens fod, så man ikke angribes ved ankomsten.
  { id: "vagtstuen", x: -40.5, z: -24, radius: 1, monsters: ["jailer_grunt", "jailer_grunt"] },
  { id: "fangevogterens_kammer", x: -48, z: -9, radius: 3, monsters: ["jailer_grunt", "chain_hound", "chain_hound"] },
  // Fangegangen og cellerne (20-21): vagter med hunde i gangen, glemte fanger i cellerne.
  { id: "fangegangen_oest", x: -20, z: -25, radius: 1.5, monsters: ["chain_hound", "chain_hound"] },
  { id: "fangegangen_vest", x: 12, z: -25, radius: 1.5, monsters: ["jailer_grunt", "jailer_grunt"] },
  { id: "celle_s1", x: -28, z: -34, radius: 1, monsters: ["forgotten_prisoner"] },
  { id: "celle_s3", x: -12, z: -34, radius: 1, monsters: ["forgotten_prisoner"] },
  { id: "celle_s5", x: 4, z: -34, radius: 1, monsters: ["forgotten_prisoner"] },
  { id: "celle_n1", x: -28, z: -16, radius: 1, monsters: ["forgotten_prisoner"] },
  { id: "celle_n3", x: -12, z: -16, radius: 1, monsters: ["forgotten_prisoner"] },
  { id: "celle_n6", x: 12, z: -16, radius: 1, monsters: ["forgotten_prisoner"] },
  // Vinkælderen og Kloakken (21-22): rottesværme; en kan være Rottekongen.
  { id: "vinkaelderen", x: -44, z: -47, radius: 1.5, monsters: ["sewer_rat", "sewer_rat", "sewer_rat"] },
  { id: "kloakken_oest", x: -28, z: -45, radius: 3, monsters: ["sewer_rat", "sewer_rat", "sewer_rat", "sewer_rat", "sewer_rat"] },
  { id: "kloakken_vest", x: -12, z: -45, radius: 3, monsters: ["sewer_rat", "sewer_rat", "sewer_rat", "sewer_rat"] },
  // Blodkælderen (22): blodtappere ved karrene og igler i blodet.
  { id: "blodkaelderen", x: 27, z: -15, radius: 3, monsters: ["blood_tapper", "blood_tapper", "blood_leech", "blood_leech"] },
  // Torturkammeret (23): pinefogeder, Fangevogteren og Jomfruen foran sin jernjomfru.
  { id: "torturkammeret", x: 48, z: -20, radius: 2, monsters: ["tormentor", "tormentor"] },
  { id: "fangevogteren", x: 54, z: -25, radius: 0.5, monsters: ["the_warden"] },
  { id: "jomfruen", x: 55, z: -32, radius: 0.3, monsters: ["iron_maiden"] },
  // Dissektionsstuen og Renfields hospital (23).
  { id: "dissektionsstuen", x: 36, z: 5, radius: 1.5, monsters: ["stitched_horror", "stitched_horror"] },
  { id: "hospitalet", x: 53, z: 2, radius: 2.5, monsters: ["madman", "madman", "madman", "madman"] },
  // Bag Den sorte jerndør: Ossuariet (24), Katakombegangen (24) og Slægtens krypt (25).
  { id: "ossuariet", x: 45, z: 20, radius: 4, monsters: ["bone_warden", "bone_warden", "bone_warden"] },
  { id: "knoglekoret", x: 55, z: 28, radius: 2, monsters: ["bone_choir", "bone_choir"] },
  { id: "benhusets_vogter", x: 45, z: 28, radius: 0.5, monsters: ["ossuary_colossus"] },
  { id: "katakombegangen", x: 19, z: 20, radius: 1.5, monsters: ["ghoul", "ghoul", "ghoul"] },
  { id: "renfield", x: 26, z: 20, radius: 0.3, monsters: ["renfield_thrall"] },
  { id: "slaegtens_krypt_oest", x: -9, z: 20, radius: 0.5, monsters: ["kin_knight"] },
  { id: "slaegtens_krypt_vest", x: 5, z: 20, radius: 0.5, monsters: ["kin_knight"] },
  { id: "stamfaderen", x: -2, z: 25, radius: 0.3, monsters: ["progenitor"] },
];

/** Zonens størrelse. */
export const CASTLE_ZONE_SIZE = CASTLE_SIZE;

/**
 * Stueetagens fjender (niveau 14-16, vampyrfortællingerne i rummene; se docs 6.68). Hver lejr ligger i et rum
 * (id = rummets navn), så fjenderne står, hvor stemningen er. Fangekælderen, førstesalen og andensalen får
 * deres egne, når de bliver zoner.
 */
export const CASTLE_CAMPS: readonly MonsterCamp[] = [
  { id: "vagtkasernen", x: 26, z: -68, radius: 4, monsters: ["vampire_thrall", "vampire_thrall"] },
  { id: "vaabenkammeret", x: -26, z: -68, radius: 4, monsters: ["vampire_thrall", "vampire_thrall"] },
  { id: "vestibulen", x: 0, z: -49, radius: 6, monsters: ["bat", "bat", "bat"] },
  { id: "trappehallen", x: 0, z: -29, radius: 6, monsters: ["gargoyle", "gargoyle"] },
  { id: "portraetgalleriet", x: 20, z: -29, radius: 3, monsters: ["spider", "spider"] },
  { id: "spejlsalen", x: -20, z: -29, radius: 3, monsters: ["vampire_bride", "vampire_bride"] },
  { id: "gildesalen", x: -1, z: -3, radius: 10, monsters: ["vampire_guard", "vampire_guard", "vampire_alchemist", "vampire_thrall"] },
  { id: "biblioteket", x: 42, z: -20, radius: 6, monsters: ["vampire_librarian", "vampire_thrall", "vampire_thrall"] },
  { id: "det_forbudte_bibliotek", x: 64, z: -20, radius: 3, monsters: ["spider", "spider_weaver"] },
  { id: "koekkenet", x: -42, z: -20, radius: 7, monsters: ["vampire_thrall", "vampire_thrall", "vampire_thrall"] },
  { id: "spisekammeret", x: -48, z: 3, radius: 3, monsters: ["spider", "spider_weaver"] },
  { id: "tjenerkvarteret", x: -48, z: 16, radius: 3, monsters: ["vampire_thrall", "vampire_thrall"] },
  { id: "nordgangen", x: 0, z: 18, radius: 6, monsters: ["bat", "bat", "bat", "giant_bat"] },
  { id: "sakristiet", x: 36, z: 5, radius: 3, monsters: ["vampire_alchemist"] },
  { id: "slotskapellet", x: 45, z: 31, radius: 4, monsters: ["vampire_guard", "vampire_bride", "vampire_bride"] },
  { id: "den_doede_have", x: 0, z: 40, radius: 10, monsters: ["werewolf", "werewolf", "werewolf"] },
  { id: "orangeriet", x: -42, z: 35, radius: 6, monsters: ["spider", "spider", "spider_weaver"] },
  { id: "mausoleet", x: 0, z: 65, radius: 3, monsters: ["gargoyle", "gargoyle"] },
];
