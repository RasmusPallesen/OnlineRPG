import RAPIER from "@dimforge/rapier3d-compat";
import {
  BANK_HOUSE, DOORS, FloddalPlan, Inventory, NO_ATTRIBUTES, NPCS, NavGrid, ZONES, ZonePhysics, ZoneState, buildingPlace, emptyQuestLog, sanitizeBank, starterInventory,
  type BankData,
} from "@onlinerpg/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryStore } from "../data/memoryStore";
import type { BankRecord, CharacterProgress } from "../data/store";
import { BankService, type SaveUnit } from "./BankService";
import { ZoneWorld } from "./ZoneWorld";

const ACCOUNT = 7;

/** Et lager, der husker, hvad der er gemt, og kan være nede. */
class FakeStore extends MemoryStore {
  down = false;
  /** Konti, hvis rækker databasen afviser. */
  bad = new Set<number>();
  calls: Array<{ characters: number[]; banks: number[] }> = [];
  saved = new Map<number, CharacterProgress["inventory"]>();
  boxes = new Map<number, BankData>();
  owners = new Map<number, number>();

  override async saveCharacters(updates: CharacterProgress[], banks: readonly BankRecord[] = []) {
    await Promise.resolve();
    if (this.down) throw new Error("ingen forbindelse");
    if (banks.some((b) => this.bad.has(b.accountId))) throw Object.assign(new Error("afvist"), { code: "22003" });
    this.calls.push({ characters: updates.map((u) => u.id), banks: banks.map((b) => b.accountId) });
    for (const u of updates) this.saved.set(u.id, u.inventory);
    for (const b of banks) this.boxes.set(b.accountId, b.data);
  }
  override async loadBank(accountId: number) {
    if (this.down) throw new Error("ingen forbindelse");
    return this.boxes.get(accountId) ?? null;
  }
}

function figure(id: number, accountId = ACCOUNT, copper = 0) {
  const inventory = new Inventory({ ...starterInventory("knight"), copper, bag: [] }, "knight");
  const unit = (): SaveUnit => ({ accountId, progress: { id, inventory: inventory.toJSON() } as CharacterProgress });
  return { id, inventory, unit };
}

describe("BankService", () => {
  let store: FakeStore;
  let banks: BankService;
  beforeEach(() => {
    store = new FakeStore();
    banks = new BankService(store);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("to figurer på samme konto deler boksen og ser den ændre sig med det samme", async () => {
    const [a, b] = [figure(1, ACCOUNT, 500), figure(2)];
    const seen: Record<string, BankData[]> = { a: [], b: [] };
    await banks.open(ACCOUNT, "a", (d) => seen.a!.push(d));
    await banks.open(ACCOUNT, "b", (d) => seen.b!.push(d));
    a.inventory.add("potion", 3);
    expect(banks.act(ACCOUNT, "a", { op: "deposit", copper: 200 }, a.inventory, a.unit)).toBeNull();
    expect(banks.act(ACCOUNT, "a", { op: "put", i: 0 }, a.inventory, a.unit)).toBeNull();
    expect(seen.b!.at(-1)).toMatchObject({ copper: 200, slots: expect.arrayContaining([{ id: "potion", n: 3 }]) });
    expect(banks.act(ACCOUNT, "b", { op: "withdraw", copper: 200 }, b.inventory, b.unit)).toBeNull();
    expect(banks.act(ACCOUNT, "b", { op: "take", i: 0 }, b.inventory, b.unit)).toBeNull();
    // Den første kan ikke tage det samme én gang til.
    expect(banks.act(ACCOUNT, "a", { op: "take", i: 0 }, a.inventory, a.unit)).not.toBeNull();
    expect(banks.act(ACCOUNT, "a", { op: "withdraw", copper: 1 }, a.inventory, a.unit)).not.toBeNull();
    expect([a.inventory.copper, b.inventory.copper]).toEqual([300, 200]);
    await banks.settled();
    expect(store.saved.get(1)!.copper).toBe(300);
    expect(store.saved.get(2)!.copper).toBe(200);
    expect(store.boxes.get(ACCOUNT)!.copper).toBe(0);
  });

  it("en anden konto har sin egen boks, og en lukket boks kan ikke bruges", async () => {
    const a = figure(1, ACCOUNT, 100);
    expect(banks.act(ACCOUNT, "a", { op: "deposit", copper: 5 }, a.inventory, a.unit)).not.toBeNull();
    await banks.open(ACCOUNT, "a", () => {});
    banks.act(ACCOUNT, "a", { op: "deposit", copper: 5 }, a.inventory, a.unit);
    const other: BankData[] = [];
    await banks.open(8, "x", (d) => other.push(d));
    expect(other.at(-1)!.copper).toBe(0);
    banks.close(ACCOUNT, "a");
    expect(banks.act(ACCOUNT, "a", { op: "withdraw", copper: 5 }, a.inventory, a.unit)).not.toBeNull();
    expect(a.inventory.copper).toBe(95);
  });

  it("figuren og boksen gemmes i samme kald, og boksen hentes igen fra lageret", async () => {
    const a = figure(1, ACCOUNT, 100);
    await banks.open(ACCOUNT, "a", () => {});
    banks.act(ACCOUNT, "a", { op: "deposit", copper: 60 }, a.inventory, a.unit);
    banks.close(ACCOUNT, "a");
    await banks.settled();
    expect(store.calls).toEqual([{ characters: [1], banks: [ACCOUNT] }]);
    const load = vi.spyOn(store, "loadBank");
    const seen: BankData[] = [];
    await banks.open(ACCOUNT, "a", (d) => seen.push(d));
    expect(load).toHaveBeenCalledOnce();
    expect(seen.at(-1)!.copper).toBe(60);
  });

  it("er databasen nede, går intet tabt: det gemmes næste gang, og figuren må ikke hentes imens", async () => {
    const a = figure(1, ACCOUNT, 100);
    await banks.open(ACCOUNT, "a", () => {});
    store.down = true;
    banks.act(ACCOUNT, "a", { op: "deposit", copper: 60 }, a.inventory, a.unit);
    banks.close(ACCOUNT, "a");
    expect(await banks.upToDate(1)).toBe(false);
    // Boksen er stadig i hukommelsen, så den kan åbnes med det rigtige indhold.
    const seen: BankData[] = [];
    await banks.open(ACCOUNT, "b", (d) => seen.push(d));
    expect(seen.at(-1)!.copper).toBe(60);
    store.down = false;
    expect(await banks.upToDate(1)).toBe(true);
    expect([store.saved.get(1)!.copper, store.boxes.get(ACCOUNT)!.copper]).toEqual([40, 60]);
  });

  it("kan boksen ikke hentes, er den ikke tom, men lukket, og næste forsøg virker", async () => {
    store.boxes.set(ACCOUNT, { ...sanitizeBank(null), copper: 9 });
    store.down = true;
    await expect(banks.open(ACCOUNT, "a", () => {})).rejects.toThrow();
    const a = figure(1, ACCOUNT, 100);
    expect(banks.act(ACCOUNT, "a", { op: "deposit", copper: 5 }, a.inventory, a.unit)).not.toBeNull();
    store.down = false;
    const seen: BankData[] = [];
    await banks.open(ACCOUNT, "a", (d) => seen.push(d));
    expect(seen.at(-1)!.copper).toBe(9);
  });

  it("en konto, databasen afviser, holder ikke de andre tilbage", async () => {
    const [a, b] = [figure(1, ACCOUNT, 100), figure(2, 8, 100)];
    await banks.open(ACCOUNT, "a", () => {});
    await banks.open(8, "b", () => {});
    store.bad.add(ACCOUNT);
    banks.act(ACCOUNT, "a", { op: "deposit", copper: 5 }, a.inventory, a.unit);
    banks.act(8, "b", { op: "deposit", copper: 6 }, b.inventory, b.unit);
    await banks.settled();
    expect(store.boxes.get(8)!.copper).toBe(6);
    expect(store.saved.has(1)).toBe(false);
    expect(await banks.upToDate(1)).toBe(false);
  });
});

describe("banken i Floddal (6.167)", () => {
  const zone = ZONES.valley;
  const house = buildingPlace(FloddalPlan.BUILDINGS.find((b) => b.id === "banken")!);
  const at = (x: number, z: number) => ({ x: house.x + Math.cos(house.rotY) * x + Math.sin(house.rotY) * z, z: house.z - Math.sin(house.rotY) * x + Math.cos(house.rotY) * z });

  it("man går fra gaden gennem den åbne dør til skranken, når bankøren, og kan ikke gå om bag skranken", async () => {
    await RAPIER.init();
    const physics = new ZonePhysics(RAPIER, zone);
    const world = new ZoneWorld(physics, new ZoneState({ zoneId: "valley" }), {
      combat: () => {}, heavy: () => {}, tactic: () => {}, xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {}, cast: () => {}, chat: () => {},
      quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {}, notice: () => {},
    }, [], () => 0.5);
    const street = at(0, BANK_HOUSE.d / 2 + BANK_HOUSE.porch + 1.5);
    const p = world.addPlayer(
      "p",
      { name: "p", model: "knight", level: 5, xp: 0, inventory: starterInventory("knight"), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null },
      { ...street, y: zone.height(street.x, street.z), rotY: 0 },
    );
    expect(world.bankProblem("p", "severin")).not.toBeNull();
    Object.assign(p.body.state, at(0, 1));
    expect(world.bankProblem("p", "severin")).toBeNull();
    expect(world.bankProblem("p", "asmund")).not.toBeNull();
    expect(world.bankProblem("p", "constructor")).not.toBeNull();
    expect(NPCS.severin!.bank).toBe(true);

    const nav = new NavGrid(physics.layout.filter((q) => Math.hypot(q.x - house.x, q.z - house.z) < 60), zone, { x: house.x, z: house.z, size: 60 });
    expect(nav.findPath(street, at(0, 1))).not.toBeNull();
    expect(nav.findPath(at(0, 1), at(2, -3))).toBeNull();
    // En stråle gennem døråbningen stoppes kun, mens døren er lukket.
    const from = at(0, BANK_HOUSE.d / 2 + 1);
    const ray = () => physics.castRayStatic({ x: from.x, y: house.y + 1.2, z: from.z }, { x: -Math.sin(house.rotY), y: 0, z: -Math.cos(house.rotY) }, 3);
    expect(ray()).not.toBeNull();
    physics.setOpenDoors(new Set([DOORS.floddal_bank!.id]));
    expect(ray()).toBeNull();
  }, 60_000);
});
