import { FORT, FORT_GATES, FORT_HOUSES, HOUSE_DOOR, houseDoor, type FortHouse } from "./fort";
import { orcSite } from "./orcs";
import { BANK_DOOR_Z, BANK_HOUSE } from "./bankHouse";
import { BUILDINGS } from "./floddal";
import { buildingPlace } from "./valley";
import { CATACOMBS_DOORWAY } from "./catacombs";
import type { ZoneId } from "./zones";

/**
 * Døre, der kan åbnes og lukkes (6.155). En lukket dør er en mur for alle: figurer, pile, blikke og monstrenes
 * vejfinding. Kun spillere åbner dem. Døren er åben for hele zonen, indtil nogen lukker den, eller den selv falder i.
 *
 * En dør med nøgle er låst udefra; indefra kan den altid åbnes, så ingen bliver låst inde.
 */
export interface DoorDef {
  id: string;
  name: string;
  zone: ZoneId;
  x: number;
  z: number;
  /** Ydersiden vender mod lokal +z. */
  rotY: number;
  width: number;
  height: number;
  /** Dørblade: ét eller to. */
  leaves: 1 | 2;
  /** Udseendet: et fæstningsværk af stammer med jern, en almindelig bræddedør, eller bankens egetræsdør med messing. */
  look: "gate" | "boards" | "bank";
  /** Nøglen (genstandens id), der skal til udefra. */
  key?: string;
  /** Hvem der har nøglen: vises, når man prøver den låste dør. */
  hint?: string;
}

/** Dørbladets tykkelse (m). */
export const DOOR_THICK = 0.3;
/** Så tæt på døren (m fra dens bredde) kan man bruge den. */
export const DOOR_RANGE = 2.6;
/** Døren falder i, når den har stået åben så længe (s), og ingen står i den. */
export const DOOR_CLOSE_SECONDS = 60;

const fortGate = (id: keyof typeof FORT_GATES, name: string, key: string, hint: string): DoorDef => {
  const g = FORT_GATES[id];
  return { id: `fort_${id}`, name, zone: "valley", x: FORT.x + g.dx, z: FORT.z + g.dz, rotY: Math.PI, width: g.width, height: g.height, leaves: 2, look: "gate", key, hint };
};
const HOUSE_NAMES: Record<FortHouse["id"], string> = { barakken: "Barakkens dør", smedjen: "Smedjens dør", sejdhuset: "Sejdhusets dør" };
/**
 * Dørene i krypten under klosteret: nøglen til hver dør findes i rummet før den. `facing` er den side, man kommer fra,
 * når man er på vej ind (ydersiden).
 */
const cryptDoor = (id: string, name: string, x: number, z: number, facing: "syd" | "oest" | "vest", key?: string, hint?: string): DoorDef => ({
  id: `catacombs_${id}`, name, zone: "catacombs", x, z, rotY: { syd: Math.PI, oest: -Math.PI / 2, vest: Math.PI / 2 }[facing], width: CATACOMBS_DOORWAY, height: 3.9, leaves: 2, look: "bank", ...(key && { key }), ...(hint && { hint }),
});
const CRYPT_DOORS: readonly DoorDef[] = [
  cryptDoor("trappe", "Døren til trappen", 0, -68, "syd", "catacomb_page", "De lydløse brødre i forkammeret gemmer på den."),
  cryptDoor("nischer", "Nischegangenes dør", 16, -45, "oest", "listener_stone", "En af de lyttende under stenkredsen har den."),
  cryptDoor("benhus", "Benhusets dør", 60, -45, "oest", "name_rubbing", "De navnløse i gangene bærer, hvad der er tilbage af deres navne."),
  cryptDoor("bodskaelder", "Bodskælderens dør", 42, -20, "syd", "name_rubbing", "De navnløse i gangene bærer, hvad der er tilbage af deres navne."),
  cryptDoor("navn_al", "Den første navnedør", 0, -32, "syd", "name_al", "Benskriveren i Benhuset har skrevet det ned."),
  cryptDoor("navn_de", "Den anden navnedør", 0, -18, "syd", "name_de", "Kældermesteren i Bodskælderen har låst det inde."),
  cryptDoor("skriver", "Skriverens dør", -22, 3, "vest"),
  cryptDoor("navn_mar", "Den tredje navnedør", -45, 16, "syd", "name_mar", "Den sidste skriver slipper det ikke frivilligt."),
  cryptDoor("gravhoej", "Gravhøjens dør", -27, 44, "oest", "hird_seal", "Kongens hird bærer seglet."),
];
const camp = orcSite("fortroppen");
const bank = (): DoorDef => {
  const p = buildingPlace(BUILDINGS.find((b) => b.kind === "bank")!);
  return { id: "floddal_bank", name: "Bankens dør", zone: "valley", x: p.x + Math.sin(p.rotY) * BANK_DOOR_Z, z: p.z + Math.cos(p.rotY) * BANK_DOOR_Z, rotY: p.rotY, ...BANK_HOUSE.door, leaves: 2, look: "bank" };
};

export const DOORS: Readonly<Record<string, DoorDef>> = Object.fromEntries(
  [
    bank(),
    { id: "fortroppen_port", name: "Fortroppens port", zone: "valley", x: camp.x, z: camp.z - 16.4, rotY: Math.PI, width: 3.4, height: 2.7, leaves: 2, look: "gate" } satisfies DoorDef,
    fortGate("main", "Jernborgens hovedport", "fort_gate_key", "Vorgul Halvkæbe i fortroppens lejr bærer den."),
    fortGate("smith", "Smedens port", "fort_smith_key", "Drugga Essemester i smedjen passer på den."),
    fortGate("jaw", "Kæbeporten", "fort_jaw_key", "Gammelmor Skygga i sejdhuset slipper den ikke frivilligt."),
    ...FORT_HOUSES.map((h): DoorDef => {
      const d = houseDoor(h);
      return { id: `fort_${h.id}`, name: HOUSE_NAMES[h.id], zone: "valley", x: FORT.x + d.dx, z: FORT.z + d.dz, rotY: d.rotY, width: HOUSE_DOOR.width, height: HOUSE_DOOR.height, leaves: 1, look: "boards" };
    }),
    ...CRYPT_DOORS,
  ].map((d): [string, DoorDef] => [d.id, d]),
);

const byZone = new Map<ZoneId, readonly DoorDef[]>();
export function doorsIn(zone: ZoneId): readonly DoorDef[] {
  let list = byZone.get(zone);
  if (!list) byZone.set(zone, (list = Object.values(DOORS).filter((d) => d.zone === zone)));
  return list;
}

type Spot = { x: number; z: number };
/** Punktet i dørens eget system: `a` langs døren, `b` ud fra dens yderside. */
export function doorLocal(d: DoorDef, p: Spot): { a: number; b: number } {
  const [c, s] = [Math.cos(d.rotY), Math.sin(d.rotY)];
  const [dx, dz] = [p.x - d.x, p.z - d.z];
  return { a: c * dx - s * dz, b: s * dx + c * dz };
}
/** Afstand (m) fra et punkt til døren. */
export function doorDistance(d: DoorDef, p: Spot): number {
  const { a, b } = doorLocal(d, p);
  return Math.hypot(Math.max(0, Math.abs(a) - d.width / 2), b);
}
export const doorOutside = (d: DoorDef, p: Spot) => doorLocal(d, p).b > 0;
/** Den nærmeste dør inden for rækkevidde. */
export function nearestDoor(zone: ZoneId, p: Spot, tolerance = 0): DoorDef | undefined {
  let best: DoorDef | undefined;
  let range = DOOR_RANGE + tolerance;
  for (const d of doorsIn(zone)) {
    const at = doorDistance(d, p);
    if (at < range) [best, range] = [d, at];
  }
  return best;
}
/** Står der nogen, hvor dørbladet skal være? */
export const inDoorway = (d: DoorDef, p: Spot, room = 0.9) => {
  const { a, b } = doorLocal(d, p);
  return Math.abs(a) < d.width / 2 + 0.5 && Math.abs(b) < room;
};

/** De åbne døre sendes som én tekst i zonens tilstand. */
export const encodeDoors = (open: Iterable<string>) => [...open].sort().join(",");
export const decodeDoors = (text: string): ReadonlySet<string> => new Set(text ? text.split(",") : []);
