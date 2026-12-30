import { hash2 } from "../world/random";
import { VALLEY_TILE, northEast, valleyTile } from "../world/valley";
import { addMaterial, type MaterialId, type Pouch } from "./materials";
import { gripLevel, type CraftProgress } from "./progress";

/** Minedriftens regler (6.161): årerne i Dalens klipper og arbejdet i dem. */
export interface Rock {
  key: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  /** Malmen i klippen, hvis der løber en åre. Årerne ligger ens for alle, men tømmes for hver spiller for sig. */
  ore: MaterialId | null;
}

const VEIN_CHANCE = 0.42;
/** Så tæt på (m) skal man stå for at banke på en klippe, ud over dens egen størrelse. */
export const ROCK_REACH = 2.6;
/** Så langt (m) kan klangen fortælle om en åre. */
export const LISTEN_RANGE = 64;
/** En tømt åre er klar igen efter så lang tid (ms): der skal nyt frem under muldet. */
export const VEIN_REST_MS = 40 * 60_000;

/** Fagniveauet, hvor hver malm er på niveau, og hvor man tidligst får hul på den. */
export const ORE_LEVEL: Partial<Record<MaterialId, number>> = { coal: 1, copper: 1, bog_iron: 3, iron: 8, silver: 12 };
export const oreNeeds = (ore: MaterialId): number => Math.max(1, (ORE_LEVEL[ore] ?? 1) - 4);

function oreAt(x: number, z: number, a: number, b: number): MaterialId | null {
  if (hash2(a, b, 9101) >= VEIN_CHANCE) return null;
  const pick = hash2(a, b, 9102);
  const ne = northEast(x, z);
  if (pick < 0.27) return "coal";
  if (ne > 1300) return pick < 0.76 ? "iron" : "silver";
  if (ne > 800) return pick < 0.45 ? "copper" : pick < 0.72 ? "bog_iron" : "iron";
  return pick < 0.68 ? "copper" : "bog_iron";
}

const tiles = new Map<string, Rock[]>();
/** Klipperne i et felt. De sidst brugte felter huskes. */
function rocksIn(tx: number, tz: number): Rock[] {
  const id = `${tx},${tz}`;
  let rocks = tiles.get(id);
  if (rocks) tiles.delete(id);
  else {
    rocks = valleyTile(tx, tz).flatMap((p): Rock[] => {
      if (p.kind !== "rock" || p.scale < 0.55) return [];
      const [a, b] = [Math.round(p.x * 10), Math.round(p.z * 10)];
      return [{ key: `${a},${b}`, x: p.x, y: p.y, z: p.z, scale: p.scale, ore: oreAt(p.x, p.z, a, b) }];
    });
    if (tiles.size > 160) tiles.delete(tiles.keys().next().value!);
  }
  tiles.set(id, rocks);
  return rocks;
}

/** Klipperne i feltet, man står i, og dem omkring. */
export function rocksAround(p: { x: number; z: number }): Rock[] {
  const [tx, tz] = [Math.floor(p.x / VALLEY_TILE), Math.floor(p.z / VALLEY_TILE)];
  const out: Rock[] = [];
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...rocksIn(tx + i, tz + j));
  return out;
}

const away = (r: Rock, p: { x: number; z: number }) => Math.hypot(r.x - p.x, r.z - p.z);

/** Klippen, man står ved. */
export function rockInReach(p: { x: number; z: number }, slack = 0): Rock | null {
  let best: Rock | null = null;
  let least = Infinity;
  for (const r of rocksAround(p)) {
    const d = away(r, p) - r.scale;
    if (d < ROCK_REACH + slack && d < least) [best, least] = [r, d];
  }
  return best;
}

/** Den nærmeste åre, der er noget i, inden for hørevidde. */
export function nearestVein(p: { x: number; z: number }, open: (r: Rock) => boolean): { rock: Rock; distance: number } | null {
  let best: { rock: Rock; distance: number } | null = null;
  for (const rock of rocksAround(p)) {
    const distance = away(rock, p);
    if (rock.ore && distance <= (best?.distance ?? LISTEN_RANGE) && open(rock)) best = { rock, distance };
  }
  return best;
}

export const MINE_EFFORT = 8;
export const MINE_LAYERS = 6;

export const MINE_ACTS = {
  dig: { grip: "dig", name: "Hug", text: "Følg åren ind til næste lag." },
  split: { grip: "split", name: "Kløv", text: "Tag laget forsigtigt. Mindre malm, men krystaller overlever." },
  shore: { grip: "shore", name: "Afstiv", text: "Støt loftet, så det holder længere." },
  listen: { grip: "listen", name: "Lyt", text: "Hør, hvor hårdt næste lag tager på loftet, og hvor åren er tykkest." },
} as const;
export type MineAct = keyof typeof MINE_ACTS;
export const isMineAct = (v: unknown): v is MineAct => typeof v === "string" && Object.hasOwn(MINE_ACTS, v);

export interface MineWork {
  key: string;
  ore: MaterialId;
  layer: number;
  effort: number;
  /** Loftet: 100 er fast fjeld, og ved 0 styrter det ned. */
  roof: number;
  /** Så meget tager næste lag på loftet. */
  strain: number;
  /** Har man lyttet til næste lag? */
  heard: boolean;
  haul: Pouch;
  collapsed: boolean;
}

const strainAt = (layer: number, random: () => number) => Math.round(9 + layer * 3.5 + random() * 24);

export const startMining = (rock: Rock & { ore: MaterialId }, random: () => number): MineWork => ({
  key: rock.key, ore: rock.ore, layer: 0, effort: MINE_EFFORT, roof: 70, strain: strainAt(0, random), heard: false, haul: {}, collapsed: false,
});

/** Tegnet på, hvor farligt næste lag er. Uden at lytte kan man tage fejl, og mindre jo mere øvet man er. */
export function roofSign(w: MineWork, p: CraftProgress, random: () => number): string {
  const doubt = w.heard ? 0 : 24 - 4 * gripLevel(p.grips.listen);
  const guess = w.strain + (random() - 0.5) * 2 * doubt;
  if (guess >= w.roof) return "Det knager i fjeldet lige over dig.";
  return guess > 30 ? "Små sten løsner sig og triller ned." : guess > 18 ? "Der drysser fint støv ned." : "Fjeldet står fast.";
}

export function mineStep(w: MineWork, act: MineAct, p: CraftProgress, random: () => number): string {
  const skill = gripLevel(p.grips[MINE_ACTS[act].grip]) - 1;
  w.effort--;
  if (act === "listen") {
    w.heard = true;
    return `Du lægger øret til. Næste lag tager ${w.strain} af loftets ${Math.round(w.roof)}.`;
  }
  if (act === "shore") {
    w.roof = Math.min(100, w.roof + 26 + 4 * skill);
    return "Du kiler sten ind under loftet.";
  }
  w.roof -= act === "split" ? w.strain * 0.75 : w.strain * (1 - 0.04 * skill);
  w.layer++;
  if (w.roof <= 0) {
    w.collapsed = true;
    for (const id of Object.keys(w.haul) as MaterialId[]) {
      const kept = Math.floor(w.haul[id]! / 2);
      if (kept > 0) w.haul[id] = kept;
      else delete w.haul[id];
    }
    return "Loftet giver efter! Du når ud, men det halve ligger begravet.";
  }
  const rich = w.ore === "coal" ? 2 : 1;
  let say: string;
  if (act === "dig") {
    const n = rich * (1 + (w.heard ? 1 : 0) + (w.layer >= 3 ? 1 : 0)) + (random() < 0.1 * skill ? 1 : 0);
    addMaterial(w.haul, w.ore, n);
    if (random() < 0.3) addMaterial(w.haul, "stone", 1);
    say = w.heard ? "Du rammer åren, hvor den er tykkest." : "Et godt stykke af åren slipper.";
  } else {
    if (random() < 0.6) addMaterial(w.haul, w.ore, rich);
    const gem: MaterialId = w.layer >= 4 && random() < 0.5 ? "garnet" : "quartz";
    if (random() < 0.24 + 0.06 * skill + 0.04 * w.layer) {
      addMaterial(w.haul, gem, 1);
      say = gem === "garnet" ? "En mørkerød granat sidder hel i stenen!" : "En klar krystal slipper hel ud.";
    } else say = "Stenen åbner sig pænt, men der er ingen krystal i den.";
  }
  w.strain = strainAt(w.layer, random);
  w.heard = false;
  return say;
}

export const mineDone = (w: MineWork): boolean => w.collapsed || w.effort <= 0 || w.layer >= MINE_LAYERS;
