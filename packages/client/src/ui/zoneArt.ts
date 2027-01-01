import type { ZoneId } from "@onlinerpg/shared";

/** Billedet og ordene til hver zone (public/artwork, lavet af scripts/artwork/paint.py ud fra spillets egne scener). */
export const ZONE_ART: Readonly<Record<ZoneId, { image: string; words: string }>> = {
  start: { image: "start", words: "Røgen står stille over tagene, og stierne ud af landsbyen er kun trygge til skovbrynet." },
  crypt: { image: "crypt", words: "Under Lindevang brænder der stadig lys for dem, der ikke blev liggende." },
  // Billedet er lånt fra den gamle krypt, til den nye får sit eget.
  catacombs: { image: "crypt", words: "Brødrene låste døren bag sig. Navnene tog de med ned." },
  wastes: { image: "wastes", words: "Her voksede engang korn. Nu falder der kun aske." },
  castle_ground: { image: "castle_ground", words: "Bordene er dækket, og værten har ventet længe på gæster." },
  castle_dungeon: { image: "castle_dungeon", words: "Lænkerne er ældre end slottet, og nogle af dem rører sig." },
  frost: { image: "frost", words: "Kæmperne rejste stenene. Frosten beholdt dem." },
  // Billedet er lånt, til skoven får sit eget.
  ravenwood: { image: "castle_ground", words: "Gå kun ind, hvis du er inviteret. Og svar ikke, hvis nogen kalder dit navn." },
  valley: { image: "valley", words: "Følg floden, så finder du altid tilbage til Floddal." },
};

const url = (name: string) => `${import.meta.env.BASE_URL}artwork/${name}.webp`;
export const START_ART = url("title");
export const zoneArt = (zone: ZoneId) => url(ZONE_ART[zone].image);

const kept = new Map<string, HTMLImageElement>();
/** Henter billedet på forhånd, så indlæsningsskærmen er der med det samme. */
export function preloadArt(src: string) {
  if (kept.has(src)) return;
  const img = new Image();
  img.src = src;
  kept.set(src, img);
}

/** Råd, der vises under indlæsningen. */
export const TIPS: readonly string[] = [
  "Tab vælger den nærmeste fjende foran dig. Esc fravælger.",
  "R slår auto-angreb til, så du slår med våbnet mellem evnerne.",
  "Hold højre museknap nede for at dreje kameraet hurtigt og uden musepil.",
  "F bruges til det meste: tal med folk, saml bytte op, og gå gennem porte.",
  "Tryk F ved en hjemsten, så genopstår du dér, når du dør i zonen.",
  "Monstre har deres eget faste niveau. Er en fjende for stærk, så kom igen senere.",
  "Skriv /invite og et navn for at tage en ven med i gruppen.",
  "M viser og skjuler kortet.",
  "Rul helt ind for at se verden med figurens egne øjne.",
  "En fakkel brænder ud. Begklud får den til at holde længere.",
];
