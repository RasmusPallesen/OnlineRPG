import { describe, expect, it } from "vitest";
import { MONSTERS } from "../combat/monsters";
import { QUESTS } from "../npc/quests";
import { DEFAULT_GATES, gateZone } from "../progression";
import { NavGrid } from "./navgrid";
import { monsterSpawnPoints } from "./spawns";
import { ZONES, ZONE_IDS, isZoneId, zoneRoomName } from "./zones";

const crypt = ZONES.crypt;
const nav = new NavGrid(crypt.layout(), crypt);
const gate = (id: string) => DEFAULT_GATES.find((g) => g.id === id)!;
const arrival = { x: gate("crypt_entrance").toX, z: gate("crypt_entrance").toZ };

describe("zoner", () => {
  it("hver zone har et rum med eget navn, og startzonen hedder som altid", () => {
    expect(zoneRoomName("start")).toBe("zone");
    expect(new Set(ZONE_IDS.map(zoneRoomName)).size).toBe(ZONE_IDS.length);
    expect(isZoneId("crypt")).toBe(true);
    expect(isZoneId("hell")).toBe(false);
  });

  it("alle zoner har et frit startpunkt", () => {
    for (const id of ZONE_IDS) {
      const zone = ZONES[id];
      const n = new NavGrid(zone.layout(), zone);
      expect(n.isBlocked(zone.spawn.x, zone.spawn.z)).toBe(false);
    }
  });
});

describe("krypten", () => {
  it("alle monstre står frit og kan nås fra indgangen (kongen kun gennem porten)", () => {
    for (const p of monsterSpawnPoints(crypt.camps)) {
      expect(nav.isBlocked(p.x, p.z), `${p.kind} ved ${p.x.toFixed(1)},${p.z.toFixed(1)}`).toBe(false);
      if (p.kind === "skeleton_king") continue;
      expect(nav.findPath(arrival, p), `${p.kind} ved ${p.x.toFixed(1)},${p.z.toFixed(1)}`).not.toBeNull();
    }
  });

  it("kongen kan nås fra kongens sal, men ikke fra resten af krypten", () => {
    const king = monsterSpawnPoints(crypt.camps).find((p) => p.kind === "skeleton_king")!;
    const inner = gate("crypt_inner");
    expect(nav.findPath({ x: inner.toX, z: inner.toZ }, king)).not.toBeNull();
    expect(nav.findPath(arrival, king)).toBeNull();
  });

  it("vestgangen og østgangen mødes i Korshallen, så man kan gå rundt i en sløjfe", () => {
    // Fra gangen mod Korshallens vestdør til østdøren findes en vej, og den går ikke tilbage gennem skibet.
    const path = nav.findPath({ x: -34, z: 21 }, { x: 34, z: 23 })!;
    expect(path).not.toBeNull();
    expect(path.every((p) => p.z > 5)).toBe(true);
    // Og fra Benhuset til Gravkammeret findes både en vej gennem skibet og én hele vejen om.
    expect(nav.findPath({ x: -34, z: -33 }, { x: 33, z: -22 })).not.toBeNull();
  });

  it("portene står og lander på frie steder, og hører til den rigtige zone", () => {
    for (const g of DEFAULT_GATES.filter((x) => gateZone(x) === "crypt")) {
      expect(nav.isBlocked(g.x, g.z), `${g.id} står i en mur`).toBe(false);
    }
    for (const g of DEFAULT_GATES.filter((x) => (x.toZone ?? gateZone(x)) === "crypt")) {
      expect(nav.isBlocked(g.toX, g.toZ), `${g.id} lander i en mur`).toBe(false);
    }
    expect(gateZone(gate("crypt_entrance"))).toBe("start");
    expect(gate("crypt_entrance").toZone).toBe("crypt");
    expect(gateZone(gate("crypt_exit"))).toBe("crypt");
    expect(gate("crypt_exit").toZone).toBe("start");
    // Portene til kongens sal ligger i krypten og bliver i den.
    expect(gate("crypt_inner").toZone).toBeUndefined();
    expect(gate("crypt_inner_exit").toZone).toBeUndefined();
  });

  it("der er nok krigere og magikere til questen \"Rens krypten\"", () => {
    const count = (kind: string) => monsterSpawnPoints(crypt.camps).filter((p) => p.kind === kind).length;
    for (const o of QUESTS.crypt_cleansing!.objectives) {
      if (o.type === "kill") expect(count(o.monster), o.monster).toBeGreaterThanOrEqual(o.count);
    }
    expect(MONSTERS.skeleton_king).toBeDefined();
  });

  it("zonen rummer alle rekvisitter", () => {
    const half = crypt.size / 2 - 4;
    for (const p of crypt.layout()) {
      expect(Math.abs(p.x)).toBeLessThan(half);
      expect(Math.abs(p.z)).toBeLessThan(half);
    }
  });
});
