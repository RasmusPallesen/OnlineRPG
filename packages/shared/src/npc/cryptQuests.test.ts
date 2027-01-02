import { describe, expect, it } from "vitest";
import { MONSTERS } from "../combat/monsters";
import { defaultContent, sanitizeContent } from "../content";
import { ITEMS } from "../items/items";
import { LOOT_TABLES, rollLoot } from "../items/loot";
import { CATACOMBS_CAMPS } from "../world/catacombs";
import { createNavigation } from "../world/navgrid";
import { monsterSpawnPoints } from "../world/spawns";
import { ZONES } from "../world/zones";
import { CRYPT_QUESTS } from "./cryptQuests";
import { NPCS } from "./npcs";
import { QuestLog, emptyQuestLog } from "./questLog";
import { QUESTS } from "./quests";

const standing = new Map<string, number>();
for (const c of CATACOMBS_CAMPS) for (const kind of c.monsters) standing.set(kind, (standing.get(kind) ?? 0) + 1);
const nothing = { count: () => 0 };

/** En log, hvor alt til og med kongen er afleveret. */
const afterKing = () => new QuestLog({ ...emptyQuestLog(), done: ["floddal_abbeden", ...CRYPT_QUESTS.slice(0, 9).map((q) => q.id)] });

describe("Lamberts quests i krypten (6.195)", () => {
  it("alle elleve kommer uændret gennem rensningen", () => {
    const { content, warnings } = sanitizeContent(defaultContent());
    expect(warnings).toEqual([]);
    expect(CRYPT_QUESTS).toHaveLength(11);
    for (const q of CRYPT_QUESTS) expect(content.quests.find((c) => c.id === q.id), q.id).toEqual(JSON.parse(JSON.stringify(q)));
  });

  it("linjen begynder efter Den sorte abbed og er én kæde på niveau 10-15", () => {
    let before = "floddal_abbeden";
    for (const q of CRYPT_QUESTS.slice(0, 9)) {
      expect([q.requires, q.giver], q.id).toEqual([before, "lambert"]);
      expect(q.level, q.id).toBeGreaterThanOrEqual(Math.max(10, QUESTS[before]!.level));
      before = q.id;
    }
    for (const q of CRYPT_QUESTS.slice(9)) expect([q.requires, q.level], q.id).toEqual([before, 15]);
  });

  it("hver quest kan klares: fjenderne står der, stederne kan nås, og belønningen passer til niveauet", () => {
    const navs = { catacombs: createNavigation(ZONES.catacombs.layout(), ZONES.catacombs), valley: createNavigation(ZONES.valley.layout(), ZONES.valley) };
    for (const q of CRYPT_QUESTS) {
      expect(NPCS[q.giver]?.zone, q.id).toBe("valley");
      for (const o of q.objectives) {
        if (o.type === "kill") {
          // Nok af dem på én gang, så man ikke skal vente på, at de kommer igen.
          expect(standing.get(o.monster) ?? 0, `${q.id}: ${o.monster}`).toBeGreaterThanOrEqual(o.count);
          expect(MONSTERS[o.monster]!.level, `${q.id}: ${o.monster}`).toBeLessThanOrEqual(q.level);
        }
        if (o.type === "collect") expect(LOOT_TABLES.last_scribe!.entries.some((e) => e.items.includes(o.item) && e.chance === 1)).toBe(true);
        if (o.type === "visit") {
          expect(navs[o.zone as keyof typeof navs].isBlocked(o.x, o.z), `${q.id}: ${o.label}`).toBe(false);
          // Kryptens rum kan nås (catacombs.test.ts); her er det nok, at der er en vej fra den nærmeste fjende.
          if (o.zone === "catacombs") {
            const far = (p: { x: number; z: number }) => Math.hypot(p.x - o.x, p.z - o.z);
            const near = monsterSpawnPoints(CATACOMBS_CAMPS).reduce((a, b) => (far(b) < far(a) ? b : a));
            expect(navs.catacombs.findPath(near, o), `${q.id}: vej til ${o.label}`).not.toBeNull();
          }
          expect(o.found, `${q.id}: ${o.label}`).toBeTruthy();
        }
      }
      for (const id of [...(q.rewards.choose ?? []), ...(q.rewards.items ?? []).map((i) => i.id)]) {
        expect(ITEMS[id], `${q.id}: ${id}`).toBeDefined();
        expect(ITEMS[id]!.level, `${q.id}: ${id}`).toBeLessThanOrEqual(q.level + 2);
      }
    }
  }, 60_000);

  it("Navnebogen falder kun for den, der leder efter den", () => {
    const roll = (...done: string[]) => rollLoot("last_scribe", "knight", () => 0, { level: 14, questDone: (q) => done.includes(q), hasKey: () => false, standing: () => 0 }).items.some((i) => i.id === "name_book");
    expect(roll()).toBe(false);
    expect(roll("krypten_aander")).toBe(true);
    expect(roll("krypten_aander", "krypten_skriver")).toBe(false);
  });

  it("bogen kan kun gives til én: den anden quest falder ud af loggen og kan ikke tages igen", () => {
    for (const [mine, other] of [["krypten_alban", "krypten_eskil"], ["krypten_eskil", "krypten_alban"]] as const) {
      const log = afterKing();
      expect([log.accept(mine, 15), log.accept(other, 15)]).toEqual([null, null]);
      log.complete(mine);
      expect(log.active[other]).toBeUndefined();
      expect(log.status(other, 15, nothing)).toBe("locked");
      expect(log.accept(other, 15)).toBe("locked");
    }
  });
});
