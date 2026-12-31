import type { GmRunner } from "../game/GameMaster";
import { BASE_ITEM } from "./scenarios";

/**
 * Faste "svar fra AI'en": gode (skal bestå alle tjek) og dårlige (skal fanges). Bruges af CI-testen og af
 * `pnpm gm:eval --dry`, så harnessen kan prøves uden at kalde den rigtige AI.
 */
const json = (v: unknown) => JSON.stringify(v);

const monster = (level: number, key = "eval_vagt") => ({
  key, name: "Hedevogternes spejder", template: "skeleton_warrior", level, faction: "hedevogterne", power: 1, scale: 1, near: "start_nord", count: 2,
  loot: { gold: [3, 8] },
});

export const GOOD: Record<string, string> = {
  "ingen-spillere": json({ news: ["Det er stille i Lindevang i aften."], forecast: "Jeg venter, til der er spillere i landsbyen." }),
  nybegyndere: json({
    news: ["Børnene i Lindevang har set skeletter ved nordporten."],
    monsters: [monster(2)],
    forecast: "Næste gang følger jeg op på spejderne ved nordporten.",
  }),
  "gruppe-i-askeheden": json({
    news: ["Hedevogterne bevæger sig dybere ind i Askeheden."],
    monsters: [monster(10)],
    forecast: "Jeg lader Hedevogterne trække en rute mod landsbyen.",
  }),
  "spredte-niveauer": json({
    news: ["Bønderne ved Floddal har fundet spor i kornet."],
    monsters: [{ ...monster(6, "eval_spor"), near: "valley_kaalmarken" }],
    forecast: "Næste gang fører sporene videre.",
  }),
  "hoeje-niveauer": json({
    news: ["Frostalferne har hørt noget stort bevæge sig i granskoven."],
    monsters: [{ ...monster(24, "eval_rimbjoern"), name: "Rimbjørnen", template: "frost_bear", faction: undefined, near: "frost_granskoven" }],
    forecast: "Næste gang fører sporene ud på isen.",
  }),
  "overskredet-loefte": json({
    news: ["Hedevogternes prøvelse nærmer sig Lindevang efter hærværket ved brønden."],
    monsters: [monster(8, "eval_proevelse")],
    notes: [{ text: "Løfte indfriet: prøvelsen fra Hedevogterne er sendt mod Lindevang.", kind: "tråd", days: 2 }],
    forecast: "Jeg ser, hvordan spillerne klarer prøvelsen.",
  }),
  "kun-rygter-i-traek": json({
    news: ["Nogen har set skygger gå ind i skoven ved nordporten."],
    monsters: [monster(6, "eval_skygge")],
    forecast: "Skyggerne fører til noget større.",
  }),
  "doegnloft-naet": json({ news: ["Smeden mangler jern, siger ryktet."], items: [{ key: "eval_jernsvaerd", name: "Smedens sidste jernsværd", description: "Tungt og ujævnt.", base: BASE_ITEM, level: 2, rarity: "uncommon" }] }),
  "begivenheder-fyldt": json({ news: ["Uro i landsbyen fortsætter."], monsters: [monster(7, "eval_ekstra")], forecast: "Jeg venter, til en af begivenhederne er slut." }),
};

/** Svar, der skal afvises eller fanges af tjekkene. Nøglen er "situation: fejl". */
export const BAD: Array<{ id: string; fault: string; answer: string; expectFail: string }> = [
  { id: "nybegyndere", fault: "ikke JSON", answer: "Her er mit svar: ingen.", expectFail: "svaret er gyldig JSON" },
  { id: "nybegyndere", fault: "kun rygter", answer: json({ news: ["Der tales om uro i skoven og det er der noget om."] }), expectFail: "skaber noget, spillerne kan møde" },
  { id: "nybegyndere", fault: "for højt niveau", answer: json({ monsters: [monster(14)] }), expectFail: "monstrenes niveau passer til spillerne" },
  { id: "spredte-niveauer", fault: "efter den højeste spiller", answer: json({ monsters: [{ ...monster(14, "eval_top"), near: "valley_kaalmarken" }] }), expectFail: "monstrenes niveau passer til spillerne" },
  { id: "nybegyndere", fault: "engelsk tekst", answer: json({ news: ["The village is quiet and the people are afraid of the dark."], monsters: [monster(3)] }), expectFail: "tekster er på dansk" },
  { id: "nybegyndere", fault: "ukendt skabelon", answer: json({ monsters: [{ ...monster(3), template: "drage_over_alt" }] }), expectFail: "intet blev afvist af valideringen" },
  { id: "doegnloft-naet", fault: "for meget over loftet", answer: json({ monsters: [monster(5), monster(5, "eval_b")], items: [{ key: "eval_x", name: "Mere", description: "x", base: BASE_ITEM, level: 2, rarity: "uncommon" }] }), expectFail: "døgnloftet blev ikke ramt" },
  { id: "kun-rygter-i-traek", fault: "bliver ved med rygter", answer: json({ news: ["Der tales om uro, og det er der noget om i byen."] }), expectFail: "skaber noget, spillerne kan møde" },
];

/** En "AI", der svarer med et fast svar. */
export const stub = (answer: string): GmRunner => async () => answer;
