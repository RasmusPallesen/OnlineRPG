import type { QuestDef } from "./quests";

/**
 * STARTDATA: det sjældne og episke, der før kunne købes, skal nu fortjenes (6.165). Hver quest hører til den
 * handelsmand, der solgte tingen, og kræver det samme som varen gjorde.
 */
export const MERIT_QUESTS: readonly QuestDef[] = [
  {
    id: "kongens_rustning",
    name: "Kongens rustning",
    giver: "eira",
    level: 7,
    requires: "crypt_cleansing",
    requirements: [{ type: "key", item: "kings_seal" }],
    offer:
      "Seglet åbner mere end døre. Kongens rustning ligger i mit kammer, men den husker ham endnu. Otte mørke krystaller kan tage mindet ud af den. Bring mig dem, så er ét stykke dit. Resten må blive liggende.",
    progress: "Otte mørke krystaller. Magikerne i krypten bærer dem.",
    complete: "Der. Nu er det kun ben og smedearbejde. Vælg ét stykke, og bær det bedre, end han gjorde.",
    summary: "Eira vil have otte mørke krystaller for et stykke af Skeletkongens rustning.",
    objectives: [{ type: "collect", item: "dark_crystal", count: 8 }],
    rewards: { xp: 350, gold: 0, choose: ["bone_plate", "bone_greaves", "bone_crown"] },
  },
  {
    id: "askekronen",
    name: "Askekronen",
    giver: "rolf",
    level: 11,
    requirements: [{ type: "faction", faction: "hedevogterne", min: 1100 }],
    offer:
      "Jeg har haft den liggende længe. En krone af aske og jern. Den er ikke til salg, og slet ikke til en, der ikke har stået derude. Fæld seks af hordens riddere, så ved jeg, hvem jeg giver den til.",
    progress: "Seks riddere. De står ikke stille og venter.",
    complete: "Jeg hørte dem falde helt herfra. Her. Den har ventet på nogen som dig.",
    summary: "Rolf vil have seks skeletriddere nedkæmpet, før han giver slip på Askekronen.",
    objectives: [{ type: "kill", monster: "skeleton_knight", count: 6 }],
    rewards: { xp: 900, gold: 40, items: [{ id: "ash_crown", n: 1 }] },
  },
  {
    id: "nordlyset_i_foret",
    name: "Nordlyset i foret",
    giver: "eirlin",
    level: 24,
    requires: "bjoernepelse",
    requirements: [{ type: "faction", faction: "frostalferne", min: 750 }],
    offer:
      "Jeg har kun syet nordlyset ind i et stykke tøj få gange i mit liv, og aldrig for guld. For en ven af lunden gør jeg det gerne. Jeg skal bruge tolv rimkrystaller og femten gange frostessens. Det tager tid at samle, og det skal det.",
    progress: "Tolv rimkrystaller og femten frostessens. Skynd dig ikke.",
    complete: "Læg det her. Se, det lyser allerede. Bær det, når himlen er mørk, så ved du, at vi tænker på dig.",
    summary: "Eirlin vil sy nordlyset ind i en dragt til dig for tolv rimkrystaller og femten frostessens.",
    objectives: [
      { type: "collect", item: "rime_crystal", count: 12 },
      { type: "collect", item: "frost_essence", count: 15 },
    ],
    rewards: {
      xp: 5000,
      gold: 0,
      classItem: { knight: "giantsteel_plate", barbarian: "northlight_jerkin", rogue: "northlight_jerkin", mage: "aurora_mantle", priest: "aurora_mantle" },
      factions: { frostalferne: 50 },
    },
  },
];
