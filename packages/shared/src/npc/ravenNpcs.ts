import type { NpcDef } from "./npcs";
import { randomAppearance, type Appearance } from "../appearance";
import { LUMBER_YARD, SKOV_CAMP } from "../world/ravenCamp";

const round = (v: number) => Math.round(v * 100) / 100;
/** Et sted i Skovvagtens lejr: vinklen (0 = nord, 90 = vest) og afstanden fra bålet, med ansigtet ind mod det. */
function inCamp(deg: number, r: number, out = false) {
  const a = (deg / 180) * Math.PI;
  return { x: round(SKOV_CAMP.x + Math.sin(a) * r), z: round(SKOV_CAMP.z + Math.cos(a) * r), rotY: round(a + (out ? 0 : Math.PI)) };
}
const inYard = (dx: number, dz: number, tx: number, tz: number) => ({ x: LUMBER_YARD.x + dx, z: LUMBER_YARD.z + dz, rotY: round(Math.atan2(tx - dx, tz - dz)) });
/** Skovvagten er Hedevogterne, der er flyttet med: anseelsen følger med dem. */
const WATCH = { zone: "ravenwood", faction: "hedevogterne" } as const;
const GUEST = { zone: "ravenwood", faction: "floddal" } as const;

/** Folkene i Skovbrynet, niveau 12-13 (6.197). Startdata: lægges i databasen første gang. */
export const RAVEN_NPCS: readonly NpcDef[] = [
  // --- Skovvagten ---
  {
    id: "torunn", name: "Torunn", title: "Skovfoged", model: "knight", ...WATCH,
    equipment: { mainHand: "steel_sword", chest: "chainmail", legs: "leather_leggings" },
    ...inCamp(45, 12.4),
    greeting: "Så du kom ad vejen og ikke gennem træerne. Godt. Det er den første regel. Den anden er, at man er inden for gærdet, når solen går ned. Den tredje siger jeg, når du har overholdt de to første.",
  },
  {
    id: "vidar", name: "Vidar", title: "Skovvagt ved lågen", model: "knight", guard: "forest_guard", ...WATCH,
    equipment: { mainHand: "steel_sword", offHand: "badge_shield", chest: "chainmail", legs: "leather_leggings", head: "knight_helmet" },
    ...inCamp(214, 27, true),
    greeting: "Lågen er åben, til jeg ikke kan tælle træerne på den anden side af vejen. Så lukker jeg. Jeg har kun glemt det én gang, og det var ikke min skyld. Det var Livs.",
  },
  {
    id: "joar", name: "Joar", title: "Skovvagt", model: "barbarian", guard: "forest_guard", ...WATCH,
    equipment: { mainHand: "hand_axe", chest: "padded_vest", legs: "leather_leggings" },
    ...inCamp(252, 21.5),
    greeting: "Undskyld, jeg hørte dig ikke komme. Jeg sover ikke så godt. Nej, det er ikke ulvene. Ulvene er stille, når jeg sover.",
  },
  {
    id: "liv", name: "Liv", title: "Skovvagtens stifinder", model: "rogue", ...WATCH,
    equipment: { mainHand: "hunting_bow", chest: "padded_vest", legs: "leather_leggings", head: "leather_cap" },
    ...inCamp(4, 14.4),
    greeting: "Du træder på alt, der kan knække. Det gør ikke noget. Herude er det dem, der ikke larmer, man skal være bange for. Spørg bare Vidar. Ham kan man høre i Floddal.",
  },
  {
    id: "rikke", name: "Rikke", title: "Kok og proviantmester", model: "priest", ...WATCH,
    equipment: { chest: "simple_shirt", legs: "cloth_trousers" },
    ...inCamp(82, 6.6),
    greeting: "Sæt dig, du er bleg. Er det skoven eller sulten? Det ene kan jeg gøre noget ved. Tag fakler med, flere end du tror. De brænder hurtigere derinde, og jeg har holdt op med at spørge hvorfor.",
    shop: ["minor_potion", "potion", "torch", "pitch_rag", "firewood", "hiker_pack"],
  },
  // --- De handlende ---
  {
    id: "tjalfe", name: "Tjalfe", title: "Øksesmed", model: "barbarian", ...GUEST,
    equipment: { mainHand: "hand_axe", chest: "padded_vest", legs: "leather_leggings" },
    ...inCamp(255, 10),
    greeting: "Jeg kom for at slibe økser. Nu er der ingen, der henter dem. Køb noget, så jeg ikke skal kigge på dem.",
    shop: ["steel_sword", "badge_shield", "spear", "offhand_axe", "ash_wand", "ash_tome", "ash_crossbow", "ash_longbow", "chainmail", "leather_leggings", "heath_cloak", "heath_boots"],
  },
  {
    id: "henning", name: "Henning", title: "Saltsydernes opkøber", model: "mage", ...GUEST,
    equipment: { chest: "novice_robe", legs: "cloth_trousers" },
    ...inCamp(150, 9),
    greeting: "Salt, min ven! Der skal fire favne brænde til en tønde, og Sølvkysten har ikke et træ tilbage. Her står de og gør ingenting. Man kunne græde, hvis man havde tid.",
  },
  // --- Husenes udsendinge ---
  {
    id: "ser_torben", name: "Ser Torben", title: "Drageordenens udsending", model: "knight", ...GUEST,
    equipment: { mainHand: "steel_sword", chest: "chainmail", legs: "leather_leggings" },
    ...inCamp(128, 15.2),
    greeting: "Ordenen har sendt mig for at finde en vej til slottet, en hær kan gå på. Jeg har fundet vejen. Det er hæren, jeg mangler.",
  },
  {
    id: "soester_elna", name: "Søster Elna", title: "Udsending for Lysets kamp", model: "priest", ...GUEST,
    equipment: { mainHand: "holy_rod", offHand: "spellbook", chest: "blessed_robe", legs: "cloth_trousers" },
    ...inCamp(325, 15.2),
    greeting: "Fred med dig. Jeg tænder et lys for hver, der ikke er kommet hjem fra skoven. Jeg er ved at løbe tør for lys.",
  },
  {
    id: "flinke_per", name: "Flinke Per", title: "Tyvenes lavs øjne i skoven", model: "rogue", ...GUEST,
    equipment: { head: "leather_cap", chest: "padded_vest", legs: "cloth_trousers", mainHand: "worn_knife" },
    ...inCamp(163, 16.4),
    greeting: "Lavet? Nej, jeg plukker svampe. Det er derfor, jeg har tre pengekister og ingen kurv. Hvad kan jeg gøre for dig, og hvad kan du gøre for mig?",
  },
  {
    id: "leonora", name: "Leonora", title: "Gæst fra Vampyrfyrstens hof", model: "mage", ...GUEST,
    equipment: { chest: "novice_robe", legs: "cloth_trousers" },
    ...inCamp(284, 17.6),
    greeting: "Skovfogden lader mig blive, så længe jeg har spurgt om lov hver aften. Hun tror, det er hendes regel. Min herre er meget høflig, skal du vide. Han kommer aldrig uden at være inviteret.",
  },
  // --- Tømmerpladsen ---
  {
    id: "asger", name: "Asger", title: "Hugstformand", model: "barbarian", ...GUEST,
    equipment: { mainHand: "hand_axe", chest: "padded_vest", legs: "leather_leggings" },
    ...inYard(6.5, 3.6, 16, 18),
    greeting: "Tolv mand havde jeg. Nu har jeg fem, og de fire vil hjem. Vi fik dobbelt løn for de gamle ege. Man spørger ikke, hvorfor nogen betaler dobbelt. Det burde man.",
  },
  {
    id: "laust", name: "Laust", title: "Skovhugger", model: "barbarian", ...GUEST,
    equipment: { chest: "simple_shirt", legs: "cloth_trousers" },
    ...inYard(-3.4, 5.6, 4, 7),
    greeting: "Hej! Du er ikke en af dem, der er væk, vel? Nej. Det er bare noget, jeg spørger om nu.",
  },
];

const look = (sex: "male" | "female", seed: number, more: Partial<Appearance>): Appearance => ({ ...randomAppearance(sex, seed), ...more });
/** Ansigterne (se NPC_LOOKS i floddalNpcs.ts). */
export const RAVEN_LOOKS: Readonly<Record<string, Appearance>> = {
  torunn: look("female", 61, { hair: "knolde", hairColor: "#8d8d8d", age: 0.6 }),
  vidar: look("male", 62, { hair: "karse", beard: "fuld", hairColor: "#a06a35", age: 0.4 }),
  joar: look("male", 63, { hair: "langt", beard: "lang", hairColor: "#3a2417", age: 0.3 }),
  liv: look("female", 64, { hair: "hestehale", hairColor: "#7d3b1e", age: 0.2 }),
  rikke: look("female", 65, { hair: "skilning", hairColor: "#d3a861", age: 0.5 }),
  tjalfe: look("male", 66, { hair: "ingen", beard: "fuld", hairColor: "#17120f", age: 0.5 }),
  henning: look("male", 67, { hair: "skilning", beard: "moustache", hairColor: "#6b4423", age: 0.5 }),
  ser_torben: look("male", 68, { hair: "karse", beard: "stubbe", hairColor: "#d3a861", age: 0.3 }),
  soester_elna: look("female", 69, { hair: "langt", hairColor: "#e8e8e8", age: 0.8 }),
  flinke_per: look("male", 70, { hair: "skilning", beard: "gedeskaeg", hairColor: "#17120f", age: 0.4 }),
  leonora: look("female", 71, { hair: "langt", hairColor: "#17120f", age: 0.1 }),
  asger: look("male", 72, { hair: "hestehale", beard: "lang", hairColor: "#7d3b1e", age: 0.6 }),
  laust: look("male", 73, { hair: "skilning", beard: "ingen", hairColor: "#d3a861", age: 0 }),
};
