/**
 * Vampyrfyrstens slot: FØRSTE LAYOUT (designet står i docs/design/05-verden-og-indhold.md, afsnit 6.66).
 *
 * Slottet er fire zoner (én pr. niveau), fordi en zone kun har ét gulv pr. punkt (højdefelt, se `cryptHeight`).
 * Alle fire er CASTLE_SIZE m i kvadrat og centreret om origo, og trapperne har samme grundflade på begge
 * niveauer, så man står det rigtige sted, når man skifter zone. Layoutet er kun rum, døre og trapper: det er
 * sandheden, som Blender-scripts (senere) og kollisionen (senere) bygger ud fra, så modellen altid passer.
 * Slottet er endnu IKKE tilsluttet zoneregistret (`ZONE_IDS`): ingen kan nå det i spillet.
 *
 * Koordinater som i krypten: x mod vest (øst er -x), z mod nord. Planen tegnes med nord opad og øst til højre
 * (`pnpm --filter @onlinerpg/client castle-plan`).
 *
 *   Indgangen (porten fra Askeheden) ligger i syd, midt på stueetagen: (0, -58).
 */
export const CASTLE_SIZE = 120;
/** Fjendernes niveau i slottet (spillere når højst MAX_LEVEL 20) og bossens niveau (over spillernes maksimum). */
export const CASTLE_LEVELS = { min: 12, max: 20, boss: 25 } as const;
export type CastleFloorId = "dungeon" | "ground" | "first" | "second";
export const CASTLE_FLOOR_IDS: readonly CastleFloorId[] = ["dungeon", "ground", "first", "second"];

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export type RoomKind = "hall" | "corridor" | "cell" | "chamber" | "workshop" | "stair" | "secret";

export interface CastleRoom extends Rect {
  id: string;
  name: string;
  kind: RoomKind;
  /** Hvad rummet er til (design, ikke kode). */
  note: string;
  /** Blender-fløjen rummet hører til (én fil pr. fløj senere); rum i samme fløj kan deles om en fil. */
  wing: string;
  /** Rummet har dobbelt loftshøjde og åbent ind mod etagen over (kun Gildesalen, Hellige hal). */
  doubleHeight?: boolean;
}

export type DoorKind = "open" | "door" | "gate" | "secret" | "stair";

/** En åbning i den fælles væg mellem to rum. `axis` er væggens retning: "x" = væggen løber langs x (z er fast). */
export interface CastleDoor {
  a: string;
  /** Rummet på den anden side. `null` = ud af slottet (porten). */
  b: string | null;
  axis: "x" | "z";
  /** Væggens faste koordinat (z når axis er "x", ellers x). */
  at: number;
  /** Åbningen langs væggen. */
  from: number;
  to: number;
  kind: DoorKind;
  /** Kort beskrivelse (fx hvad der skal til for at åbne den). */
  note?: string;
}

export interface CastleFloor {
  id: CastleFloorId;
  name: string;
  /** 0 = stueetagen; -1 er kælderen. */
  level: number;
  /** Loftshøjde i meter (gulv til loft). */
  ceiling: number;
  /** Fjendernes niveau på etagen (de fire etager dækker CASTLE_LEVELS.min til .max; bossen er CASTLE_LEVELS.boss). */
  levelRange: readonly [number, number];
  rooms: readonly CastleRoom[];
  doors: readonly CastleDoor[];
  /** Åbne arealer (fx over Gildesalen): ingen gulv, men rækværk; bruges af modellen og af planen. */
  voids: readonly (Rect & { note: string })[];
}

/** En trappe mellem to niveauer. Grundfladen er den samme på begge. */
export interface CastleStair {
  id: string;
  name: string;
  from: CastleFloorId;
  to: CastleFloorId;
  /** Grundflade (må ligge inde i et rum på begge etager). */
  rect: Rect;
  roomFrom: string;
  roomTo: string;
  note: string;
}

const room = (id: string, name: string, kind: RoomKind, wing: string, x0: number, z0: number, x1: number, z1: number, note: string, doubleHeight = false): CastleRoom =>
  ({ id, name, kind, wing, x0, z0, x1, z1, note, ...(doubleHeight ? { doubleHeight } : {}) });
const doorX = (a: string, b: string | null, z: number, from: number, to: number, kind: DoorKind = "door", note?: string): CastleDoor =>
  ({ a, b, axis: "x", at: z, from, to, kind, ...(note ? { note } : {}) });
const doorZ = (a: string, b: string | null, x: number, from: number, to: number, kind: DoorKind = "door", note?: string): CastleDoor =>
  ({ a, b, axis: "z", at: x, from, to, kind, ...(note ? { note } : {}) });

// --- Fangekælderen (niveau -1) ---------------------------------------------------------------------------------
const CELL_XS = [-32, -24, -16, -8, 0, 8, 16] as const;
const cells = (side: "s" | "n"): CastleRoom[] =>
  CELL_XS.slice(0, -1).map((x0, i) => {
    const [z0, z1] = side === "s" ? [-38, -28] : [-22, -12];
    return room(`dungeon_cell_${side}${i + 1}`, `Celle ${side === "s" ? "S" : "N"}${i + 1}`, "cell", "dungeon_cells", x0, z0, CELL_XS[i + 1]!, z1, "Fangecelle med gitterdør; ét til to fanger eller en vagt.");
  });
const cellDoors = (side: "s" | "n"): CastleDoor[] =>
  CELL_XS.slice(0, -1).map((x0, i) => doorX(`dungeon_cell_${side}${i + 1}`, "dungeon_corridor", side === "s" ? -28 : -22, x0 + 2.5, x0 + 5.5, "door", "Gitterdør"));

const DUNGEON: CastleFloor = {
  id: "dungeon",
  name: "Fangekælderen",
  level: -1,
  ceiling: 5,
  levelRange: [12, 14],
  rooms: [
    room("dungeon_guard", "Vagtstuen", "chamber", "dungeon_core", -58, -34, -38, -18, "Hvor Kældertrappen kommer ned. Fangevogtere, nøglering og et bord med terninger."),
    room("dungeon_corridor", "Fangegangen", "corridor", "dungeon_core", -38, -28, 38, -22, "Hovedgangen med celler på begge sider; fakler og trækket fra dybet."),
    ...cells("s"),
    ...cells("n"),
    room("dungeon_blood", "Blodkælderen", "chamber", "dungeon_core", 18, -22, 36, -8, "FORSLAG (din liste sluttede med 'og'): fyrstens blodlager i tønder og krukker. Kan byttes ud."),
    room("dungeon_torture", "Torturkammeret", "hall", "dungeon_torture", 38, -36, 58, -12, "Stor stenhal med pinebænke, jernjomfru og et blodigt gulv; her står Fangevogteren (elite)."),
  ],
  doors: [
    doorZ("dungeon_guard", "dungeon_corridor", -38, -27, -23, "open"),
    ...cellDoors("s"),
    ...cellDoors("n"),
    doorX("dungeon_blood", "dungeon_corridor", -22, 26, 30, "door"),
    doorZ("dungeon_corridor", "dungeon_torture", 38, -27, -23, "door", "Tung jerndør; Fangevogteren har nøglen til Kældertrappens lås, hvis den låses (valgfrit)."),
  ],
  voids: [],
};

// --- Stueetagen (niveau 0) -------------------------------------------------------------------------------------
const GROUND: CastleFloor = {
  id: "ground",
  name: "Stueetagen",
  level: 0,
  ceiling: 7,
  levelRange: [14, 16],
  rooms: [
    room("ground_vestibule", "Vestibulen", "hall", "ground_core", -16, -58, 16, -40, "Slottets indgang: marmorgulv, statuer af fyrstens forfædre og to vagter. Her kommer man ind fra Askeheden."),
    room("ground_stairhall", "Trappehallen", "hall", "ground_core", -12, -40, 12, -18, "Hovedtrappen op til førstesalen midt i rummet."),
    room("ground_banquet", "Gildesalen", "hall", "ground_core", -28, -18, 28, 14, "Dobbelt loftshøjde med balkon; lange borde, stearinlys og en skare af spøgelsesgæster.", true),
    room("ground_library", "Biblioteket", "hall", "ground_west", 28, -36, 56, -4, "Vestfløjen: høje reoler, læsepulte og forbudte bøger. Her kan en bibliotekar (elite) vogte en nøgle."),
    room("ground_kitchen", "Køkkenet", "workshop", "ground_east", -56, -36, -28, -4, "Østfløjen: ildsteder, slagtebænke og Kældertrappen ned til fangekælderen."),
    room("ground_larder", "Spisekammeret", "chamber", "ground_east", -56, -4, -40, 10, "Lille kammer til kødkroge og vintønder; en skjult skat eller et bytte."),
  ],
  doors: [
    doorX("ground_vestibule", null, -58, -3, 3, "gate", "Slottets port mod Askeheden (zoneskift)"),
    doorX("ground_vestibule", "ground_stairhall", -40, -3, 3, "open"),
    doorX("ground_stairhall", "ground_banquet", -18, -4, 4, "door", "Dobbeltdør ind i Gildesalen"),
    doorZ("ground_banquet", "ground_library", 28, -14, -8, "door"),
    doorZ("ground_banquet", "ground_kitchen", -28, -14, -8, "door"),
    doorX("ground_kitchen", "ground_larder", -4, -50, -46, "door"),
  ],
  voids: [],
};

// --- Førstesalen (niveau 1) ------------------------------------------------------------------------------------
const FIRST: CastleFloor = {
  id: "first",
  name: "Førstesalen",
  level: 1,
  ceiling: 6,
  levelRange: [16, 18],
  rooms: [
    room("first_landing", "Afsatsen", "hall", "first_core", -12, -40, 12, -18, "Hovedtrappen kommer op her; udsigt ned over Trappehallen."),
    room("first_gallery", "Galleriet", "corridor", "first_core", -56, -18, 56, -10, "Lang balkon langs Gildesalens sydvæg med rækværk ud mod åbningen; forbinder alle fløje."),
    room("first_salon", "Opholdsstuen", "chamber", "first_east", -40, -10, -22, 14, "Østfløjen: lænestole, et pejseværelse og fyrstens trofæer."),
    room("first_lab", "Laboratoriet", "workshop", "first_east", -58, -10, -40, 14, "Retorter, blodpumper og buret; Den sorte trappe til andensalen står her. Her kan Blodalkymisten (elite) stå."),
    room("first_sleepway", "Sovegangen", "corridor", "first_west", 40, -10, 46, 16, "Gang med fire døre til sovekamrene."),
    room("first_bed1", "Sovekammer I", "chamber", "first_west", 28, -10, 40, 4, "Himmelseng og en kiste ved fodenden."),
    room("first_bed2", "Sovekammer II", "chamber", "first_west", 28, 4, 40, 16, "Himmelseng og to kister."),
    room("first_bed3", "Sovekammer III", "chamber", "first_west", 46, -10, 58, 4, "Kiste med lås; kan være en kistemimic (idé)."),
    room("first_bed4", "Sovekammer IV", "chamber", "first_west", 46, 4, 58, 16, "Fyrstens gæsteværelse med en kiste af jern."),
  ],
  doors: [
    doorX("first_landing", "first_gallery", -18, -4, 4, "open"),
    doorX("first_gallery", "first_salon", -10, -33, -29, "door"),
    doorZ("first_salon", "first_lab", -40, 0, 4, "door"),
    doorX("first_gallery", "first_sleepway", -10, 41, 45, "door"),
    doorZ("first_sleepway", "first_bed1", 40, -5, -1, "door"),
    doorZ("first_sleepway", "first_bed2", 40, 7, 11, "door"),
    doorZ("first_sleepway", "first_bed3", 46, -5, -1, "door"),
    doorZ("first_sleepway", "first_bed4", 46, 7, 11, "door"),
  ],
  voids: [{ x0: -20, z0: -10, x1: 20, z1: 12, note: "Åbent over Gildesalen (rækværk langs kanten)." }],
};

// --- Andensalen (niveau 2) -------------------------------------------------------------------------------------
const SECOND: CastleFloor = {
  id: "second",
  name: "Andensalen",
  level: 2,
  ceiling: 8,
  levelRange: [18, 20],
  rooms: [
    room("second_stairroom", "Trappekammeret", "chamber", "second_core", -58, -10, -40, 14, "Den sorte trappe kommer op her; ravne og blodlamper."),
    room("second_holy", "Den hellige hal", "hall", "second_core", -40, -12, 40, 12, "Lang kirkelignende hal: søjlerækker, glasmosaikker og et blodalter. Fyrstens vogtere (elite) går her.", true),
    room("second_throne", "Tronsalen (Vampyrfyrstens forkammer)", "hall", "second_throne", -16, 12, 16, 40, "Fyrstens forkammer med troner og lysekroner. Her kæmpes mod Vampyrfyrsten (boss, niveau 25)."),
    room("second_secret", "De hemmelige gemakker", "secret", "second_throne", -12, 40, 12, 56, "Fyrstens private rum bag tronen: seng, skrivebord og den juvelbesatte kiste."),
  ],
  doors: [
    doorZ("second_stairroom", "second_holy", -40, -1, 3, "door"),
    doorX("second_holy", "second_throne", 12, -4, 4, "door", "Dobbeltdør til Tronsalen"),
    doorX("second_throne", "second_secret", 40, -1.5, 1.5, "secret", "Skjult dør bag tronen; åbnes først, når Vampyrfyrsten er besejret (eller af en håndtag-ledetråd)."),
  ],
  voids: [],
};

export const CASTLE_FLOORS: Readonly<Record<CastleFloorId, CastleFloor>> = { dungeon: DUNGEON, ground: GROUND, first: FIRST, second: SECOND };

export const CASTLE_STAIRS: readonly CastleStair[] = [
  { id: "cellar_stairs", name: "Kældertrappen", from: "ground", to: "dungeon", rect: { x0: -54, z0: -30, x1: -46, z1: -24 }, roomFrom: "ground_kitchen", roomTo: "dungeon_guard", note: "Fra Køkkenet ned til Vagtstuen." },
  { id: "grand_stairs", name: "Hovedtrappen", from: "ground", to: "first", rect: { x0: -4, z0: -30, x1: 4, z1: -22 }, roomFrom: "ground_stairhall", roomTo: "first_landing", note: "Bred stentrappe midt i Trappehallen." },
  { id: "black_stairs", name: "Den sorte trappe", from: "first", to: "second", rect: { x0: -56, z0: 4, x1: -48, z1: 12 }, roomFrom: "first_lab", roomTo: "second_stairroom", note: "Smal vindeltrappe fra Laboratoriet; kan kræve en nøgle fra Biblioteket." },
];

/** Hvor man står, når man kommer ind på et niveau: ved indgangen, eller foden/toppen af trappen man kom ad. */
export function castleArrival(floor: CastleFloorId, via?: CastleStair["id"]): { x: number; z: number; rotY: number } {
  if (!via) return { x: 0, z: -54, rotY: 0 };
  const s = CASTLE_STAIRS.find((st) => st.id === via);
  if (!s) throw new Error(`Ukendt trappe ${via}`);
  void floor;
  return { x: (s.rect.x0 + s.rect.x1) / 2, z: (s.rect.z0 + s.rect.z1) / 2, rotY: 0 };
}

export const castleRoom = (floor: CastleFloorId, id: string): CastleRoom | undefined => CASTLE_FLOORS[floor].rooms.find((r) => r.id === id);
