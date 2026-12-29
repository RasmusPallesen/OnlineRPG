import { FLODDAL_EVENTS, valleyEvent, type TownEvent } from "./floddalEvents";

/**
 * Begivenheder for niveau 10-15 ved Karavanepladsen (6.142). De følger de samme regler som Floddals egne og fortæller
 * hver et stykke af det samme: orkerne prøver vejen af.
 */
export const ORC_EVENTS: readonly TownEvent[] = [
  valleyEvent("ork_vejen", "Fortrop på vejen", [11, 15], "any", { x: -606, z: 497 }, 7, [["orc_scout", 3], ["orc_warrior", 2]],
    "En flok orker er brudt ud af skoven og står midt på vejen nord for Karavanepladsen.",
    "Ulrik råber fra vagtposten: Orker på vejen! De står lige nord for Karavanepladsen og tæller vognene.", "Vejen nord for Karavanepladsen er fri igen. Orkerne fik set det, de kom for."),
  valleyEvent("ork_trommer", "Trommerne kalder", [12, 15], "night", { x: -440, z: 575 }, 7, [["orc_shaman", 3], ["orc_warrior", 1]],
    "Orkernes sejdmænd har tændt en ring af fakler i bakkerne over Karavanepladsen.",
    "Trommerne er kommet nærmere i nat. Der brænder lys i bakkerne lige over Karavanepladsen.", "Trommerne tier. Langt mod nordøst svarer en anden tromme, én gang."),
  valleyEvent("ork_hoejen", "Højen åbner sig", [10, 14], "night", { x: -345, z: 592 }, 7, [["barrow_warrior", 5]],
    "Trommerne har vækket flere af højens krigere, end den kan rumme.",
    "Stenen foran den gamle høj er væltet. Højkrigerne marcherer mod trommerne og ser ikke, hvem der står i vejen.", "Højkrigerne er gået hjem under stenene. For denne gang."),
  valleyEvent("ork_handel", "Kragernes handel", [9, 12], "any", { x: 0, z: 395 }, 7, [["crow_smuggler", 4], ["orc_scout", 1]],
    "Kragebandens smuglere mødes med en ork ved vejen vest for Karavanepladsen.",
    "En kusk svor, at han så Kragebanden trykke hånd med en ork ved vejen vest for Karavanepladsen.", "Handlen ved vejen er slut. Ingen fik det, de var blevet lovet."),
];

/** Alle Dalens faste begivenheder; serveren vælger efter spillernes niveau. */
export const VALLEY_EVENTS: readonly TownEvent[] = [...FLODDAL_EVENTS, ...ORC_EVENTS];
