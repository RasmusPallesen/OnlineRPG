import { phaseOf, dateOf } from "../world/calendar";
import { daylight } from "../world/daycycle";
import { BARNS, BUILDINGS, PLACED, doorX } from "../world/floddal";
import { seasonOf, solarPhase, type Season } from "../world/season";
import { TRADE_CAMP_ENTRANCE } from "../world/tradeCamp";
import { FLODDAL_BRIDGE, buildingPlace, toTown, townFacing, townPoint, valleyHeight, valleyWaters } from "../world/valley";
import { townLoop, type Walk, type WalkSpot } from "./townWalks";

/**
 * Livet i Floddal (6.140): byens folk går på arbejde, henter vand, leger, fisker, holder fest og går vagt efter
 * klokken, årstiden og vejret. Alt udregnes af verdens tid, så alle spillere ser det samme, uden at serveren sender
 * noget. Quest-givere og købmænd (floddalNpcs.ts) bliver stående, så man altid kan finde dem; de andre er her.
 *
 * Et nyt menneske er én linje i TOWNSFOLK: første regel, der passer, bestemmer. Passer ingen, er man hjemme.
 */

/** Det, en figur laver på et sted. Klienten har bevægelsen og redskabet (client/src/townsfolk.ts). */
export type FolkAct =
  | "stand" | "talk" | "arms" | "sell" | "browse" | "hammer" | "chop" | "hoe" | "sweep" | "rake" | "scythe" | "sow" | "fish" | "sit" | "ground"
  | "drink" | "cheer" | "play" | "kneel" | "wash" | "water" | "carry" | "sleep" | "watch" | "alarm" | "lurk" | "warm";

export interface FolkPlace extends WalkSpot {
  rotY: number;
  /** Indendørs: figuren er ikke at se. */
  inside?: boolean;
  /** På en bænk: det sidste punkt i `via` er foran den. */
  seat?: boolean;
}

const at = (a: number, b: number, fa = 0, fb = 1, ...via: ReadonlyArray<readonly [number, number]>): FolkPlace => ({
  ...townPoint(a, b), rotY: townFacing(fa, fb), ...(via.length > 0 && { via: via.map(([p, q]) => townPoint(p, q)) }),
});
/** Uden for husets dør, på vej ind. */
function door(id: string): FolkPlace {
  const b = [...BUILDINGS, ...BARNS].find((h) => h.id === id);
  if (!b) throw new Error(`Floddal har ingen ${id}`);
  const p = buildingPlace(b);
  const [lx, lz] = [doorX(b), b.d / 2 + 0.35];
  const [c, s] = [Math.cos(p.rotY), Math.sin(p.rotY)];
  return { x: p.x + c * lx + s * lz, z: p.z - s * lx + c * lz, rotY: p.rotY + Math.PI, inside: true };
}
/** På en af byens bænke (den nærmeste (a, b)), forrest på sædet. */
function bench(a: number, b: number, side = 0): FolkPlace {
  const [, ba, bb, turn] = PLACED.filter(([k]) => k === "bench").sort((p, q) => Math.hypot(p[1] - a, p[2] - b) - Math.hypot(q[1] - a, q[2] - b))[0]!;
  const p = townPoint(ba, bb);
  const rotY = townFacing(0, 1) + turn;
  const out = (d: number): Walk => ({ x: p.x + Math.sin(rotY) * d + Math.cos(rotY) * side, z: p.z + Math.cos(rotY) * d - Math.sin(rotY) * side });
  return { ...out(0.06), rotY, seat: true, via: [out(1.3)] };
}

/** Stederne. Testen prøver, at man kan stå der, og at vejen ind fra gaden er fri. */
export const FOLK_PLACES = {
  // Torvet: bag boderne og foran dem.
  bod_klaede: at(-10.4, 9.8, 0, -1, [-2, 9.8]), kunde_klaede: at(-10.6, 5.6, 0, 1),
  bod_fisk: at(-16.5, -6.6, 1, 0, [-16.5, -2]), kunde_fisk: at(-12.4, -6.2, -1, 0),
  bod_groent: at(14.4, 10.6, -0.35, -0.94, [2, 9.5], [9, 11.9], [13.6, 11.9]), kunde_groent: at(12.7, 6.2, 0.35, 0.94),
  bod_ost: at(9.5, -11.4, 0, 1), kunde_ost: at(9.4, -7.4, 0, -1),
  opslag: at(5.4, 11.2, 0, 1), broend_oest: at(3.2, 0.3, -1, 0), broend_vest: at(-3.2, 0.4, 1, 0),
  snak_a: at(-7.2, -2, 1, 0), snak_b: at(-5.8, -2, -1, 0), snak_c: at(7.4, 1.4, 0, 1), snak_d: at(7.4, 2.8, 0, -1),
  baenk_no: bench(5, 4.6), baenk_nv: bench(-5, 4.6), baenk_skriver: bench(-30.4, 4.6), baenk_sv: bench(-5, -4.6), baenk_sv2: bench(-5, -4.6, 0.6),
  // Kroen.
  kro_a: at(8.7, 13.4, 0.8, 0.6, [2, 9.5], [8, 11.9]), kro_b: at(12.2, 12.9, -0.7, 0.7, [2, 9.5], [9, 11.9]), kro_c: at(18.6, 13.4, 0.8, 0.6), kro_d: at(21, 12.9, -0.3, 0.9, [18.6, 10]), spil: at(14.2, 13.3, 0, -1, [2, 9.5], [9, 11.9], [13.6, 11.9]),
  // Håndværkerne.
  ambolt: at(-66.2, 3.4, 0, 1), toemmer: at(-59.4, -5.4, -0.6, -1), huggeblok: at(-46.2, -14.6, -1, 0), mur_vest: at(-88.8, 12, -1, 0), kirkemur: at(-8, 43.2, 0, 1), moellesten: at(58.6, -3.9, 0, -1),
  // Vand, vask og haver.
  broend_nord: at(-47.6, 39.7, 0, 1), broend_nordoest: at(68.4, 35.2, 0, -1), vask_flod: at(-9, -44.6, 0, -1), have_enke: at(54, 17.6, 0, 1),
  // Floden.
  fisk_bro: at(1.25, -58, 1, 0), fisk_bro2: at(-1.25, -66, -1, 0), fisk_bred: at(10, -45.6, 0, -1), garn: at(-22.4, -42.2, 0, -1), baade: at(-15.2, -44.2, -0.6, -1),
  // Møllen og bageriet.
  saekke: at(54.2, -42.2, -0.6, -1), bagerdoer: at(12.8, -12.2, 0, -1, [2, -11.6]), bagerdoer2: at(13.9, -11.3, 0, -1, [2, -11.6]), bagersaek: at(11.2, -12.1, 0, -1, [2, -11.6]),
  // Fejning: foran bageren, på Kirkegade og på torvet.
  fej_bager: at(1, -17, 0, -1), fej_torv: at(-8, 1.6, 1, 0.3), fej_kirke: at(0.6, 28, 0, 1), fej_bro: at(0.6, -30, 0, -1),
  // Gårdene og markerne.
  hvede: at(192.6, 95, -1, 0), hvede2: at(190, 98.6, -1, 0.3, [199, 95], [193.4, 95.4]), byg: at(208.4, 119, 1, 0), foder: at(227.8, 68.6, 0.9, -0.5, [204, 64.6], [210, 63.8], [224.4, 63], [225.2, 65.8]), hoe: at(229.4, 73.6, 1, 0, [204, 64.6], [210, 63.8], [224.4, 63], [225.2, 65.8], [227.4, 69]), stald: at(206.6, 80, 1, 0),
  stub: at(-145.6, 126, -1, 0), stub2: at(-149, 122.8, -1, 0.4), vest_hoe: at(-152.6, 91, -1, 0), vest_hug: at(-149.4, 70.2, -0.7, -0.7),
  kaal: at(88, 133, -1, 0), kaal2: at(84.6, 135.6, -1, 0.4, [96, 133], [88.5, 133]), kaalkurv: at(94, 128.6, 0.7, -0.5),
  broed: at(-6.4, -131.4, -1, 0, [14, -131.5], [0, -131.5]), broed2: at(-11, -134.6, -1, 0.3, [14, -131.5], [-4, -131.5]), syd_hug: at(34.6, -96.8, 1, -0.5, [20, -98], [29, -96.6]),
  // Vagtposterne.
  port_ude: at(-95.5, 2, -1, 0), port_ude2: at(-95.5, -2, -1, 0), port_inde: at(-85.5, -1.9, -1, 0), broen: at(1.2, -76.5, 0, -1), oest: at(92, 1.8, 1, 0), kirkeport: at(1.7, 42.6, 0, 1), markvagt: at(76, 42.4, 0.7, 0.7),
  // Lidt uden for byen.
  krat: at(-119, 26.5, 1, -0.6), vestvej: at(-132, 39, -1, 0.6), nordoest: at(150, 20, 1, 0), soevej: at(16, -124, 0.4, -1), rast: at(9, 41.4, -0.4, -1),
  // Indendørs.
  kirken: door("kirken"), skolen: door("skolen"), kroen: door("kroen"),
} satisfies Record<string, FolkPlace>;
export type FolkPlaceId = keyof typeof FOLK_PLACES;

/** Festens pladser rundt om brønden. */
export const FEAST_PLACES: readonly FolkPlace[] = Array.from({ length: 16 }, (_, i) => {
  const v = ((i + 0.5) / 16) * Math.PI * 2;
  const r = 4.65 + (i % 2) * 0.35;
  return at(Math.cos(v) * r * 1.02, Math.sin(v) * r, -Math.cos(v), -Math.sin(v));
});

/** Vagternes runder (lukkede). */
export const PATROLS = {
  torvet: [[-14, 1.2], [-14, 1.2], [14, 1.2], [0, 24], [0, -26]],
  storgade: [[-80, 0.8], [88, 0.8]],
  nord: [[-68, 38], [68, 38], [0, 40]],
  strand: [[-74, -29.5], [70, -35], [0, -74]],
  vest: [[-79, -20], [-77, 26], [-45, 30], [-45, -30]],
  oest: [[80, -20], [77, 26], [45, 30], [45, -30]],
  uden_for: [[-94, 0], [-142, 50], [-110, 5]],
  lygterne: [[-76, 0], [76, 0], [47, 34], [-47, 34]],
  leg: [[0, 5], [0, 26], [-1, 14], [0, -5], [0, -20]],
  // Den lange vej til Karavanepladsen og hjem igen.
  karavane: [[60, 0], toTown(TRADE_CAMP_ENTRANCE.x, TRADE_CAMP_ENTRANCE.z)],
  hjemad: [[14, 2], [-30, 0], [-45, 20], [-10, 2]],
} as const satisfies Record<string, ReadonlyArray<readonly [number, number]>>;
export type PatrolId = keyof typeof PATROLS;

type Stop = readonly [FolkPlaceId, FolkAct];
export interface FolkRule {
  /** Fra og til på byens ur (0-24); må gå over midnat. */
  hours?: readonly [number, number];
  /** Kun når det er mørkt (true) eller lyst (false); følger solen, så vinternatten er lang. */
  dark?: boolean;
  seasons?: readonly Season[];
  /** Kun på helligdage (hver syvende) eller torvedage (hver tredje). */
  day?: "hellig" | "torv";
  /** Holder også ud i regn og storm. */
  wet?: boolean;
  /** Et eller flere steder efter tur, `stay` timer hvert sted. */
  stops?: readonly Stop[];
  stay?: number;
  /** En runde, der gås igen og igen; `speed` i m/s. */
  patrol?: PatrolId;
  speed?: number;
}

export interface Townsman {
  id: string;
  name: string;
  title: string;
  home: string;
  /** Byens vagter: rykker ud, når der er en begivenhed. */
  guard?: boolean;
  child?: boolean;
  /** Kragernes spejder: viser sig kun, når ingen er tæt på. */
  shy?: boolean;
  /** Danser med til festerne. */
  feast?: boolean;
  /** Går i kirke på helligdage. */
  pious?: boolean;
  rules: readonly FolkRule[];
  /** Det, man siger. Et ord foran begrænser: nat, regn, fest, vinter, forår, sommer, efterår. */
  lines: ReadonlyArray<string | readonly [when: "nat" | "regn" | "fest" | Season, text: string]>;
}

const WARM = ["forår", "sommer", "efterår"] as const;
const go = (from: number, to: number, stops: readonly Stop[], more: Omit<FolkRule, "hours" | "stops"> = {}): FolkRule => ({ hours: [from, to], stops, ...more });
const inn = (from: number, to: number, ...stops: Stop[]): FolkRule[] => [
  // Om vinteren og i regnvejr drikker man indenfor.
  go(from, to, stops, { seasons: WARM, stay: 9 }),
  go(from, to, [["kroen", "stand"]], { wet: true }),
];
const nightWatch = (patrol: PatrolId, speed = 1.25): FolkRule => ({ dark: true, patrol, speed, wet: true });

export const TOWNSFOLK: readonly Townsman[] = [
  // --- Boderne på torvet ---
  { id: "gerda", name: "Gerda", title: "Fiskehandler", home: "faergemanden", pious: true, feast: true,
    rules: [go(6.5, 15, [["bod_fisk", "sell"]], { seasons: WARM }), go(8, 14, [["bod_fisk", "sell"]]), go(16, 18, [["garn", "stand"], ["snak_a", "talk"]], { stay: 1 })],
    lines: ["Frisk gedde! Den så forbavset ud, da den kom op, og det gør den endnu.", "Køb to, så får du historien om den tredje.", ["vinter", "Fisken er frossen, men det er jeg også, så vi er lige gode om det."]] },
  { id: "mogens", name: "Mogens", title: "Grønthandler", home: "mollersvendene", feast: true,
    rules: [go(7, 16, [["bod_groent", "sell"]], { seasons: WARM }), go(9, 14, [["bod_groent", "sell"]], { day: "torv" }), ...inn(18, 22, ["kro_b", "drink"])],
    lines: ["Kål! Mere kål! Der er også kål.", ["efterår", "Græskar og æbler i dag. Smag, før børnene gør."], ["vinter", "Roer. Det er vinter, så det er roer."], ["forår", "De første radiser. Spis dem, før sneglene opdager det."]] },
  { id: "ellen", name: "Ellen", title: "Klædehandler", home: "skraedderen", pious: true, feast: true,
    rules: [go(8, 16, [["bod_klaede", "sell"]], { seasons: WARM }), go(9, 15, [["bod_klaede", "sell"]]), go(17, 19, [["snak_c", "talk"]])],
    lines: ["Uld fra Vestergård, farvet med løgskal. Det varmer to gange: når man går med det, og når man ser prisen.", ["vinter", "Tag en kappe. Jeg sælger ikke gerne til frosne folk, de tæller så langsomt."]] },
  { id: "tyge", name: "Tyge", title: "Osthandler på torvedage", home: "vinhandleren", feast: true,
    rules: [go(7, 15, [["bod_ost", "sell"]], { day: "torv" }), go(10, 12, [["opslag", "browse"]]), ...inn(17, 22, ["kro_a", "drink"])],
    lines: ["Osten skal lugte sådan. Det er svaret på alle spørgsmål.", "Jeg har stået her hver torvedag i tolv år. Osten er yngre."] },

  // --- Husene ---
  { id: "frida", name: "Frida", title: "Bjælkehuset", home: "bjelkehuset", pious: true, feast: true,
    rules: [go(6, 8, [["broend_nordoest", "water"]]), go(8, 11, [["vask_flod", "wash"]], { seasons: WARM }), go(11, 14, [["kunde_groent", "browse"], ["kunde_ost", "browse"], ["kunde_klaede", "browse"]], { stay: 1 }), go(15, 18, [["snak_a", "talk"]], { seasons: WARM }), go(14, 15.5, [["broend_oest", "water"]])],
    lines: ["Vandet er koldt, men det er rygterne om Kragerne ikke.", ["sommer", "I det her vejr er tøjet tørt, før jeg når hjem."], ["regn", "Regnvand er også vand. Bare i den forkerte ende af døgnet."]] },
  { id: "inger", name: "Inger", title: "Hjørnehuset", home: "hjoernehuset", pious: true, feast: true,
    rules: [go(6.5, 8.5, [["broend_nord", "water"]]), go(9, 12, [["kunde_fisk", "browse"], ["kunde_klaede", "browse"], ["bagerdoer", "browse"]], { stay: 1 }), go(15, 18, [["snak_b", "talk"]], { seasons: WARM }), go(13, 14.5, [["vask_flod", "wash"]], { seasons: WARM })],
    lines: ["Jeg siger ikke noget om nogen. Men hvis jeg gjorde, så var det Mogens.", "Nogen sniger sig rundt uden for porten om natten. Min mand siger, det er en ræv. Ræve har ikke hætte på."] },
  { id: "dorthea", name: "Dorthea", title: "Enken", home: "enkens-hus", pious: true,
    rules: [go(7, 9, [["have_enke", "hoe"]], { seasons: WARM }), go(10, 14, [["rast", "stand"]], { seasons: ["efterår"] }), go(10, 15, [["kirkeport", "stand"], ["baenk_no", "sit"]], { stay: 2, seasons: WARM }), go(11, 13, [["bagerdoer", "browse"]])],
    lines: ["Min mand byggede den mur om kirkegården. Han sagde, den var til at holde køerne ude.", ["vinter", "Sæt et lys i vinduet i nat. Det koster kun et lys."]] },
  { id: "mads", name: "Gamle Mads", title: "Har set det hele", home: "murermesteren", feast: true,
    rules: [go(9, 17, [["baenk_sv", "sit"]], { seasons: ["sommer"] }), go(10, 16, [["baenk_sv", "sit"]], { seasons: ["forår", "efterår"] }), go(11, 14, [["kroen", "stand"]])],
    lines: ["I min tid kom Kragerne om dagen og bankede på. Det var bedre maner.", "Den brønd er ældre end byen. Spørg mig ikke, hvem der gravede den.", ["fest", "Jeg danser ikke. Jeg bliver danset om."]] },
  { id: "bertha", name: "Bertha", title: "Har set det meste", home: "lysestoeberen", pious: true, feast: true,
    rules: [go(10, 16, [["baenk_sv2", "sit"]], { seasons: ["forår", "sommer"] }), go(11, 15, [["baenk_nv", "sit"]], { seasons: ["efterår"] }), go(10, 12, [["bagerdoer2", "browse"]])],
    lines: ["Tro ikke på noget af det, Mads fortæller. Tro på mig, jeg var der.", "Et lys brænder fire timer. En nat har plads til tre. Regn selv efter."] },

  // --- Håndværkerne ---
  { id: "rolf", name: "Rolf", title: "Smedesvend", home: "garveren", feast: true,
    rules: [go(7, 12, [["ambolt", "hammer"]], { wet: true }), go(13, 17, [["ambolt", "hammer"]], { wet: true }), go(12, 13, [["bagerdoer2", "browse"]]), ...inn(18.5, 22, ["kro_c", "drink"])],
    lines: ["Brand siger, jeg slår for blødt. Jernet siger noget andet.", "Laugsmesteren har bestilt tyve spydspidser. Tyve! Det er ikke til hegnspæle."] },
  { id: "jens", name: "Jens", title: "Tømrer", home: "toemreren", feast: true,
    rules: [go(7, 16, [["huggeblok", "chop"]], { seasons: ["vinter"] }), go(7, 15, [["toemmer", "hammer"], ["huggeblok", "chop"]], { stay: 3 }), ...inn(17.5, 22, ["kro_d", "drink"])],
    lines: ["Halvdelen af byen står på mine bjælker. Den anden halvdel står skævt.", ["vinter", "Det er brænde, alle vil have nu. Jeg er en meget populær mand om vinteren."]] },
  { id: "karl", name: "Karl", title: "Murersvend", home: "murermesteren", feast: true,
    rules: [go(7, 11, [["mur_vest", "hammer"]], { seasons: WARM }), go(12, 16, [["kirkemur", "hammer"]], { seasons: WARM }), go(9, 14, [["moellesten", "hammer"]], { seasons: ["vinter"] }), ...inn(18, 21, ["kro_a", "drink"])],
    lines: ["Muren ved Vesterport var faldet, før jeg blev født. Nu vil alle have den op igen inden fredag.", "Stenene i kirkegårdsmuren er skubbet udad. Sig det ikke til Bertha."] },
  { id: "anders", name: "Anders", title: "Møllersvend", home: "mollersvendene", feast: true,
    rules: [go(6, 15, [["saekke", "carry"], ["bagersaek", "carry"]], { stay: 2.25 }), ...inn(17, 22, ["kro_b", "drink"])],
    lines: ["Fra møllen til bageren og tilbage igen. Jeg kender hver eneste brosten ved navn.", "Den her sæk var fuld i går. Rotterne kan altså binde en knude op."] },
  { id: "bolette", name: "Bolette", title: "Bagerpige", home: "bageriet", pious: true, feast: true,
    rules: [go(5, 7, [["broend_oest", "water"]]), go(8, 12, [["fej_bager", "sweep"], ["fej_torv", "sweep"]], { stay: 2 }), go(14, 16, [["fej_bro", "sweep"]])],
    lines: ["Vi er oppe før hanen. Derfor er der ingen hane længere.", ["regn", "Man kan ikke feje regn. Jeg har prøvet."], ["efterår", "Blade! Hver eneste dag nye blade!"], ["vinter", "Jeg fejer en sti til kirken, så er der ingen, der har en undskyldning."]] },
  { id: "folke", name: "Folke", title: "Skriverens lærling", home: "skriveren", feast: true,
    rules: [go(8, 10, [["opslag", "browse"]]), go(12, 13.5, [["baenk_skriver", "sit"]], { seasons: WARM }), go(16, 18, [["fej_kirke", "sweep"]], { seasons: ["efterår", "vinter"] }), go(16, 19, [["snak_d", "talk"]])],
    lines: ["Jeg hænger opslagene op. Jeg er den eneste, der læser dem.", "Lauget betaler nu for krager. Ikke fuglene."] },

  // --- Floden ---
  { id: "troels", name: "Troels", title: "Fisker", home: "baadehuset",
    rules: [go(4.5, 9, [["fisk_bro", "fish"]], { wet: true, seasons: WARM }), go(10, 14, [["garn", "hammer"], ["baade", "hammer"]], { stay: 2 }), go(16.5, 21, [["fisk_bred", "fish"]], { wet: true, seasons: WARM }), go(8, 12, [["fisk_bro2", "fish"]])],
    lines: ["Ssh. De kan høre dig.", ["regn", "Regn er godt fiskevejr. Det siger jeg til mig selv."], ["vinter", "De bider langsomt om vinteren. Det passer mig fint."], "Der er noget stort under broen. Jeg fisker altid fra den anden side."] },

  // --- Børnene ---
  ...([["laerke", "Lærke", "spillemanden", "Fang mig! Du kan ikke fange mig!"], ["emil", "Emil", "biavleren", "Jeg skal være vagt, når jeg bliver stor. Eller krage."], ["tove", "Tove", "graveren", "Min far siger, vi ikke må lege ved gravene. De andre siger, at gravene leger med os."]] as const).map(
    ([id, name, home, line], i): Townsman => ({
      id, name, title: "Barn", home, child: true, pious: true, feast: true,
      rules: [
        go(8.5, 13, [["skolen", "stand"]], { seasons: ["forår", "efterår", "vinter"], wet: true }),
        go(9, 12, [[(["fisk_bro", "fisk_bro2", "fisk_bred"] as const)[i]!, "fish"]], { seasons: ["sommer"] }),
        { hours: [13.5, 18], patrol: "leg", speed: 3, seasons: WARM },
        { hours: [13.5, 15.5], patrol: "leg", speed: 3 },
      ],
      lines: [line, ["vinter", "Hvis du står stille, rammer jeg dig med en snebold."], ["sommer", "Vi har sommerferie! Dagny har også, men hun siger, det er arbejde."], ["fest", "Vi må blive oppe i nat!"]],
    }),
  ),

  // --- Markerne ---
  { id: "ole", name: "Ole", title: "Karl på Østergård", home: "oestergaards-lade",
    rules: [go(6, 17, [["hvede", "scythe"], ["hvede2", "scythe"]], { seasons: ["efterår"], stay: 3 }), go(6, 16, [["byg", "sow"]], { seasons: ["forår"] }), go(6, 11, [["byg", "hoe"]], { seasons: ["sommer"] }), go(13, 18, [["hoe", "rake"]], { seasons: ["sommer"] }), go(7, 15, [["foder", "rake"], ["stald", "carry"]], { stay: 2, wet: true })],
    lines: ["Østen siger til. Jeg gør det. Sådan er det med landbrug.", ["efterår", "Pas på leen. Den spørger ikke."], ["vinter", "Køerne har det varmere end os."], ["forår", "Ét korn til fuglene, ét til rotterne og ét til os. I år må det hellere passe."]] },
  { id: "sofie", name: "Sofie", title: "Pige på Østergård", home: "oestergaards-lade",
    rules: [go(6.5, 17, [["hvede2", "kneel"], ["hvede", "rake"]], { seasons: ["efterår"], stay: 3 }), go(7, 15, [["hvede", "hoe"]], { seasons: ["forår", "sommer"] }), go(8, 14, [["stald", "sweep"]], { wet: true })],
    lines: ["Jeg binder neg, til jeg ser dem, når jeg lukker øjnene.", "Rotterne i hveden er store som hunde. Små hunde, men alligevel."] },
  { id: "peder", name: "Peder", title: "Karl på Vestergård", home: "vestergaards-lade",
    rules: [go(6, 16, [["stub", "scythe"], ["stub2", "rake"]], { seasons: ["efterår"], stay: 3 }), go(7, 16, [["stub", "sow"], ["stub2", "hoe"]], { seasons: ["forår"], stay: 3 }), go(7, 16, [["vest_hoe", "rake"], ["stub2", "hoe"]], { seasons: ["sommer"], stay: 3 }), go(8, 15, [["vest_hug", "chop"]], { seasons: ["vinter"] })],
    lines: ["Flagermusene sover i laden om dagen. Jeg sover i den om natten. Vi er ikke enige om, hvis den er.", "Man kan se røgen fra Kragernes lejr herfra, når vinden er rigtig."] },
  { id: "mette", name: "Mette", title: "Kålpige", home: "biavleren", feast: true,
    rules: [go(7, 14, [["kaal", "kneel"], ["kaal2", "hoe"]], { seasons: WARM, stay: 2.5 }), go(15, 17, [["kaalkurv", "carry"], ["kunde_groent", "carry"]], { seasons: WARM, stay: 1.2 }), go(10, 13, [["broend_nordoest", "water"]])],
    lines: ["Snegle om dagen og rotter om natten. Kålen har det hårdere end dig.", ["efterår", "De sidste hoveder skal ind før frosten."]] },
  { id: "hans", name: "Hans", title: "Karl på Søndergård", home: "soendergaards-lade",
    rules: [go(6, 16, [["broed", "sow"], ["broed2", "hoe"]], { seasons: ["forår"], stay: 3 }), go(6, 16, [["broed", "hoe"], ["syd_hug", "chop"]], { seasons: ["sommer", "efterår"], stay: 3 }), go(8, 15, [["syd_hug", "chop"]])],
    lines: ["Vi er kun to på denne side af floden, når det bliver mørkt. Mig og det, der pusler.", ["vinter", "Hvis man hugger brænde, varmer det to gange. Hvis man glemmer handsker, varmer det slet ikke."]] },

  // --- Aftenens folk og de rejsende ---
  { id: "valdemar", name: "Valdemar", title: "Spillemand", home: "spillemanden", feast: true,
    rules: [go(13, 16, [["baenk_no", "play"]], { seasons: ["sommer"] }), go(12, 14, [["snak_c", "stand"]]), go(18, 23.5, [["spil", "play"]], { seasons: WARM }), go(17, 23.5, [["kroen", "stand"]], { wet: true })],
    lines: ["Den næste hedder Nøkkens bryllup. Den er sørgelig, men man kan danse til den.", ["fest", "I aften spiller jeg, til strengene springer!"], ["vinter", "Fingrene er for kolde til de hurtige."]] },
  { id: "viggo", name: "Viggo", title: "På vej hjem", home: "garveren",
    rules: [go(17, 23, [["kro_c", "drink"], ["kro_d", "drink"]], { seasons: WARM, stay: 3 }), { hours: [23, 1.5], patrol: "hjemad", speed: 0.8 }, go(1.5, 6, [["fej_torv", "sleep"]], { seasons: ["sommer"] }), go(17, 23, [["kroen", "stand"]], { wet: true })],
    lines: [["nat", "Hvem har flyttet mit hus?"], "Jeg er helt ædru. Det er gaden, der hælder.", ["nat", "Shh. Jeg er næsten hjemme. Jeg har været næsten hjemme længe."]] },
  { id: "kaj", name: "Kaj", title: "Omvandrende kræmmer", home: "kroen",
    rules: [go(6, 8, [["vestvej", "arms"]], { wet: true }), go(8, 13, [["snak_d", "sell"]]), go(13, 18, [["nordoest", "arms"]], { wet: true }), ...inn(19, 23, ["kro_a", "drink"])],
    lines: ["Nåle, bånd, knapper og nyheder fra Lindevang. Nyhederne er gratis, hvis du køber en knap.", "Kragerne tog min gamle vogn. Nu bærer jeg det hele selv, så ved jeg, hvor det er.", "Vejen mod nordøst er lang, men der er handel at gøre deroppe."] },
  ...([["bork", "Bork", 0, ["Karavanepladsen er to dage væk. Tre, hvis Ulla skal fortælle undervejs.", "Hold til højre, når det bliver mørkt. Så går man ikke i floden."]], ["ulla", "Ulla", 1, ["Salt den ene vej, uld den anden. Det er hele hemmeligheden ved handel.", "Kragerne lader os være. De har prøvet én gang."]]] as const).map(
    ([id, name, , lines]): Townsman => ({ id, name, title: "Karavanefolk", home: "kroen", rules: [{ patrol: "karavane", speed: 1.4, wet: true }], lines: [...lines, ["nat", "Vi går hele natten. Lejrbål er for folk, der har tid."], ["vinter", "Sneen er ikke det værste. Det er stilheden."]] }),
  ),
  { id: "agnete", name: "Agnete", title: "Pilgrim", home: "praestegaarden", pious: true,
    rules: [go(5.5, 8, [["kirkeport", "kneel"]], { wet: true }), go(9, 14, [["soevej", "stand"], ["rast", "stand"]], { stay: 2.5 }), go(17, 19, [["kirken", "stand"]], { wet: true })],
    lines: ["Jeg skulle til klosteret ved søen. Jeg når altid til den første sving, og så vender jeg om.", ["nat", "Kan du se lyset mod syd? Der burde ikke være nogen til at tænde det."]] },
  { id: "birger", name: "Birger", title: "Lygtetænder", home: "nattevaegteren", feast: true,
    rules: [{ dark: true, hours: [15, 21.5], patrol: "lygterne", speed: 1.5, wet: true }, { dark: true, hours: [4, 9], patrol: "lygterne", speed: 1.5, wet: true }, go(11, 14, [["opslag", "browse"], ["bagerdoer", "browse"]], { stay: 1.5 })],
    lines: ["Syvogtyve lygter. Jeg tæller dem hver aften. Hvis der en dag er seksogtyve, så løb.", ["vinter", "Om vinteren når jeg knap at slukke dem, før jeg skal tænde dem igen."]] },

  // --- Vagten: to om dagen, otte om natten (og Palle ved porten) ---
  { id: "stig", name: "Stig", title: "Byvagt", home: "laugshuset", guard: true,
    rules: [{ dark: false, patrol: "torvet", speed: 1.1, wet: true }],
    lines: ["Alt roligt. Det plejer det at være, lige indtil det ikke er.", "Hold øje med din pung på torvet. Kragerne har venner med rene hænder."] },
  { id: "runa", name: "Runa", title: "Byvagt", home: "laugshuset", guard: true,
    rules: [{ dark: false, stops: [["port_ude", "watch"], ["port_inde", "watch"]], stay: 4, wet: true }],
    lines: ["Du kan gå ud. Det er ind igen, der er det svære.", "Følg vejen, og hold dig fra krattet mod floden."] },
  { id: "gorm", name: "Gorm", title: "Nattevagt", home: "laugshuset", guard: true, rules: [{ dark: true, stops: [["port_ude", "watch"]], wet: true }],
    lines: ["Stå stille. Hører du det? Det var en ugle. Tror jeg.", "Der sad en i krattet for lidt siden. Når man kigger, er der ingen."] },
  { id: "asta", name: "Asta", title: "Nattevagt", home: "laugshuset", guard: true, rules: [{ dark: true, stops: [["port_ude2", "watch"]], wet: true }],
    lines: ["Vi er to ved porten nu. Lauget lærer, bare langsomt.", ["vinter", "Lange nætter. Kragerne elsker dem. Det gør jeg ikke."]] },
  { id: "holger", name: "Holger", title: "Nattevagt", home: "laugshuset", guard: true, rules: [nightWatch("storgade")], lines: ["Klokken er mange, og alt er vel. Omtrent.", "Gå hjem i seng, eller gå med faklen højt."] },
  { id: "sigrid", name: "Sigrid", title: "Nattevagt", home: "laugshuset", guard: true, rules: [nightWatch("strand")], lines: ["Jeg går langs floden. De kommer aldrig ad vejen, når de mener det alvorligt.", "Lysene på den anden side er ikke fakler. Lad være med at vinke."] },
  { id: "bjarke", name: "Bjarke", title: "Nattevagt", home: "laugshuset", guard: true, rules: [nightWatch("nord")], lines: ["Jeg tager Nørregade. Ingen andre vil gå forbi kirkegården.", "Bankelyde nordfra. Jeg har besluttet, at det er vinden."] },
  { id: "tyra", name: "Tyra", title: "Nattevagt", home: "laugshuset", guard: true, rules: [nightWatch("vest")], lines: ["Smøgerne er værst. Der er plads til én vagt eller tre krager."] },
  { id: "egil", name: "Egil", title: "Nattevagt", home: "laugshuset", guard: true, rules: [nightWatch("oest")], lines: ["Østsiden er stille. Det er det, der bekymrer mig."] },
  { id: "ulf", name: "Ulf", title: "Nattevagt", home: "laugshuset", guard: true, rules: [{ dark: true, stops: [["broen", "watch"]], wet: true }], lines: ["Ingen over broen efter mørkets frembrud uden et navn. Har du et navn?", "Østen for solen, vesten for månen og nøjagtigt på midten af broen: Det er mig."] },
  // Den, de holder øje med.
  { id: "spejder", name: "En skikkelse", title: "Sniger sig i mørket", home: "vestergaards-lade", shy: true, rules: [{ dark: true, hours: [20, 4.5], stops: [["krat", "lurk"], ["vestvej", "lurk"]], stay: 3 }], lines: ["…"] },
];

/** Aftenerne, hvor hele byen samles om brønden: majfest, sankthans, høstfest og juleaften. */
const FEASTS: ReadonlyArray<readonly [day: number, month: number]> = [[1, 5], [23, 6], [1, 10], [24, 12]];
const FEAST_HOURS = [18, 23.5] as const;

const hash = (id: string) => {
  let h = 7;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return h / 9973;
};
const within = (h: number, [from, to]: readonly [number, number]) => (from <= to ? h >= from && h < to : h >= from || h < to);
const sinceHour = (h: number, from: number) => (h - from + 24) % 24;

export const isFeast = (days: number): boolean => {
  const d = dateOf(days);
  return FEASTS.some(([day, month]) => day === d.day && month === d.month) && within(phaseOf(days) * 24, FEAST_HOURS);
};
/** Mørkt nok til fakler og nattevagt. */
export const isDark = (days: number): boolean => daylight(solarPhase(days)) < 0.4;

/** Hvor en begivenhed (floddalEvents.ts) kalder byens vagter hen: (a, b), og hvilken vej de ser. */
const MUSTER: Readonly<Record<string, readonly [a: number, b: number, fa: number, fb: number]>> = {
  floddal_krageangreb: [-97, 0, -1, 0],
  floddal_rottesvaerm: [80, 45, 0.7, 0.7],
  floddal_flagermus: [-97, 0, -1, 0],
  floddal_de_doede: [0, 42, 0, 1],
  floddal_bjoernen: [0, -80, 0, -1],
  floddal_lygtedans: [0, -80, 0, -1],
  // Mens goblinpagten varer (goblinEvents.ts), går vagterne ud mod nord.
  goblinpagt_vejen: [97, 142, 0, 1],
  goblinpagt_engen: [0, 42, 0, 1],
  goblinpagt_stormen: [0, 42, 0, 1],
  goblinpagt_orkerne: [97, 142, 0, 1],
};

/** Det, en person er i gang med: et sted (og hvad der laves) eller en runde. */
export type FolkPlan =
  | { key: string; act: FolkAct; place: FolkPlace; patrol?: undefined }
  | { key: string; patrol: PatrolId; speed: number; place?: undefined };

/** Hvad alle laver. To på samme plads stiller sig ved siden af hinanden. */
export function folkPlans(days: number, wet = false, event: string | null = null): Map<string, FolkPlan> {
  const out = new Map<string, FolkPlan>();
  const taken = new Map<FolkPlace, number>();
  for (const f of TOWNSFOLK) {
    const plan = folkPlan(f, days, wet, event);
    const { place } = plan;
    if (!place || place.inside) {
      out.set(f.id, plan);
      continue;
    }
    const n = taken.get(place) ?? 0;
    taken.set(place, n + 1);
    if (n === 0) {
      out.set(f.id, plan);
      continue;
    }
    const side = (n % 2 ? 1 : -1) * Math.ceil(n / 2) * (place.seat ? 0.6 : 0.95);
    const move = (p: Walk): Walk => ({ x: p.x + Math.cos(place.rotY) * side, z: p.z - Math.sin(place.rotY) * side });
    out.set(f.id, { ...plan, key: `${plan.key}/${n}`, place: { ...place, ...move(place), ...(place.via && { via: place.via.map((p, i) => (i === place.via!.length - 1 ? move(p) : p)) }) } });
  }
  return out;
}

const homes = new Map<string, FolkPlace>();
export const folkHome = (f: Townsman): FolkPlace => {
  let p = homes.get(f.home);
  if (!p) homes.set(f.home, (p = door(f.home)));
  return p;
};

/** Hvad en person laver til tiden `days`. `wet`: det regner; `event`: en begivenhed i gang i dalen (dens id). */
export function folkPlan(f: Townsman, days: number, wet = false, event: string | null = null): FolkPlan {
  const muster = f.guard && event ? MUSTER[event] : undefined;
  if (muster) {
    // Alle vagter, også dem, der har fri, stiller op i to rækker på tværs af vejen.
    const i = TOWNSFOLK.filter((g) => g.guard).indexOf(f);
    const [a, b, fa, fb] = muster;
    const side = ((i % 4) - 1.5) * 1.15;
    const back = Math.floor(i / 4) * 1.5;
    return { key: `alarm:${event}`, act: "alarm", place: at(a - fa * back - fb * side, b - fb * back + fa * side, fa, fb) };
  }
  if (f.feast && !wet && isFeast(days)) {
    const guests = TOWNSFOLK.filter((g) => g.feast);
    const i = guests.indexOf(f);
    if (f.id === "valdemar") return { key: "fest", act: "play", place: FOLK_PLACES.spil };
    if (i < FEAST_PLACES.length) return { key: "fest", act: i % 3 === 1 ? "drink" : "cheer", place: FEAST_PLACES[i]! };
  }
  const date = dateOf(days);
  const season = seasonOf(days);
  const dark = isDark(days);
  // Folk er ikke ens: nogle er lidt før de andre.
  const hour = (phaseOf(days) * 24 + (hash(f.id) - 0.5) * 0.7 + 24) % 24;
  if (f.pious && date.day % 7 === 0 && within(hour, [9, 11])) return { key: "kirke", act: "stand", place: FOLK_PLACES.kirken };
  for (const [n, r] of f.rules.entries()) {
    if (r.hours && !within(hour, r.hours)) continue;
    if (r.dark !== undefined && r.dark !== dark) continue;
    if (r.seasons && !r.seasons.includes(season)) continue;
    if (r.day === "torv" && date.day % 3 !== 0) continue;
    if (r.day === "hellig" && date.day % 7 !== 0) continue;
    if (wet && !r.wet) continue;
    if (r.patrol) return { key: `${n}`, patrol: r.patrol, speed: r.speed ?? 1.3 };
    const stops = r.stops!;
    const i = stops.length > 1 ? Math.floor(sinceHour(hour, r.hours?.[0] ?? 0) / (r.stay ?? 2)) % stops.length : 0;
    const [place, act] = stops[i]!;
    return { key: `${n}:${i}`, act, place: FOLK_PLACES[place] };
  }
  return { key: "hjemme", act: "stand", place: folkHome(f) };
}

const loops = new Map<PatrolId, ReturnType<typeof townLoop>>();
export const patrolLoop = (id: PatrolId) => {
  let l = loops.get(id);
  if (!l) loops.set(id, (l = townLoop(PATROLS[id].map(([a, b]) => townPoint(a, b)))));
  return l;
};
/** Hvor langt ude på sin runde en person er. `seconds` er ægte tid, så runden også gås, når uret er stillet i stå. */
export function patrolDistance(f: Townsman, id: PatrolId, speed: number, seconds: number): number {
  const { length } = patrolLoop(id);
  // Børnene løber efter hinanden; de andre er spredt.
  const start = f.child || id === "karavane" ? hash(f.id) * (f.child ? 9 : 5) : hash(f.id) * length;
  return (start + ((seconds * speed) % length)) % length;
}

/** Hvor folk står: på jorden eller på broens planker. */
export function folkGround(x: number, z: number, ground: (x: number, z: number) => number = valleyHeight): number {
  const b = FLODDAL_BRIDGE;
  const [dx, dz] = [x - b.x, z - b.z];
  const long = dx * Math.sin(b.rotY) + dz * Math.cos(b.rotY);
  const side = dx * Math.cos(b.rotY) - dz * Math.sin(b.rotY);
  const h = ground(x, z);
  return Math.abs(long) <= b.length / 2 && Math.abs(side) <= b.width / 2 ? Math.max(h, valleyWaters().town + 0.12) : h;
}

/** En replik, der passer til tiden, årstiden og vejret. */
export function folkLine(f: Townsman, days: number, wet: boolean, rnd: number): string {
  const now = new Set<string>([seasonOf(days), ...(isDark(days) ? ["nat"] : []), ...(wet ? ["regn"] : []), ...(isFeast(days) ? ["fest"] : [])]);
  const fits = f.lines.filter((l) => typeof l === "string" || now.has(l[0]));
  // En replik til lejligheden høres dobbelt så tit.
  const pool = fits.flatMap((l) => (typeof l === "string" ? [l] : [l[1], l[1]]));
  return pool[Math.min(pool.length - 1, Math.floor(rnd * pool.length))] ?? "…";
}
