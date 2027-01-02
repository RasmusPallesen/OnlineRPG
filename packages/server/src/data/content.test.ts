import { MONSTERS } from "@onlinerpg/shared";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  ACCESSORY_TIERS,
  NPCS,
  accessoryLoot,
  QUESTS,
  applyContent,
  defaultContent,
  rollLoot,
  sanitizeContent,
  type GameContent,
} from "@onlinerpg/shared";
import { MemoryStore } from "./memoryStore";
import { PostgresStore } from "./postgresStore";
import type { Store } from "./store";
import { TEST_DB_WAIT_MS, lockTestDb } from "./testDb";

const TEST_DB = process.env.TEST_DATABASE_URL;
/** Slottets og frostalfernes NPC'er: deres quests tæller ikke med i de ældre forventninger (de har egne tests i shared). */
const CASTLE_GIVERS = ["aksel", "anselm", "ylvara", "thalion", "eirlin", "ebbe", "renfield"];
/** Fangekælderens quests (niveau 20-25, 6.98) gives også af husenes udsendinge; de har egne tests i shared. Det samme gælder Floddals (6.139) og Jernborgens (6.155) samt fagenes (6.163) , kryptens (6.195) og Ravneskovens (6.197). */
const older = (q: { id: string; giver: string; level: number }) => !CASTLE_GIVERS.includes(q.giver) && q.level < 20 && !q.id.startsWith("floddal_") && !q.id.startsWith("karavane_") && !q.id.startsWith("jern_") && !q.id.startsWith("goblin_") && !q.id.startsWith("fag_") && !q.id.startsWith("krypten_") && !q.id.startsWith("skov_") && !["kongens_rustning", "askekronen"].includes(q.id);

const load = async (store: Store) => sanitizeContent(await store.loadContent());

/** Postgres leverer rækkerne i en anden rækkefølge end koden; kun indholdet skal være det samme. */
const ordered = (c: GameContent): GameContent => ({
  monsters: [...c.monsters].sort((a, b) => a.kind.localeCompare(b.kind)),
  npcs: [...c.npcs].sort((a, b) => a.id.localeCompare(b.id)),
  quests: c.quests,
  gates: [...c.gates].sort((a, b) => a.id.localeCompare(b.id)),
  loot: [...c.loot].sort((a, b) => a.kind.localeCompare(b.kind)),
  gear: [...c.gear].sort((a, b) => `${a.kind}${a.slot}`.localeCompare(`${b.kind}${b.slot}`)),
  spawns: [...c.spawns].sort((a, b) => a.id.localeCompare(b.id)),
});

describe("indhold i databasen (memory)", () => {
  it("starter med spillets startdata, og alt består rensningen", async () => {
    const { content, warnings } = await load(new MemoryStore());
    expect(warnings).toEqual([]);
    expect(content).toEqual(defaultContent());
  });
});

describe.skipIf(!TEST_DB)("indhold i databasen (postgres)", () => {
  const stores: Store[] = [];
  const sql = postgres(TEST_DB ?? "postgres://unused", { max: 1, onnotice: () => {} });

  const fresh = async () => {
    await sql`drop schema public cascade`;
    await sql`create schema public`;
    const store = await PostgresStore.connect(TEST_DB!);
    stores.push(store);
    return store;
  };

  afterEach(() => applyContent(defaultContent()));
  let unlock: (() => Promise<void>) | undefined;
  beforeAll(async () => {
    unlock = await lockTestDb(TEST_DB!);
  }, TEST_DB_WAIT_MS);
  afterAll(async () => {
    for (const s of stores) await s.close();
    await sql.end();
    await unlock?.();
  });

  it("migrationen lægger startdata i tabellerne, og de læses tilbage uændret", async () => {
    const store = await fresh();
    const { content, warnings } = await load(store);
    expect(warnings).toEqual([]);
    expect(ordered(content)).toEqual(ordered(defaultContent()));
    const [counts] = await sql<{ npcs: number; quests: number; loot: number; gear: number }[]>`
      select (select count(*) from npcs)::int as npcs, (select count(*) from quests)::int as quests,
             (select count(*) from loot_tables)::int as loot, (select count(*) from monster_gear)::int as gear`;
    expect(counts).toMatchObject({ npcs: 66, quests: 156, loot: Object.keys(MONSTERS).length });
    expect(counts!.gear).toBeGreaterThan(10);
  });

  it("det man ændrer i tabellerne, bliver ved med at gælde (også efter en genstart)", async () => {
    const store = await fresh();
    await sql`update npcs set name = 'Astrid', greeting = 'Goddag!' where id = 'ingrid'`;
    await sql`update quests set objectives = '[{"type":"kill","monster":"skeleton_minion","count":2}]'::jsonb where id = 'skeleton_plague'`;
    await sql`update loot_tables set gold_min = 50, gold_max = 50, entries = '[{"items":["potion"],"chance":1}]'::jsonb where monster_kind = 'skeleton_minion'`;
    await sql`delete from monster_gear where monster_kind = 'skeleton_warrior'`;
    await store.close();
    const again = await PostgresStore.connect(TEST_DB!); // kører ikke startdata igen
    stores.push(again);
    const { content, warnings } = await load(again);
    expect(warnings).toEqual([]);
    applyContent(content);
    expect(NPCS.ingrid).toMatchObject({ name: "Astrid", greeting: "Goddag!" });
    expect(QUESTS.skeleton_plague!.objectives).toEqual([{ type: "kill", monster: "skeleton_minion", count: 2 }]);
    expect(rollLoot("skeleton_minion", "knight", () => 0)).toEqual({ copper: 50 * 35, items: [{ id: "potion", n: 1 }] });
    expect(content.gear.some((g) => g.kind === "skeleton_warrior")).toBe(false);
  });

  it("monstre styres af tabellen: ændrede stats gælder, og en ny række (med bytte og spawn) virker uden kodeændringer", async () => {
    const store = await fresh();
    const [counts] = await sql<{ n: number }[]>`select count(*)::int as n from monsters`;
    expect(counts!.n).toBe(Object.keys(MONSTERS).length);
    await sql`update monsters set max_hp = 777, xp = 55, level = 2 where id = 'skeleton_minion'`;
    await sql`insert into monsters (id, name, faction, level, max_hp, damage_min, damage_max, attack_range, attack_interval, aggro_radius, xp, attack_animation, model, scale, rare_variant, rare_chance)
              values ('grave_hound', 'Gravhund', 'kryptens_dode', 3, 90, 5, 8, 2.2, 1.5, 9, 60, '1H_Melee_Attack_Chop', 'skeleton_minion', 0.8, 'grave_hound_rare', 0.1),
                     ('grave_hound_rare', 'Alfahunden', 'kryptens_dode', 4, 220, 8, 12, 2.2, 1.5, 9, 180, '1H_Melee_Attack_Chop', 'skeleton_minion', 1.1, null, null)`;
    await sql`insert into loot_tables (monster_kind, gold_min, gold_max, entries) values ('grave_hound', 1, 3, '[{"items":["potion"],"chance":1}]'::jsonb)`;
    await sql`insert into spawns (id, zone, x, z, radius, mode, members, max) values ('hundehul', 'start', 5, 5, 2, 'fixed', '[{"kind":"grave_hound","count":2}]'::jsonb, 2)`;
    await sql`delete from monsters where id = 'skeleton_warrior'`; // slettes: dets bytte og spawns fjernes med en advarsel
    await store.close();
    const again = await PostgresStore.connect(TEST_DB!); // lægger ikke det slettede monster tilbage
    stores.push(again);
    const { content, warnings } = await load(again);
    applyContent(content);
    expect(MONSTERS.skeleton_minion).toMatchObject({ maxHp: 777, xp: 55, level: 2 });
    expect(MONSTERS.grave_hound).toMatchObject({ name: "Gravhund", scale: 0.8, rareVariant: "grave_hound_rare", rareChance: 0.1 });
    expect(MONSTERS.skeleton_warrior).toBeUndefined();
    expect(rollLoot("grave_hound", "knight", () => 0).items).toEqual([{ id: "potion", n: 1 }]);
    expect(content.spawns.find((r) => r.id === "hundehul")?.members).toEqual([{ kind: "grave_hound", count: 2 }]);
    expect(content.spawns.some((r) => r.members.some((m) => m.kind === "skeleton_warrior"))).toBe(false);
    expect(warnings.some((w) => w.includes("skeleton_warrior"))).toBe(true);
  });

  it("ny startdata når ind i en eksisterende database, men slettede rækker kommer ikke tilbage", async () => {
    const store = await fresh();
    // Som en database fra før progressionen: de nye rækker findes ikke, og de er ikke registreret som lagt.
    await sql`delete from quests where id = 'kongens_rustning'`;
    await sql`delete from content_seeds where id = 'kongens_rustning'`;
    await sql`delete from quests where id in ('kings_end', 'crypt_cleansing', 'captains_key')`;
    await sql`delete from npcs where id = 'eira'`;
    await sql`delete from gates`;
    await sql`delete from loot_tables where monster_kind in ('skeleton_captain', 'skeleton_king')`;
    await sql`delete from content_seeds where kind = 'gate' or id in ('kings_end', 'crypt_cleansing', 'captains_key', 'eira', 'skeleton_captain', 'skeleton_king') or id like 'skeleton_captain:%' or id like 'skeleton_king:%'`;
    // En række, spilleren selv har slettet (og som derfor står registreret), må ikke komme tilbage.
    await sql`delete from quests where id = 'bones_for_the_forge'`;
    await store.close();
    const again = await PostgresStore.connect(TEST_DB!);
    stores.push(again);
    const { content, warnings } = await load(again);
    expect(warnings).toEqual([]);
    expect(content.quests.filter(older).map((q) => q.id)).toEqual(["skeleton_plague", "dark_magic", "drageordenens_prove", "kultens_bud", "lysets_udsendte", "lavets_gaeld", "hedevagt", "snigskytterne", "nekromantens_krystaller", "askefyrstens_fald", "captains_key", "crypt_cleansing", "kings_end"]);
    expect(content.npcs.some((n) => n.id === "eira")).toBe(true);
    expect(content.gates.map((g) => g.id).sort()).toEqual(["black_door", "black_door_exit", "castle_entrance", "castle_exit", "catacombs_entrance", "catacombs_exit", "catacombs_king_exit", "cellar_down", "cellar_up", "crypt_entrance", "crypt_exit", "crypt_inner", "crypt_inner_exit", "frost_exit", "frost_pass", "library_door", "library_door_exit", "ravenwood_entrance", "ravenwood_exit", "valley_cart_north", "valley_cart_south", "valley_exit", "valley_pass", "wastes_entrance", "wastes_exit"]);
    expect(content.loot.map((l) => l.kind)).toContain("skeleton_king");
    // En genstart til lægger intet nyt.
    await again.close();
    const third = await PostgresStore.connect(TEST_DB!);
    stores.push(third);
    expect((await load(third)).content.quests).toHaveLength(155);
  });

  it("migrationen flytter kryptens porte til den nye zone, men rører ikke en port, der er ændret i hånden", async () => {
    const store = await fresh();
    // Som en database fra før krypten blev en zone for sig: portene står ved den gamle mur.
    // Frostplateauets, dalens og klosterkryptens porte fandtes ikke dengang (frost_exit står i zonen frost og giver ingen mening uden zonekolonnen).
    await sql`delete from gates where id like 'frost_%' or id like 'valley_%' or id like 'catacombs_%' or id like 'ravenwood_%'`;
    await sql`alter table gates drop column zone, drop column to_zone`;
    await sql`delete from schema_migrations where version = 11`;
    await sql`update gates set x = 56, z = 24, to_x = -34, to_z = -31 where id = 'crypt_exit'`;
    await sql`update gates set x = 56, z = 52, to_x = 56, to_z = 57 where id = 'crypt_inner'`;
    await sql`update gates set to_x = 56, to_z = 30 where id = 'crypt_entrance'`;
    // Én port, som spilleren selv har flyttet, må blive stående.
    await sql`update gates set x = 12, z = 34, to_x = 56, to_z = 46 where id = 'crypt_inner_exit'`;
    await store.close();
    const again = await PostgresStore.connect(TEST_DB!);
    stores.push(again);
    const { content, warnings } = await load(again);
    expect(warnings).toEqual([]);
    const gate = (id: string) => content.gates.find((g) => g.id === id)!;
    expect(gate("crypt_entrance")).toMatchObject({ toZone: "crypt", toX: 0, toZ: -55 });
    expect(gate("crypt_exit")).toMatchObject({ zone: "crypt", x: 0, z: -58.5, toZone: "start", toX: -34, toZ: -31 });
    expect(gate("crypt_inner")).toMatchObject({ zone: "crypt", x: 0, z: 45.5, toX: 0, toZ: 52.5 });
    expect(gate("crypt_inner_exit")).toMatchObject({ x: 12, z: 34 });
    expect(gate("crypt_inner_exit").zone).toBeUndefined();
  });

  it("migration 29 giver eksisterende bytte og butikker udstyret til de nye pladser, én gang", async () => {
    const store = await fresh();
    // Som en database fra før de nye pladser: ingen linje med dem i byttet, ingen af dem i butikkerne.
    const all = ACCESSORY_TIERS.flatMap((t) => t.items);
    await sql`update loot_tables set entries = coalesce((select jsonb_agg(e) from jsonb_array_elements(entries) e
      where not (e->'items') ?| ${all}::text[]), '[]'::jsonb)`;
    await sql`update npcs set shop = (select coalesce(jsonb_agg(i), '[]'::jsonb) from jsonb_array_elements(shop) i
      where not (i #>> '{}') = any(${all}::text[])) where shop is not null`;
    await sql`update loot_tables set entries = '[{"items":["bone"],"chance":1}]'::jsonb where monster_kind = 'skeleton_minion'`;
    await sql`delete from schema_migrations where version = 29`;
    await store.close();
    // To starter, hvor migrationen køres begge gange: anden gang må intet komme dobbelt.
    for (let run = 0; run < 2; run++) {
      const again = await PostgresStore.connect(TEST_DB!);
      const { content, warnings } = await load(again);
      await sql`delete from schema_migrations where version = 29`;
      await again.close();
      expect(warnings).toEqual([]);
      const loot = (kind: string) => content.loot.find((l) => l.kind === kind)!.entries;
      expect(loot("skeleton_minion")).toEqual([{ items: ["bone"], chance: 1 }, accessoryLoot(1)]);
      for (const l of content.loot) {
        const m = content.monsters.find((x) => x.kind === l.kind);
        if (!m) continue;
        const lines = l.entries.filter((e) => e.items.some((i) => all.includes(i)));
        expect(lines, l.kind).toEqual(m.faction === "plateauets_dyr" ? [] : [accessoryLoot(m.level, !!(m.elite || m.rare))]);
      }
      const shop = (id: string) => content.npcs.find((n) => n.id === id)!.shop!;
      expect(shop("gunnar").filter((i) => all.includes(i))).toEqual(["padded_shoulders", "wool_cloak", "leather_bracers", "work_gloves", "leather_belt", "walking_boots"]);
      expect(shop("bertil").filter((i) => all.includes(i))).toEqual(["cloth_mask", "tooth_cord", "copper_earring", "copper_ring"]);
    }
  });

  it("en ødelagt række fjernes med en advarsel i stedet for at vælte alt", async () => {
    const store = await fresh();
    await sql`update quests set rewards = '{"xp":"meget","gold":1}'::jsonb where id = 'bones_for_the_forge'`;
    await sql`update npcs set shop = '["potion","findes_ikke"]'::jsonb where id = 'bertil'`;
    const { content, warnings } = await load(store);
    expect(content.quests.filter(older).map((q) => q.id)).toEqual(["skeleton_plague", "dark_magic", "captains_key", "crypt_cleansing", "kings_end", "drageordenens_prove", "kultens_bud", "lysets_udsendte", "lavets_gaeld", "hedevagt", "snigskytterne", "nekromantens_krystaller", "askefyrstens_fald"]);
    expect(content.npcs.find((n) => n.id === "bertil")!.shop).toEqual(["potion"]);
    expect(warnings.join("\n")).toContain("bones_for_the_forge");
    expect(warnings.join("\n")).toContain("findes_ikke");
  });

  it("migration 45 tager det sjældne ud af butikkerne, og en gammel pung får samme værdi (6.165)", async () => {
    const store = await fresh();
    const old = [{ item: "wight_helm", requires: [] }, { item: "ash_crown", requires: [] }];
    await sql`update npcs set shop_locked = ${JSON.stringify(old)}::text::jsonb where id = 'rolf'`;
    await sql`update npcs set shop_locked = '[{"item":"bone_plate","requires":[]}]'::jsonb where id = 'eira'`;
    await sql`update quests set offer = 'Hans segl vil åbne mine bedste varer for dig.' where id = 'kings_end'`;
    await sql`delete from schema_migrations where version = 45`;
    await store.close();
    const again = await PostgresStore.connect(TEST_DB!);
    stores.push(again);
    const { content, warnings } = await load(again);
    expect(warnings).toEqual([]);
    expect(content.npcs.find((n) => n.id === "rolf")!.shopLocked!.map((e) => e.item)).toEqual(["wight_helm"]);
    expect(content.npcs.find((n) => n.id === "eira")!.shopLocked ?? []).toEqual([]);
    expect(content.quests.find((q) => q.id === "kings_end")!.offer).toBe("Hans segl vil åbne mit kammer for dig.");
  });

  it("databasen sikrer, at en quest har en giver, der findes", async () => {
    await fresh();
    await expect(sql`delete from npcs where id = 'ingrid'`).rejects.toThrow();
    await expect(sql`update quests set requires = 'findes_ikke' where id = 'dark_magic'`).rejects.toThrow();
  });
});
