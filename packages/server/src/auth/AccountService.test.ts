import { baseStandings, emptyHouseData } from "@onlinerpg/shared";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MAX_CHARACTERS_PER_ACCOUNT, NO_ATTRIBUTES, emptyQuestLog, sanitizeBank, randomAppearance, sanitizeAppearance, starterInventory } from "@onlinerpg/shared";
import { MemoryStore } from "../data/memoryStore";
import { PostgresStore } from "../data/postgresStore";
import type { Store } from "../data/store";
import { TEST_DB_WAIT_MS, lockTestDb } from "../data/testDb";
import { AccountService, ApiError } from "./AccountService";
import { hashPassword, verifyPassword } from "./password";

/**
 * Samme tests køres mod hukommelses-store og (hvis TEST_DATABASE_URL er sat)
 * mod en rigtig Postgres. Databasen tømmes før hver test.
 */
const TEST_DB = process.env.TEST_DATABASE_URL;

const backends: Array<[string, () => Promise<Store>]> = [["memory", async () => new MemoryStore()]];
if (TEST_DB) {
  backends.push([
    "postgres",
    async () => {
      const admin = postgres(TEST_DB, { max: 1, onnotice: () => {} });
      await admin`drop schema public cascade`;
      await admin`create schema public`;
      await admin.end();
      return PostgresStore.connect(TEST_DB);
    },
  ]);
}

async function expectApiError(promise: Promise<unknown>, status: number) {
  await expect(promise).rejects.toBeInstanceOf(ApiError);
  await promise.catch((err: ApiError) => expect(err.status).toBe(status));
}

describe("password", () => {
  it("verificerer kun det rigtige kodeord", async () => {
    const hash = await hashPassword("hemmeligt123");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("hemmeligt123", hash)).toBe(true);
    expect(await verifyPassword("hemmeligt124", hash)).toBe(false);
    expect(await verifyPassword("hemmeligt123", "noget-andet")).toBe(false);
  });
});

describe.each(backends)("AccountService (%s)", (name, createStore) => {
  let store: Store;
  let service: AccountService;
  const online = new Set<number>();
  const stores: Store[] = [];
  let unlock: (() => Promise<void>) | undefined;
  beforeAll(async () => {
    if (name === "postgres") unlock = await lockTestDb(TEST_DB!);
  }, TEST_DB_WAIT_MS);

  beforeEach(async () => {
    store = await createStore();
    stores.push(store);
    online.clear();
    service = new AccountService(store, (id) => online.has(id));
  });

  afterAll(async () => {
    for (const s of stores) await s.close();
    await unlock?.();
  });

  it("opretter konto og logger ind, uafhængigt af store/små bogstaver", async () => {
    const reg = await service.register("Rasmus_1", "kodeord123");
    expect(reg.account.username).toBe("Rasmus_1");
    expect(await service.authenticate(reg.token)).toEqual({ accountId: reg.account.id, username: "Rasmus_1" });

    const login = await service.login("rasmus_1", "kodeord123");
    expect(login.account.id).toBe(reg.account.id);
    expect(login.token).not.toBe(reg.token);
  });

  it("afviser taget brugernavn, ugyldigt input og forkert kodeord", async () => {
    await service.register("Freja", "kodeord123");
    await expectApiError(service.register("FREJA", "kodeord123"), 409);
    await expectApiError(service.register("ab", "kodeord123"), 400);
    await expectApiError(service.register("med mellemrum", "kodeord123"), 400);
    await expectApiError(service.register("Bo_ok", "kort"), 400);
    await expectApiError(service.login("Freja", "forkert-kode"), 401);
    await expectApiError(service.login("Findesikke", "kodeord123"), 401);
  });

  it("logger ud og afviser ukendte tokens", async () => {
    const { token } = await service.register("Sigurd", "kodeord123");
    await service.logout(token);
    expect(await service.authenticate(token)).toBeNull();
    expect(await service.authenticate("helt-forkert")).toBeNull();
    expect(await service.authenticate(undefined)).toBeNull();
  });

  it("opretter, lister og sletter figurer", async () => {
    const a = await service.register("Spiller_a", "kodeord123");
    const b = await service.register("Spiller_b", "kodeord123");
    const sa = { accountId: a.account.id, username: "Spiller_a" };
    const sb = { accountId: b.account.id, username: "Spiller_b" };

    const hero = await service.createCharacter(sa, "  åse ", "mage");
    expect(hero).toMatchObject({ name: "Åse", model: "mage", lastPlayedAt: null });
    await expectApiError(service.createCharacter(sb, "ÅSE", "knight"), 409);
    await expectApiError(service.createCharacter(sb, "Bob1", "knight"), 400);
    await expectApiError(service.createCharacter(sb, "Bobby", "dragon"), 400);
    await expectApiError(service.createCharacter(sb, "Bobby", "knight", { v: 1, sex: "drage" }), 400);
    // Udseendet gemmes renset; uden et valgt udseende er det null.
    const look = randomAppearance("female", 5);
    const c = await service.createCharacter(sb, "Bobby", "knight", { ...look, gear: { chest: { style: "kaabe" } } });
    expect((await service.store.getCharacter(sb.accountId, c.id))?.appearance).toEqual(sanitizeAppearance(look));
    expect((await service.store.getCharacter(sa.accountId, hero.id))?.appearance).toBeNull();
    await service.deleteCharacter(sb, c.id);

    expect((await service.listCharacters(sa)).map((c) => c.name)).toEqual(["Åse"]);
    expect(await service.listCharacters(sb)).toEqual([]);

    // Man kan ikke slette andres figurer eller figurer der er i spillet.
    await expectApiError(service.deleteCharacter(sb, hero.id), 404);
    online.add(hero.id);
    await expectApiError(service.deleteCharacter(sa, hero.id), 409);
    online.delete(hero.id);
    await service.deleteCharacter(sa, hero.id);
    expect(await service.listCharacters(sa)).toEqual([]);
  });

  it("begrænser antal figurer pr. konto", async () => {
    const { account } = await service.register("Samler", "kodeord123");
    const session = { accountId: account.id, username: account.username };
    const names = ["Aaa", "Bbb", "Ccc", "Ddd", "Eee", "Fff", "Ggg"];
    for (const name of names.slice(0, MAX_CHARACTERS_PER_ACCOUNT)) {
      await service.createCharacter(session, name, "rogue");
    }
    await expectApiError(service.createCharacter(session, names[MAX_CHARACTERS_PER_ACCOUNT], "rogue"), 409);
  });

  it("gemmer og indlæser position, niveau, erfaring, taske og quests", async () => {
    const { account } = await service.register("Vandrer", "kodeord123");
    const session = { accountId: account.id, username: account.username };
    const c = await service.createCharacter(session, "Vandrer", "knight");
    expect((await store.getCharacter(account.id, c.id))?.position).toBeNull();

    expect((await store.getCharacter(account.id, c.id))?.level).toBe(1);

    const position = { zone: "start", x: 12.345678901234, y: 3.25, z: -40.5, rotY: -1.234 };
    expect((await store.getCharacter(account.id, c.id))?.inventory).toBeNull();
    const inventory = starterInventory("knight");
    inventory.copper = 17;
    inventory.bag[5] = { id: "chainmail", n: 1 };
    expect((await store.getCharacter(account.id, c.id))?.quests).toBeNull();
    const quests = { active: { dark_magic: [2, 0] }, done: ["skeleton_plague"] };
    expect((await store.getCharacter(account.id, c.id))?.attributes).toBeNull();
    expect((await store.getCharacter(account.id, c.id))?.spec).toBeNull();
    expect((await store.getCharacter(account.id, c.id))?.respawnPoint).toBeNull();
    const attributes = { str: 3, res: 2, agi: 1, int: 0, wis: 0, cha: 3 };
    await store.saveCharacters([{ id: c.id, position, level: 4, xp: 123, inventory, quests, attributes, spec: "paladin", actionBar: ["stab", null, "kidney_shot"], factions: { ...baseStandings(), kryptens_dode: -1200 }, house: { house: "lysets_kamp", rep: { ...emptyHouseData().rep, lysets_kamp: 300 } }, respawnPoint: "karavanepladsen", skills: { tracking: { xp: 40, seen: ["valley_wolf"] } } }]);
    expect((await store.getCharacter(account.id, c.id))?.skills).toEqual({ tracking: { xp: 40, seen: ["valley_wolf"] } });
    expect((await store.getCharacter(account.id, c.id))?.respawnPoint).toBe("karavanepladsen");
    const loaded = await store.getCharacter(account.id, c.id);
    expect(loaded?.position).toEqual(position);
    expect(loaded?.factions).toMatchObject({ kryptens_dode: -1200 });
    expect(loaded?.house).toMatchObject({ house: "lysets_kamp", rep: { lysets_kamp: 300 } });
    expect(loaded).toMatchObject({ level: 4, xp: 123 });
    expect(loaded?.inventory).toEqual(inventory);
    expect(loaded?.quests).toEqual(quests);
    expect(loaded?.attributes).toEqual(attributes);
    expect(loaded?.spec).toBe("paladin");
    expect(loaded?.actionBar).toEqual(["stab", null, "kidney_shot"]);
    expect(loaded?.lastPlayedAt).toBeInstanceOf(Date);
    // En anden konto kan ikke hente figuren.
    expect(await store.getCharacter(account.id + 1, c.id)).toBeNull();
  });

  it("bankboksen gemmes på kontoen sammen med figuren, og enten gemmes begge dele, eller også gør ingen", async () => {
    const { account, token } = await service.register("bankkunde", "hemmeligt123");
    const session = (await service.authenticate(token))!;
    const c = await service.createCharacter(session, "Penning", "knight");
    const base = { id: c.id, position: { zone: "valley", x: 1, y: 2, z: 3, rotY: 0 }, level: 1, xp: 0, quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null, factions: baseStandings(), house: emptyHouseData(), respawnPoint: null, skills: { tracking: { xp: 0, seen: [] } } };
    const inventory = (copper: number) => ({ ...starterInventory("knight"), copper });
    expect(await store.loadBank(account.id)).toBeNull();
    const data = sanitizeBank({ copper: 70, slots: [{ id: "leather_pack", n: 1, contents: [null, { id: "potion", n: 2 }] }] });
    await store.saveCharacters([{ ...base, inventory: inventory(30) }], [{ accountId: account.id, data }]);
    expect(sanitizeBank(await store.loadBank(account.id))).toEqual(data);
    await store.saveCharacters([], [{ accountId: account.id, data: { ...data, copper: 71 } }]);
    expect(sanitizeBank(await store.loadBank(account.id)).copper).toBe(71);
    if (name === "memory") return;
    // Kontoen findes ikke: databasen afviser boksen, og så må figuren heller ikke være gemt.
    await expect(store.saveCharacters([{ ...base, inventory: inventory(999) }], [{ accountId: 999_999, data }])).rejects.toThrow();
    expect((await store.getCharacter(account.id, c.id))?.inventory?.copper).toBe(30);
  });
});
