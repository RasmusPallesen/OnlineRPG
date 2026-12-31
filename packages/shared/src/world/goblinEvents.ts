import { valleyEvent, type TownEvent } from "./floddalEvents";
import { townPoint } from "./valley";

/** Mens klanerne er i krig (6.165): større slag, som man kan blande sig i på den ene eller den anden side. */
const clash = (id: string, name: string, levels: TownEvent["levels"], x: number, z: number, members: Parameters<typeof valleyEvent>[6], description: string, startNews: string, endNews: string) =>
  valleyEvent(`klanslag_${id}`, name, levels, "any", { x, z }, 11, members, description, startNews, endNews);

export const CLAN_EVENTS: readonly TownEvent[] = [
  clash("vejen", "Slaget om handelsvejen", [8, 12], 1600, 1130, [["barnas_tollman", 3], ["goblin_raider", 3], ["humbai_scout", 3], ["humbai_spear", 2]],
    "Humbai har angrebet Barnas' folk øst for handelsvejen, syd for vejposten.",
    "Toke Vejmester melder: Humbai er gået til angreb ved handelsvejen, syd for vejposten. Det er blå mod grønne, og ingen af dem betaler for skaderne.", "Slaget ved handelsvejen er forbi. Begge klaner siger, at de vandt."),
  clash("stenene", "Slaget ved Tingstenen", [10, 15], 1230, 1470, [["goblin_raider", 3], ["barnas_warrior", 3], ["humbai_spear", 4], ["humbai_seer", 1]],
    "Begge klaner har kaldt forstærkninger til grænselandet vest for Tingstenen.",
    "Der høres horn fra grænselandet. Barnas og Humbai har begge sendt bud efter flere folk til Tingstenen!", "Hornene ved Tingstenen er holdt op. Der hænger stadig to faner."),
  clash("forposten", "Barnas mod forposten", [11, 15], 1190, 1760, [["barnas_warrior", 4], ["barnas_hexer", 2], ["humbai_spear", 4], ["humbai_scout", 2]],
    "Barnas' knogleknusere vil brænde Humbais forpost af.",
    "Der stiger røg op i nord. Barnas' knogleknusere går mod Humbais forpost!", "Humbais forpost står endnu. Den lugter lidt mere af røg end før."),
];

/** Id'erne begynder sådan, så serveren kan afslutte dem, når pagten bliver brudt. */
export const PACT_EVENT_PREFIX = "goblinpagt_";
const END = "Goblinerne er trukket tilbage nordpå for denne gang. Så længe pagten holder, kommer de igen.";

/**
 * Angrebene på Floddal, mens goblinpagten varer (6.160). De kommer fra nord ad handelsvejen og over engene, langt nok
 * fra begyndernes marker til, at ingen under niveau 8 løber ind i dem. Serveren vælger dem i stedet for Dalens
 * almindelige begivenheder, når der er spillere, der kan slås med dem.
 */
export const PACT_EVENTS: readonly TownEvent[] = [
  valleyEvent(`${PACT_EVENT_PREFIX}vejen`, "Goblinpagten: Told på Floddal", [7, 10], "any", townPoint(97, 185), 7, [["barnas_tollman", 4], ["barnas_sneak", 2]],
    "Barnas' toldere er rykket ned ad handelsvejen og vil tage told ved selve byen.",
    "Toke Vejmester kommer løbende: Goblinerne er på vej ned ad handelsvejen! De har taget bommen med!", END),
  valleyEvent(`${PACT_EVENT_PREFIX}engen`, "Goblinpagten: To faner på engen", [10, 13], "any", townPoint(30, 200), 7, [["goblin_raider", 3], ["humbai_scout", 2]],
    "Barnas og Humbai står side om side på engen nord for Floddal.",
    "Nattevægteren tæller to faner på engen nord for byen: den åbne hånd og det lukkede øje. De står side om side.", END),
  valleyEvent(`${PACT_EVENT_PREFIX}stormen`, "Goblinpagten: Stormen på Floddal", [11, 30], "any", townPoint(-40, 200), 8, [["barnas_warrior", 3], ["humbai_spear", 2], ["barnas_hexer", 1]],
    "Pagtens bedste krigere samler sig nordvest for byen til et angreb.",
    "Kirkeklokken ringer storm! Pagtens krigere samler sig nordvest for Floddal!", END),
  valleyEvent(`${PACT_EVENT_PREFIX}orkerne`, "Goblinpagten: Den umage alliance", [10, 30], "any", townPoint(150, 220), 7, [["orc_warrior", 3], ["orc_scout", 1], ["goblin_raider", 3], ["humbai_spear", 2]],
    "Orkerne har holdt ord: de slås mod goblinerne ved handelsvejen. Hjælp dem, og lad være med at ramme dem.",
    "Der er trommer ved handelsvejen, men de er ikke goblinernes. Orkerne er kommet, og de slås på Floddals side!", END),
];
