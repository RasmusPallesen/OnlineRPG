import type { NpcDef } from "./npcs";
import { goblinSite } from "../world/goblins";

/** Ved en af goblinernes pladser (goblins.ts), med ansigtet mod (fx, fz). */
const at = (site: string, dx: number, dz: number, fx: number, fz: number) => {
  const s = goblinSite(site);
  return { x: s.x + dx, z: s.z + dz, rotY: Math.round(Math.atan2(fx, fz) * 100) / 100 };
};
const VALLEY = { zone: "valley" } as const;

/**
 * Folkene i historien om de to goblinfraktioner (6.160). Goblinerne og orken er vagter (6.146), fordi de så tegnes med
 * deres egen monstermodel; `model` bruges kun, hvis de skal tegnes som mennesker. Startdata.
 */
export const GOBLIN_NPCS: readonly NpcDef[] = [
  {
    id: "toke", name: "Toke", title: "Vejmester", model: "barbarian", ...VALLEY, faction: "floddal",
    equipment: { mainHand: "hand_axe", chest: "padded_vest", legs: "leather_leggings" },
    x: 1757.5, z: 142.6, rotY: 2.6,
    greeting: "Fire år har det taget at lægge den vej. Fra markvejen og helt op til dalens nordvestlige ende. Og hvem tog den i brug først? Gobliner. De kræver told på min vej, og jeg skal betale for at reparere den.",
  },
  {
    id: "zirka", name: "Zirka", title: "Humbais øje", model: "mage", guard: "humbai_leader", ...VALLEY, faction: "humbai",
    equipment: { mainHand: "wand" },
    ...at("humbailejren", 0, 9.5, 0, -1),
    greeting: "Sæt dig. Nej, ikke dér, dér sidder øjet. Humbai er ikke et navn, det er et ord. Det betyder: vi gik selv. Barnas siger, at vi stak af. Barnas siger så meget, og det meste af det koster penge.",
  },
  {
    id: "pik", name: "Pik", title: "Humbais kræmmer", model: "rogue", guard: "humbai_trader", ...VALLEY, faction: "humbai",
    equipment: {},
    ...at("humbailejren", -3.4, 2, 1, -0.4),
    greeting: "Alt her er købt! Det meste. Kig på knivene. Kig ikke på mærkerne på knivene.",
    shop: ["potion", "torch", "pitch_rag", "firewood", "leather_pack", "heath_cloak", "heath_belt"],
    shopLocked: [
      { item: "dusk_dagger", requires: [{ type: "faction", faction: "humbai", min: 300 }] },
      { item: "ash_wand", requires: [{ type: "faction", faction: "humbai", min: 300 }] },
      { item: "knights_longsword", requires: [{ type: "faction", faction: "humbai", min: 300 }] },
      { item: "reaver_axe", requires: [{ type: "faction", faction: "humbai", min: 300 }] },
    ],
  },
  {
    id: "morga", name: "Morga", title: "Orkernes udsending", model: "priest", guard: "orc_envoy", ...VALLEY, faction: "fraktionslos",
    equipment: {},
    ...at("budstenen", 2, -2.4, 0.3, -1),
    greeting: "Læg hånden på stenen, menneske. Så længe den ligger der, slår jeg ikke, og du slår ikke. Sådan gjorde de før os. De døde alligevel, men ikke den dag.",
  },
];
