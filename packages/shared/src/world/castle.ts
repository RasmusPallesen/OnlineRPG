/**
 * Vampyrfyrstens slot: FØRSTE LAYOUT (designet står i docs/design/05-verden-og-indhold.md, afsnit 6.66).
 *
 * Slottet er fire zoner (én pr. niveau), fordi en zone kun har ét gulv pr. punkt (højdefelt, se `cryptHeight`).
 * Alle fire er CASTLE_SIZE m i kvadrat og centreret om origo, og trapperne har samme grundflade på begge
 * niveauer, så man står det rigtige sted, når man skifter zone. Layoutet er kun rum, døre og trapper: det er
 * sandheden, som Blender-scripts (senere) og kollisionen (senere) bygger ud fra, så modellen altid passer.
 * Stueetagen (`castle_ground`) og fangekælderen (`castle_dungeon`) er zoner; de to øvre etager er kun layout.
 *
 * Koordinater som i krypten: x mod vest (øst er -x), z mod nord. Planen tegnes med nord opad og øst til højre
 * (`pnpm --filter @onlinerpg/client castle-plan`).
 *
 *   Indgangen (porten fra Askeheden) ligger i syd, midt på stueetagen, i Portbygningen: porten er ved z = -78.
 */
export const CASTLE_SIZE = 160;
/** Fjendernes niveau i slottet og bossens niveau (over slottets fjender; spillernes loft er MAX_LEVEL 30). */
export const CASTLE_LEVELS = { min: 12, max: 20, boss: 25 } as const;
export type CastleFloorId = "dungeon" | "ground" | "first" | "second";
export const CASTLE_FLOOR_IDS: readonly CastleFloorId[] = ["dungeon", "ground", "first", "second"];

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export type RoomKind = "hall" | "corridor" | "cell" | "chamber" | "workshop" | "stair" | "secret" | "courtyard";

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
  /**
   * Har etagen et lukket loft (kælderen)? Så ligger en plade over hvert rum, som kameraet støder imod, og
   * kameraet bliver under loftet. Etager uden loft ses ovenfra.
   */
  roof?: boolean;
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
  roof: true,
  // Kælderen er slottets slutspil før Vampyrfyrsten (Rasmus, 15/12; 6.98): niveau 20-25 med Stamfaderen som boss.
  levelRange: [20, 25],
  rooms: [
    room("dungeon_guard", "Vagtstuen", "chamber", "dungeon_core", -58, -34, -38, -18, "Hvor Kældertrappen kommer ned. Fangevogtere, nøglering og et bord med terninger."),
    room("dungeon_warden", "Fangevogterens kammer", "chamber", "dungeon_core", -58, -18, -38, -2, "Fangevogterens private rum: pisk, nøglering og en stol, der er for stor til et menneske."),
    room("dungeon_corridor", "Fangegangen", "corridor", "dungeon_core", -38, -28, 38, -22, "Hovedgangen med celler på begge sider; fakler og trækket fra dybet."),
    ...cells("s"),
    ...cells("n"),
    room("dungeon_blood", "Blodkælderen", "chamber", "dungeon_core", 18, -22, 36, -8, "FORSLAG (din liste sluttede med 'og'): fyrstens blodlager i tønder og krukker. Kan byttes ud."),
    room("dungeon_torture", "Torturkammeret", "hall", "dungeon_torture", 38, -36, 58, -12, "Stor stenhal med pinebænke, jernjomfru og et blodigt gulv; her står Fangevogteren (elite)."),
    room("dungeon_wine", "Vinkælderen", "chamber", "dungeon_core", -58, -52, -38, -34, "Tønder af 'vin' (blod) og et skjult trapperum til de gamle afløb."),
    room("dungeon_sewer", "Kloakken", "corridor", "dungeon_sewer", -38, -52, -4, -38, "Gamle afløb med rotter og slim; en rist fører op til en af cellerne (flugtvej og baghold)."),
    room("dungeon_painway", "Pinegangen", "corridor", "dungeon_torture", 42, -12, 48, 8, "Lang, trang gang fra Torturkammeret ned til dybet."),
    room("dungeon_dissect", "Dissektionsstuen", "workshop", "dungeon_torture", 28, -8, 42, 8, "Bord med remme, glas med organer og notater om fyrstens forsøg."),
    room("dungeon_asylum", "Renfields hospital", "cell", "dungeon_torture", 48, -8, 68, 8, "Galningenes celler: tjenere der blev drevet vanvittige og spiser fluer."),
    room("dungeon_ossuary", "Ossuariet", "hall", "dungeon_catacombs", 30, 8, 60, 32, "Knoglehal: vægge og lofter af skeletter i mønstre. Her vågner de døde."),
    room("dungeon_catacombway", "Katakombegangen", "corridor", "dungeon_catacombs", 10, 16, 30, 24, "Smal gang med gravnicher i begge sider."),
    room("dungeon_tombs", "Slægtens krypt", "hall", "dungeon_catacombs", -14, 8, 10, 32, "Fyrstens forfædre i sarkofager; en af dem er tom. Elite-vagter (idé)."),
  ],
  doors: [
    doorZ("dungeon_guard", "dungeon_corridor", -38, -27, -23, "open"),
    doorX("dungeon_guard", "dungeon_warden", -18, -50, -46, "door"),
    doorX("dungeon_guard", "dungeon_wine", -34, -50, -46, "door"),
    doorZ("dungeon_wine", "dungeon_sewer", -38, -46, -42, "door"),
    doorX("dungeon_sewer", "dungeon_cell_s2", -38, -22, -18, "door", "Rist (flugtvej)"),
    ...cellDoors("s"),
    ...cellDoors("n"),
    doorX("dungeon_blood", "dungeon_corridor", -22, 26, 30, "door"),
    doorZ("dungeon_corridor", "dungeon_torture", 38, -27, -23, "door", "Tung jerndør."),
    doorX("dungeon_torture", "dungeon_painway", -12, 43, 47, "door"),
    doorZ("dungeon_painway", "dungeon_dissect", 42, -2, 2, "door"),
    doorZ("dungeon_painway", "dungeon_asylum", 48, -2, 2, "door"),
    doorX("dungeon_painway", "dungeon_ossuary", 8, 43, 47, "gate", "Den sorte jerndør: kræver Fangevogterens nøglering (porten black_door)"),
    doorZ("dungeon_ossuary", "dungeon_catacombway", 30, 18, 22, "open"),
    doorZ("dungeon_catacombway", "dungeon_tombs", 10, 18, 22, "door"),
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
    room("ground_gatehouse", "Portbygningen", "hall", "ground_gate", -16, -78, 16, -58, "Slottets port med faldgitter og mordhuller. Her kommer man ind fra Askeheden."),
    room("ground_barracks", "Vagtkasernen", "chamber", "ground_gate", 16, -78, 36, -58, "Køjer og våbenstativer; vagter (slavebundne) i faste ruter."),
    room("ground_armoury", "Våbenkammeret", "chamber", "ground_gate", -36, -78, -16, -58, "Rustninger og spyd; sølv- og trævåben er fjernet fra stativerne."),
    room("ground_vestibule", "Vestibulen", "hall", "ground_core", -16, -58, 16, -40, "Marmorgulv, statuer af fyrstens forfædre og to vagter."),
    room("ground_stairhall", "Trappehallen", "hall", "ground_core", -12, -40, 12, -18, "Hovedtrappen op til førstesalen midt i rummet."),
    room("ground_portraits", "Portrætgalleriet", "corridor", "ground_west", 12, -40, 28, -18, "Fyrstens forfædre i malerier, hvis øjne følger én; nogle malerier skjuler noget."),
    room("ground_mirrors", "Spejlsalen", "hall", "ground_east", -28, -40, -12, -18, "Salen med spejle, der intet viser; en gammel fælde for jægere (idé)."),
    room("ground_banquet", "Gildesalen", "hall", "ground_core", -28, -18, 28, 14, "Dobbelt loftshøjde med balkon; lange borde, stearinlys og en skare af spøgelsesgæster.", true),
    room("ground_library", "Biblioteket", "hall", "ground_west", 28, -36, 56, -4, "Vestfløjen: høje reoler, læsepulte og forbudte bøger. Her kan en bibliotekar (elite) vogte en nøgle."),
    room("ground_forbidden", "Det forbudte bibliotek", "chamber", "ground_west", 56, -30, 72, -10, "Låst afdeling med okkulte skrifter; her ligger en ledetråd til Urværket (idé)."),
    room("ground_kitchen", "Køkkenet", "workshop", "ground_east", -56, -36, -28, -4, "Østfløjen: ildsteder, slagtebænke og Kældertrappen ned til fangekælderen."),
    room("ground_larder", "Spisekammeret", "chamber", "ground_east", -56, -4, -40, 10, "Kødkroge og tønder; noget hænger, der ikke er kød (idé)."),
    room("ground_servants", "Tjenergangen", "corridor", "ground_east", -40, -4, -28, 10, "Tjenernes korte vej mellem køkken, spisekammer og Gildesalen."),
    room("ground_quarters", "Tjenerkvarteret", "chamber", "ground_east", -56, 10, -40, 22, "Køjer for tjenere, der aldrig blev løst fra deres tjeneste: nu thralls."),
    room("ground_north", "Nordgangen", "corridor", "ground_north", -28, 14, 28, 22, "Bred gang med buevinduer mod gården; kandelabre og skygger."),
    room("ground_sacristy", "Sakristiet", "chamber", "ground_north", 28, -4, 44, 14, "Det gamle kapels sakristi; hellige ting er smadret eller gemt (idé: ledetråd til svagheder)."),
    room("ground_chapel", "Slotskapellet", "hall", "ground_north", 28, 14, 60, 44, "Vanhelliget kapel: væltede bænke, et omvendt kors og et alter, der flyder med blod."),
    room("ground_garden", "Den døde have", "courtyard", "ground_garden", -28, 22, 28, 58, "Åben gård med sorte roser, en tør brønd og statuer; månelys og tåge."),
    room("ground_orangery", "Orangeriet", "hall", "ground_garden", -56, 22, -28, 48, "Glasbur med døde planter og noget, der gror i smug (giftige planter; idé)."),
    room("ground_mausoleum", "Mausoleet", "chamber", "ground_garden", -10, 58, 10, 72, "Fyrstens familiegravsted bag haven; en vogter (elite, idé)."),
  ],
  doors: [
    doorX("ground_gatehouse", null, -78, -3, 3, "gate", "Slottets port mod Askeheden (zoneskift)"),
    doorX("ground_gatehouse", "ground_vestibule", -58, -3, 3, "open"),
    doorZ("ground_gatehouse", "ground_barracks", 16, -70, -66, "door"),
    doorZ("ground_gatehouse", "ground_armoury", -16, -70, -66, "door"),
    doorX("ground_vestibule", "ground_stairhall", -40, -3, 3, "open"),
    doorX("ground_stairhall", "ground_banquet", -18, -4, 4, "door", "Dobbeltdør ind i Gildesalen"),
    doorZ("ground_stairhall", "ground_portraits", 12, -32, -28, "door"),
    doorZ("ground_stairhall", "ground_mirrors", -12, -32, -28, "door"),
    doorX("ground_portraits", "ground_banquet", -18, 18, 22, "door"),
    doorX("ground_mirrors", "ground_banquet", -18, -22, -18, "door"),
    doorZ("ground_portraits", "ground_library", 28, -32, -28, "door"),
    doorZ("ground_mirrors", "ground_kitchen", -28, -32, -28, "door"),
    doorZ("ground_banquet", "ground_library", 28, -14, -8, "door"),
    doorZ("ground_banquet", "ground_kitchen", -28, -14, -8, "door"),
    doorX("ground_kitchen", "ground_larder", -4, -50, -46, "door"),
    doorX("ground_kitchen", "ground_servants", -4, -36, -32, "door"),
    doorZ("ground_banquet", "ground_servants", -28, 2, 6, "door"),
    doorZ("ground_servants", "ground_larder", -40, 2, 6, "door"),
    doorX("ground_larder", "ground_quarters", 10, -50, -46, "door"),
    doorZ("ground_library", "ground_forbidden", 56, -22, -18, "gate", "Låst; kræver Det forbudte biblioteks nøgle (porten library_door)"),
    doorX("ground_library", "ground_sacristy", -4, 34, 38, "door"),
    doorZ("ground_banquet", "ground_sacristy", 28, 4, 8, "door"),
    doorX("ground_sacristy", "ground_chapel", 14, 34, 38, "door"),
    doorX("ground_banquet", "ground_north", 14, -4, 4, "door"),
    doorZ("ground_north", "ground_chapel", 28, 16, 20, "door"),
    doorX("ground_north", "ground_garden", 22, -4, 4, "open"),
    doorZ("ground_chapel", "ground_garden", 28, 28, 36, "door"),
    doorZ("ground_garden", "ground_orangery", -28, 30, 36, "door"),
    doorX("ground_quarters", "ground_orangery", 22, -50, -46, "door"),
    doorX("ground_garden", "ground_mausoleum", 58, -3, 3, "door"),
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
    room("first_gallery", "Galleriet", "corridor", "first_core", -58, -18, 58, -10, "Lang balkon langs Gildesalens sydvæg med rækværk ud mod åbningen; forbinder alle fløje."),
    room("first_music", "Musiksalen", "hall", "first_west", 12, -44, 34, -18, "Kæmpeorgel og et flygel; musikken begynder af sig selv (idé: kampmusik, bølger af flagermus)."),
    room("first_brides", "Brudenes kamre", "hall", "first_west", 34, -44, 58, -18, "Tre kistealkover med fyrstens brude (elite, idé), som i Stokers Dracula."),
    room("first_bath", "Badekammeret", "hall", "first_east", -34, -44, -12, -18, "Marmorbad fyldt med blod (Báthory); damp og glatte fliser."),
    room("first_boudoir", "Boudoiret", "chamber", "first_east", -58, -44, -34, -18, "Fyrstindens toiletbord med spejle uden billeder; parfume og støv."),
    room("first_salon", "Opholdsstuen", "chamber", "first_east", -40, -10, -22, 14, "Østfløjen: lænestole, et pejseværelse og fyrstens trofæer."),
    room("first_lab", "Laboratoriet", "workshop", "first_east", -58, -10, -40, 14, "Retorter, blodpumper og buret; Den sorte trappe til andensalen står her. Her kan Blodalkymisten (elite) stå."),
    room("first_bloodbank", "Blodbanken", "chamber", "first_east", -58, 14, -40, 30, "Hylder med flasker mærket med navne og datoer; køleskab af is og sten."),
    room("first_menagerie", "Menageriet", "cell", "first_east", -58, 30, -40, 46, "Bure med skabninger fra laboratoriet (varulv, flagermus, slim); nogle er brudt op."),
    room("first_observatory", "Observatoriet", "hall", "first_east", -76, -26, -58, -6, "Østtårn med kikkert og stjernekort; kortene viser, hvornår Urværket slår."),
    room("first_clocktower", "Urtårnet", "workshop", "first_west", 58, -26, 76, -6, "Vesttårn med tandhjul og vægte; her stilles Urværket, der åbner den skjulte dør (idé)."),
    room("first_sleepway", "Sovegangen", "corridor", "first_west", 40, -10, 46, 40, "Gang med døre til sovekamrene."),
    room("first_bed1", "Sovekammer I", "chamber", "first_west", 28, -10, 40, 4, "Himmelseng og en kiste ved fodenden."),
    room("first_bed2", "Sovekammer II", "chamber", "first_west", 28, 4, 40, 16, "Himmelseng og to kister."),
    room("first_bed3", "Sovekammer III", "chamber", "first_west", 46, -10, 58, 4, "Kiste med lås; kan være en kistemimic (idé)."),
    room("first_bed4", "Sovekammer IV", "chamber", "first_west", 46, 4, 58, 16, "Fyrstens gæsteværelse med en kiste af jern."),
    room("first_bed5", "Sovekammer V", "chamber", "first_west", 28, 16, 40, 28, "Tidligere gæsts værelse; fuld af støv og tomme kister."),
    room("first_bed6", "Sovekammer VI", "chamber", "first_west", 46, 16, 58, 28, "Værelse med spejl, der er dækket med et klæde."),
    room("first_nursery", "Barnekammeret", "chamber", "first_west", 28, 28, 40, 40, "Dukker, en vugge og en vuggevise (uhyggelig stemning)."),
    room("first_hunter", "Jægerens værelse", "chamber", "first_west", 46, 28, 58, 40, "En vampyrjægers efterladte udstyr og dagbog; her ligger en ledetråd om fyrstens svagheder."),
  ],
  doors: [
    doorX("first_landing", "first_gallery", -18, -4, 4, "open"),
    doorZ("first_landing", "first_music", 12, -32, -28, "door"),
    doorX("first_music", "first_gallery", -18, 20, 24, "door"),
    doorZ("first_music", "first_brides", 34, -34, -30, "door"),
    doorX("first_brides", "first_gallery", -18, 44, 48, "door"),
    doorZ("first_landing", "first_bath", -12, -32, -28, "door"),
    doorX("first_bath", "first_gallery", -18, -24, -20, "door"),
    doorZ("first_bath", "first_boudoir", -34, -34, -30, "door"),
    doorX("first_boudoir", "first_gallery", -18, -50, -46, "door"),
    doorX("first_gallery", "first_salon", -10, -33, -29, "door"),
    doorZ("first_salon", "first_lab", -40, 0, 4, "door"),
    doorX("first_lab", "first_bloodbank", 14, -50, -46, "door"),
    doorX("first_bloodbank", "first_menagerie", 30, -50, -46, "door"),
    doorZ("first_gallery", "first_observatory", -58, -16, -12, "door"),
    doorZ("first_gallery", "first_clocktower", 58, -16, -12, "door"),
    doorX("first_gallery", "first_sleepway", -10, 41, 45, "door"),
    doorZ("first_sleepway", "first_bed1", 40, -5, -1, "door"),
    doorZ("first_sleepway", "first_bed2", 40, 7, 11, "door"),
    doorZ("first_sleepway", "first_bed3", 46, -5, -1, "door"),
    doorZ("first_sleepway", "first_bed4", 46, 7, 11, "door"),
    doorZ("first_sleepway", "first_bed5", 40, 19, 23, "door"),
    doorZ("first_sleepway", "first_bed6", 46, 19, 23, "door"),
    doorZ("first_sleepway", "first_nursery", 40, 33, 37, "door"),
    doorZ("first_sleepway", "first_hunter", 46, 33, 37, "door"),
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
    room("second_terrace", "Østre brystværn", "courtyard", "second_core", -76, -10, -58, 14, "Åben terrasse med gargoyler og udsigt over Askeheden; flagermusesværme (idé)."),
    room("second_holy", "Den hellige hal", "hall", "second_core", -40, -12, 40, 12, "Lang kirkelignende hal: søjlerækker, glasmosaikker og et blodalter. Fyrstens vogtere (elite) går her.", true),
    room("second_clock", "Urværkets sal", "workshop", "second_core", 40, -12, 60, 12, "Klokketårnets sal: klokken og tandhjulene, der åbner fyrstens skjulte dør (idé)."),
    room("second_relics", "Reliktkammeret", "hall", "second_core", -12, -36, 12, -12, "Smadrede kors, forbrændte bibler og hvidløgskranse i et bur af sølvtråd."),
    room("second_armoury", "Garderens sal", "hall", "second_core", -40, -36, -12, -12, "Fyrstens garde: rustninger, der rejser sig, når man går forbi (elite-vagter)."),
    room("second_sarcophagi", "Sarkofaghallen", "hall", "second_core", 12, -36, 40, -12, "Hall med fyrstens overnaturlige tjeneres kister."),
    room("second_throne", "Tronsalen (Vampyrfyrstens forkammer)", "hall", "second_throne", -16, 12, 16, 40, "Fyrstens forkammer med troner og lysekroner. Her kæmpes mod Vampyrfyrsten (boss, niveau 25)."),
    room("second_study", "Fyrstens studie", "chamber", "second_throne", 16, 12, 38, 36, "Skrivebord, kort over riget og et orrery; dagbøger om hans ankomst."),
    room("second_heart", "Sorgens hjerte", "chamber", "second_throne", 16, 36, 38, 56, "Forseglet kammer med et lysende hjerte i en krystal, der binder fyrstens liv (Ravenloft-idé)."),
    room("second_treasury", "Skatkammeret", "chamber", "second_throne", -38, 12, -16, 36, "Tårne af guld og relikvier; ikke alt er ægte (mimic, idé)."),
    room("second_secret", "De hemmelige gemakker", "secret", "second_throne", -12, 40, 12, 56, "Fyrstens private rum bag tronen: kiste (hans sovested), seng, skrivebord og den juvelbesatte kiste."),
  ],
  doors: [
    doorZ("second_stairroom", "second_holy", -40, -1, 3, "door"),
    doorZ("second_stairroom", "second_terrace", -58, 0, 4, "door"),
    doorZ("second_holy", "second_clock", 40, -1, 3, "door"),
    doorX("second_holy", "second_throne", 12, -4, 4, "door", "Dobbeltdør til Tronsalen"),
    doorX("second_holy", "second_relics", -12, -4, 4, "door"),
    doorZ("second_relics", "second_armoury", -12, -26, -22, "door"),
    doorZ("second_relics", "second_sarcophagi", 12, -26, -22, "door"),
    doorX("second_armoury", "second_holy", -12, -28, -24, "door"),
    doorX("second_sarcophagi", "second_holy", -12, 24, 28, "door"),
    doorX("second_holy", "second_study", 12, 26, 30, "door"),
    doorZ("second_throne", "second_study", 16, 24, 28, "door"),
    doorX("second_study", "second_heart", 36, 24, 28, "door", "Forseglet; åbnes af en ledetråd fra studiet (idé)."),
    doorX("second_holy", "second_treasury", 12, -30, -26, "door"),
    doorZ("second_throne", "second_treasury", -16, 24, 28, "door", "Låst; nøgle fra Vampyrfyrstens drop eller et gådespil (idé)."),
    doorX("second_throne", "second_secret", 40, -1.5, 1.5, "secret", "Skjult dør bag tronen; åbner, når Vampyrfyrsten er besejret (eller af Urværket/Hjertet)."),
  ],
  voids: [],
};

export const CASTLE_FLOORS: Readonly<Record<CastleFloorId, CastleFloor>> = { dungeon: DUNGEON, ground: GROUND, first: FIRST, second: SECOND };

export const CASTLE_STAIRS: readonly CastleStair[] = [
  { id: "cellar_stairs", name: "Kældertrappen", from: "ground", to: "dungeon", rect: { x0: -54, z0: -30, x1: -46, z1: -24 }, roomFrom: "ground_kitchen", roomTo: "dungeon_guard", note: "Fra Køkkenet ned til Vagtstuen." },
  { id: "grand_stairs", name: "Hovedtrappen", from: "ground", to: "first", rect: { x0: -4, z0: -30, x1: 4, z1: -22 }, roomFrom: "ground_stairhall", roomTo: "first_landing", note: "Bred stentrappe midt i Trappehallen." },
  { id: "black_stairs", name: "Den sorte trappe", from: "first", to: "second", rect: { x0: -56, z0: 4, x1: -48, z1: 12 }, roomFrom: "first_lab", roomTo: "second_stairroom", note: "Smal vindeltrappe fra Laboratoriet; kan kræve en nøgle fra Biblioteket." },
];

/**
 * Hvor man står, når man kommer ind på et niveau: ved indgangen, eller ved trappen man kom ad.
 * Trapper op (Hovedtrappen, Den sorte trappe) har foden mod syd (z0) og toppen mod nord (z1). Kældertrappen er en
 * skakt i gulvet på etagen over med lågen mod nord (z1); trinene går ned mod syd, så foden i kælderen er mod syd.
 * Man står altid foran trappen, med ryggen til den.
 */
export function castleArrival(floor: CastleFloorId, via?: CastleStair["id"]): { x: number; z: number; rotY: number } {
  if (!via) return { x: 0, z: -74, rotY: 0 };
  const s = CASTLE_STAIRS.find((st) => st.id === via);
  if (!s) throw new Error(`Ukendt trappe ${via}`);
  const x = (s.rect.x0 + s.rect.x1) / 2;
  const down = CASTLE_FLOORS[s.to].level < CASTLE_FLOORS[s.from].level;
  // Øverst ved en trappe op eller ved skaktens låge: nord for trappen, vendt mod nord.
  const north = { x, z: s.rect.z1 + 1.5, rotY: 0 };
  // Ved foden: syd for trappen, vendt mod syd.
  const south = { x, z: s.rect.z0 - 2.2, rotY: Math.PI };
  if (floor === s.from) return down ? north : south;
  return down ? south : north;
}

export const castleRoom = (floor: CastleFloorId, id: string): CastleRoom | undefined => CASTLE_FLOORS[floor].rooms.find((r) => r.id === id);
