import { RAVEN_LOOKS } from "./ravenNpcs";
import type { NpcDef } from "./npcs";
import { TRADE_CAMP_LOOKS } from "./tradeCampNpcs";
import { randomAppearance, type Appearance, type Beard, type Hair, type Sex } from "../appearance";
import { BARNS, BUILDINGS, doorX } from "../world/floddal";
import { BANK_HOUSE } from "../world/bankHouse";
import { monasteryPoint } from "../world/monastery";
import { LAKE_JETTY, buildingPlace, townFacing, townPoint } from "../world/valley";

function roundPoint(p: { x: number; z: number }) {
  return { x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100 };
}

/** Porten ved broens sydside, hvor kærren til skovsøen holder (valley_cart_south i progression.ts). */
export const FLODDAL_CART = roundPoint(townPoint(-8, -90));
/** Her stiger man af i Floddal: på vejen ved broen. */
export const FLODDAL_CART_STOP = { ...roundPoint(townPoint(-1.5, -85)), rotY: Math.round(townFacing(0, 1) * 100) / 100 };
/** Kærrens holdeplads ved skovsøen, hvor stien når bredden, og hvor man stiger af. */
export const LAKE_STOP = (() => {
  const p = LAKE_JETTY;
  // Fra badebroen tilbage mod land.
  const back = (d: number, side: number) => ({ x: p.x - Math.sin(p.rotY) * d + Math.cos(p.rotY) * side, z: p.z - Math.cos(p.rotY) * d - Math.sin(p.rotY) * side });
  const [stop, off] = [roundPoint(back(20, -8)), roundPoint(back(17, -3))];
  return { ...stop, toX: off.x, toZ: off.z, toRotY: Math.round(p.rotY * 100) / 100 };
})();

const round = (v: number) => Math.round(v * 100) / 100;
/** En plads foran døren i et hus: `out` meter ude fra facaden, `side` meter til højre for døren set indefra. */
function atDoor(id: string, out = 1.8, side = 1.6) {
  const b = [...BUILDINGS, ...BARNS].find((h) => h.id === id);
  if (!b) throw new Error(`Floddal har ingen ${id}`);
  const p = buildingPlace(b);
  const [lx, lz] = [doorX(b) + side, b.d / 2 + (b.porch ?? 0) + out];
  const [c, s] = [Math.cos(p.rotY), Math.sin(p.rotY)];
  return { x: round(p.x + c * lx + s * lz), z: round(p.z - s * lx + c * lz), rotY: round(p.rotY) };
}
/** Bag skranken i banken. */
const teller = (() => {
  const b = BUILDINGS.find((h) => h.id === "banken")!;
  const { x, z } = BANK_HOUSE.teller;
  return atDoor("banken", z - b.d / 2 - (b.porch ?? 0), x);
})();
/** Et sted i byens koordinater, med ansigtet mod (fa, fb). */
function inTown(a: number, b: number, fa: number, fb: number) {
  const p = townPoint(a, b);
  return { x: round(p.x), z: round(p.z), rotY: round(townFacing(fa, fb)) };
}
/** Klosterets eremit står ved stien uden for kirkegårdens port og ser mod den, der kommer. */
const hermit = (() => {
  const p = monasteryPoint(-24, 31.5);
  const to = monasteryPoint(-44, 34);
  return { x: round(p.x), z: round(p.z), rotY: round(Math.atan2(to.x - p.x, to.z - p.z)) };
})();

const VALLEY = { zone: "valley", faction: "floddal" } as const;

/**
 * Floddals folk (6.139). De står ved det hus, de hører til. Startdata: lægges i databasen første gang.
 * Ansigterne står i NPC_LOOKS nedenfor (kun i koden).
 */
export const FLODDAL_NPCS: readonly NpcDef[] = [
  {
    id: "asmund", name: "Asmund", title: "Oldermand i lauget", model: "knight", ...VALLEY,
    equipment: { chest: "chainmail", legs: "leather_leggings" },
    ...atDoor("laugshuset", 1.6, 0),
    greeting: "Velkommen til Floddal. Lauget holder orden på handel, veje og vagter, og lige nu mangler vi folk til det hele. Er du kommet for at gøre nytte, så er du kommet det rette sted hen.",
  },
  {
    id: "thora", name: "Thora", title: "Laugets våbenmester", model: "barbarian", ...VALLEY,
    equipment: { mainHand: "bone_axe", chest: "chainmail", legs: "leather_leggings" },
    ...inTown(-9.5, 12.4, 0.5, -1),
    greeting: "Alle kan svinge et våben. At vide hvorfor, det tager tid. Kom til mig ved niveau 10, så viser jeg dig en vej, der er din. Vil du senere skifte den, koster det guld.",
    trainer: true,
  },
  {
    id: "severin", name: "Severin", title: "Bankmester", model: "mage", ...VALLEY,
    equipment: { chest: "tail_robe", legs: "cloth_trousers" },
    ...teller,
    greeting: "Goddag, og tør venligst støvlerne af. Alt, hvad du sætter ind, bliver talt to gange og låst inde én gang. Boksen er din, uanset hvem i din husstand der henter det igen.",
    bank: true,
  },
  {
    id: "kirstine", name: "Kirstine", title: "Værtinde på kroen", model: "rogue", ...VALLEY,
    equipment: { chest: "padded_vest", legs: "cloth_trousers" },
    ...atDoor("kroen", 2.2, 2.2),
    greeting: "Sæt dig, hvis du kan finde en stol. Øllet er tyndt, suppen er varm, og jeg hører alt, der er værd at høre.",
    shop: ["minor_potion", "potion"],
  },
  {
    id: "brand", name: "Brand", title: "Smed", model: "barbarian", ...VALLEY,
    equipment: { mainHand: "hand_axe", chest: "padded_vest", legs: "leather_leggings" },
    ...atDoor("smedjen", 1.4, 1.2),
    greeting: "Pas på gnisterne. Har du guld, har jeg jern. Har du ikke guld, så har jeg sikkert arbejde.",
    shop: [
      "worn_sword", "wooden_shield", "worn_greataxe", "apprentice_staff", "worn_knife", "worn_offhand_knife", "novice_robe",
      "knight_helmet", "leather_cap", "padded_vest", "cloth_trousers", "leather_leggings",
      "padded_shoulders", "wool_cloak", "leather_bracers", "work_gloves", "leather_belt", "walking_boots",
    ],
  },
  {
    id: "jeppe", name: "Jeppe", title: "Købmand", model: "rogue", ...VALLEY,
    equipment: { chest: "padded_vest", legs: "cloth_trousers" },
    ...atDoor("koebmanden", 1.8, 2),
    greeting: "Alt, hvad der kan bæres, kan købes. Tag en fakkel med, hvis du skal ud efter mørkets frembrud, og en ekstra pose, hvis du regner med at komme hjem.",
    shop: ["torch", "pitch_rag", "firewood", "cloth_pouch", "leather_pack", "hiker_pack", "minor_potion", "cloth_mask", "tooth_cord", "copper_earring", "copper_ring"],
  },
  {
    id: "bodil", name: "Bodil", title: "Bager", model: "priest", ...VALLEY,
    equipment: { chest: "novice_robe", legs: "cloth_trousers" },
    ...inTown(15.5, -13, 0, 1),
    greeting: "Det dufter godt, ikke? Nyd det, for der er mel til tre dage endnu, og så er det slut.",
  },
  {
    id: "dagny", name: "Dagny", title: "Skoleholder", model: "mage", ...VALLEY,
    equipment: { chest: "simple_shirt", legs: "cloth_trousers" },
    ...atDoor("skolen", 1.6, 1.8),
    greeting: "Børnene har fri, for ingen af dem tør gå forbi kirkegården. Jeg skriver byens historie imens. Der er mere af den, end folk tror.",
  },
  {
    id: "oesten", name: "Østen", title: "Bonde på Østergård", model: "barbarian", ...VALLEY,
    equipment: { chest: "simple_shirt", legs: "simple_trousers" },
    ...inTown(198.5, 78, -1, 0.2),
    greeting: "Hører du det pusle i hveden? Det er ikke vinden. Vinden æder ikke korn.",
  },
  {
    id: "vibeke", name: "Vibeke", title: "Gårdkone på Vestergård", model: "rogue", ...VALLEY,
    equipment: { chest: "padded_vest", legs: "simple_trousers" },
    ...inTown(-147.5, 78.5, 1, -0.1),
    greeting: "Gå stille. Dyrene er urolige, og det er jeg også.",
  },
  {
    id: "sidsel", name: "Sidsel", title: "Møller", model: "priest", ...VALLEY,
    equipment: { chest: "simple_shirt", legs: "cloth_trousers" },
    ...inTown(56, -45.4, 0, 1),
    greeting: "Hjulet går, som det har gjort i hundrede år. Det er sækkene, der er noget galt med. De bliver lettere om natten.",
  },
  {
    id: "palle", name: "Palle", title: "Nattevægter", model: "knight", guard: "floddal_guard", ...VALLEY,
    equipment: { mainHand: "steel_sword", offHand: "badge_shield", chest: "chainmail", legs: "leather_leggings" },
    ...inTown(-82, 5.6, 1, -0.4),
    greeting: "Holdt! Nå, det er bare dig. Bag porten er vejen ikke sikker. Kragerne sidder mellem den og floden og venter på vogne.",
  },
  {
    id: "maren", name: "Maren", title: "Urtekone", model: "mage", ...VALLEY,
    equipment: { chest: "simple_shirt", legs: "cloth_trousers" },
    ...atDoor("urtekonen", 1.4, -2),
    greeting: "Du har sår, du ikke har fået endnu. Køb en drik, eller hjælp mig med at finde noget til at brygge den af.",
    shop: ["minor_potion", "potion"],
  },
  // --- Fagenes mestre (6.163) ---
  {
    id: "hedvig", name: "Hedvig", title: "Skrædder", model: "rogue", ...VALLEY,
    equipment: { chest: "padded_vest", legs: "cloth_trousers" },
    ...atDoor("skraedderen", 1.6, 1.8),
    greeting: "Bliv stående, lad mig se på dig. Nej, det sidder forkert over skuldrene. Hvem har dog syet det? Har du lyst til at lære det rigtigt, står klippebordet lige der.",
    shop: ["simple_shirt", "cloth_trousers", "wool_cloak", "cloth_pouch"],
  },
  {
    id: "halla", name: "Halla", title: "Tømrermester", model: "barbarian", ...VALLEY,
    equipment: { chest: "padded_vest", legs: "leather_leggings" },
    ...atDoor("toemreren", 1.6, 1.8),
    greeting: "Bank på den bjælke. Hører du, at den svarer? Så er den god. Der er en høvlebænk til den, der gider lære at lytte.",
    shop: ["wooden_shield", "apprentice_staff", "firewood"],
  },
  {
    id: "sunniva", name: "Sunniva", title: "Guldsmed", model: "mage", ...VALLEY,
    equipment: { chest: "novice_robe", legs: "cloth_trousers" },
    ...atDoor("murermesteren", 1.6, 1.8),
    greeting: "Murermesteren lejer mig sit forværelse. Han hugger de store sten, og jeg hugger de små. Mine er dyrere.",
    shop: ["copper_earring", "copper_ring", "tooth_cord"],
  },
  {
    id: "eskil", name: "Eskil", title: "Skriver og runemester", model: "mage", ...VALLEY,
    equipment: { mainHand: "apprentice_staff", chest: "novice_robe", legs: "cloth_trousers" },
    ...atDoor("skriveren", 1.6, 1.8),
    greeting: "Rør ikke ved det ark. Eller jo, men gør det pænt. Jeg skriver breve for folk om formiddagen, og om eftermiddagen skriver jeg ting, der svarer.",
  },
  {
    id: "alban", name: "Alban", title: "Præst i Floddal", model: "priest", ...VALLEY,
    equipment: { mainHand: "holy_rod", chest: "blessed_robe", legs: "cloth_trousers" },
    ...inTown(5.6, 50.6, -0.5, -1),
    greeting: "Fred være med dig. Klokken ringer for de levende. Det er de andre, der er begyndt at svare.",
  },
  {
    id: "ib", name: "Ib", title: "Graver", model: "rogue", ...VALLEY,
    equipment: { chest: "padded_vest", legs: "cloth_trousers" },
    ...atDoor("graveren", 1.6, 1.8),
    greeting: "Jeg har gravet hver eneste grav deroppe i tredive år. Aldrig før har jeg skullet grave den samme to gange.",
  },
  {
    id: "kvist", name: "Kvist", title: "Biavler", model: "rogue", ...VALLEY,
    equipment: { chest: "simple_shirt", legs: "cloth_trousers" },
    ...atDoor("biavleren", 1.6, 1.8),
    greeting: "Bierne ved, hvem der er venlig. De har ikke stukket dig endnu, så værsgo at blive stående.",
  },
  {
    id: "niels", name: "Niels", title: "Færgemand", model: "barbarian", ...VALLEY,
    equipment: { chest: "padded_vest", legs: "leather_leggings" },
    ...atDoor("baadehuset", 2, 2.4),
    greeting: "Siden broen kom, sejler jeg mest med historier. Den om Nøkken er den bedste. Desværre er den også sand.",
  },
  {
    id: "esben", name: "Esben", title: "Kusk", model: "rogue", ...VALLEY,
    equipment: { chest: "padded_vest", legs: "leather_leggings" },
    ...inTown(-4.4, -86.5, 0.4, 1),
    greeting: "Kærren kører til skovsøen og tilbage igen. Hesten er gammel, men den er klog: Den vil ikke videre end til bredden.",
  },
  {
    id: "lambert", name: "Lambert", title: "Eremit ved klosteret", model: "priest", ...VALLEY,
    equipment: { mainHand: "apprentice_staff", chest: "novice_robe", legs: "cloth_trousers" },
    ...hermit,
    greeting: "Så er der altså stadig nogen, der går ad stien. Jeg tænder dødslygten hver aften. Går den ud, finder de vej ned til jer.",
    shop: ["minor_potion", "potion", "torch", "firewood"],
  },
];

/** Et ansigt: en tilfældig, men fast person ud fra et frø, med enkelte træk valgt. */
const look = (sex: Sex, seed: number, more: Partial<Pick<Appearance, "age" | "hairColor">> & { hair?: Hair; beard?: Beard } = {}): Appearance => ({ ...randomAppearance(sex, seed), ...more });

/**
 * Udseendet for NPC'er med eget ansigt (6.137), efter NPC'ens id. De andre vises som klassens faste figur.
 * Det står i koden og ikke i databasen, fordi det kun er til at se på.
 */
export const NPC_LOOKS: Readonly<Record<string, Appearance>> = {
  asmund: look("male", 11, { hair: "skilning", beard: "fuld", hairColor: "#8d8d8d", age: 0.7 }),
  thora: look("female", 12, { hair: "hestehale", hairColor: "#7d3b1e", age: 0.3 }),
  kirstine: look("female", 13, { hair: "knolde", hairColor: "#a06a35", age: 0.4 }),
  brand: look("male", 14, { hair: "karse", beard: "lang", hairColor: "#17120f", age: 0.4 }),
  jeppe: look("male", 15, { hair: "skilning", beard: "moustache", hairColor: "#6b4423" }),
  bodil: look("female", 16, { hair: "knolde", hairColor: "#d3a861" }),
  dagny: look("female", 17, { hair: "langt", hairColor: "#3a2417", age: 0.3 }),
  oesten: look("male", 18, { hair: "ingen", beard: "fuld", hairColor: "#d3a861", age: 0.5 }),
  vibeke: look("female", 19, { hair: "hestehale", hairColor: "#6b4423", age: 0.4 }),
  sidsel: look("female", 20, { hair: "skilning", hairColor: "#e9d7ad" }),
  palle: look("male", 21, { hair: "karse", beard: "stubbe", hairColor: "#6b4423" }),
  maren: look("female", 22, { hair: "langt", hairColor: "#e8e8e8", age: 0.9 }),
  alban: look("male", 23, { hair: "ingen", beard: "gedeskaeg", hairColor: "#8d8d8d", age: 0.7 }),
  ib: look("male", 24, { hair: "langt", beard: "stubbe", hairColor: "#8d8d8d", age: 0.6 }),
  kvist: look("male", 25, { hair: "skilning", beard: "ingen", hairColor: "#a06a35" }),
  niels: look("male", 26, { hair: "karse", beard: "lang", hairColor: "#e8e8e8", age: 0.8 }),
  esben: look("male", 27, { hair: "hestehale", beard: "gedeskaeg", hairColor: "#3a2417" }),
  ...TRADE_CAMP_LOOKS,
  ...RAVEN_LOOKS,
  toke: look("male", 29, { hair: "skilning", beard: "fuld", hairColor: "#7d3b1e", age: 0.5 }),
  hedvig: look("female", 51, { hair: "knolde", hairColor: "#3a2417", age: 0.5 }),
  halla: look("female", 52, { hair: "hestehale", hairColor: "#d3a861", age: 0.4 }),
  sunniva: look("female", 53, { hair: "skilning", hairColor: "#8d8d8d", age: 0.7 }),
  eskil: look("male", 54, { hair: "langt", beard: "gedeskaeg", hairColor: "#6b4423", age: 0.5 }),
  severin: look("male", 61, { hair: "skilning", beard: "moustache", hairColor: "#8d8d8d", age: 0.65 }),
  lambert: look("male", 28, { hair: "ingen", beard: "lang", hairColor: "#e8e8e8", age: 1 }),
};
