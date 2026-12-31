import { EventEmitter } from "node:events";
import { ITEMS, MONSTERS, NPCS, QUESTS, ZONES, isNeutral, normalizePlayerName, npcZone, parseChat, sanitizeAttributes, sanitizeInventory, sanitizeQuestLog, sanitizeSpec } from "@onlinerpg/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountService } from "../auth/AccountService";
import { MemoryStore } from "../data/memoryStore";
import type { PlayerEntity } from "../game/PlayerEntity";
import { OnlineCharacters } from "../rooms/OnlineCharacters";
import { BotManager, botsAllowed, type BotProcess } from "./BotManager";
import type { ToBots } from "./protocol";
import { BOT_NAMES, MAX_BOTS, botPlans, botProgress, botUsername } from "./roster";
import { campLevel, campsFor, homeFor, questFits, questsBehind } from "./world";

describe("bots må kun findes på en udviklers egen maskine", () => {
  it("aldrig i produktion, og aldrig mod en database på en anden maskine", () => {
    expect(botsAllowed({ NODE_ENV: "production" })).toBe(false);
    expect(botsAllowed({ NODE_ENV: "production", DATABASE_URL: "postgres://rpg:rpg@localhost:5432/rpg" })).toBe(false);
    expect(botsAllowed({ DATABASE_URL: "postgres://rpg:x@db:5432/rpg" })).toBe(false);
    expect(botsAllowed({ DATABASE_URL: "postgres://rpg:x@rpg.example.com/rpg" })).toBe(false);
    expect(botsAllowed({ DATABASE_URL: "ikke en adresse" })).toBe(false);
  });
  it("lokalt med eller uden database", () => {
    expect(botsAllowed({})).toBe(true);
    expect(botsAllowed({ DATABASE_URL: "postgres://rpg:rpg@localhost:5432/rpg" })).toBe(true);
    expect(botsAllowed({ DATABASE_URL: "postgres://rpg:rpg@127.0.0.1:5432/rpg" })).toBe(true);
  });
});

describe("holdet", () => {
  const plans = botPlans(20);

  it("er 20 på niveau 1-15 i alle klasser, og nogle er i grupper på tre", () => {
    expect(plans).toHaveLength(20);
    expect(plans[0]!.level).toBe(1);
    expect(plans.at(-1)!.level).toBe(15);
    expect(new Set(plans.map((p) => p.model)).size).toBe(5);
    const leaders = new Set(plans.flatMap((p) => p.leader ?? []));
    expect(leaders.size).toBe(3);
    for (const l of leaders) expect(plans.filter((p) => p.leader === l)).toHaveLength(3);
  });

  it("navne og brugernavne er gyldige og forskellige", () => {
    expect(new Set(BOT_NAMES).size).toBe(MAX_BOTS);
    for (const n of BOT_NAMES) {
      expect(normalizePlayerName(n)).toBe(n);
      expect(normalizePlayerName(`${n}-bot`)).toBe(`${n}-bot`);
    }
  });

  it("figurerne overlever serverens rensning uændret", () => {
    for (const plan of botPlans(MAX_BOTS)) {
      const p = botProgress(plan, 1);
      expect(sanitizeInventory(p.inventory, plan.model)).toEqual(p.inventory);
      expect(sanitizeAttributes(p.attributes, plan.level)).toEqual(p.attributes);
      expect(sanitizeSpec(p.spec, plan.model, plan.level)).toBe(p.spec);
      expect(sanitizeQuestLog(p.quests)).toEqual(p.quests);
      for (const id of Object.values(p.inventory.equipment)) expect(ITEMS[id]!.level).toBeLessThanOrEqual(plan.level);
      expect(Math.abs(p.position.x)).toBeLessThan(ZONES.valley.size / 2);
    }
  });

  it("alle niveauer har lejre at gå på jagt i, som de kan klare", () => {
    for (let level = 1; level <= 20; level++) {
      const camps = campsFor(level, homeFor(level));
      expect(camps.length, `niveau ${level}`).toBeGreaterThan(0);
      for (const c of camps) {
        expect(campLevel(c)).toBeLessThanOrEqual(level + 1);
        for (const m of c.members) expect(MONSTERS[m.kind]!.elite || isNeutral(MONSTERS[m.kind]!)).toBeFalsy();
      }
    }
  });

  it("der er quests i Dalen til bottene, og dem, de har bag sig, hænger sammen", () => {
    for (const level of [1, 5, 11, 13]) {
      const done = new Set(questsBehind(level));
      for (const id of done) if (QUESTS[id]!.requires) expect(done.has(QUESTS[id]!.requires!)).toBe(true);
      const open = Object.values(QUESTS).filter((q) => npcZone(NPCS[q.giver]!) === "valley" && !done.has(q.id) && q.level <= level && (!q.requires || done.has(q.requires)) && questFits(q, level, homeFor(level)));
      expect(open.length, `niveau ${level}`).toBeGreaterThan(0);
    }
  });
});

describe("/bots i chatten", () => {
  it("forstår kommandoerne", () => {
    expect(parseChat("/bots viden")).toEqual({ kind: "bots", action: "lore", who: null });
    expect(parseChat("/bots viden Frida")).toEqual({ kind: "bots", action: "lore", who: "Frida" });
    expect(parseChat("/bots")).toEqual({ kind: "bots", action: "status" });
    expect(parseChat("/bots start")).toEqual({ kind: "bots", action: "start", n: null });
    expect(parseChat("/bots start 10")).toEqual({ kind: "bots", action: "start", n: 10 });
    expect(parseChat("/bots start mange").kind).toBe("error");
    expect(parseChat("/bots stop")).toEqual({ kind: "bots", action: "stop" });
    expect(parseChat("/bots liste")).toEqual({ kind: "bots", action: "list" });
    expect(parseChat("/bots Frida")).toEqual({ kind: "bots", action: "info", who: "Frida" });
    expect(parseChat("/bots 7")).toEqual({ kind: "bots", action: "info", who: "7" });
    expect(parseChat("/bots gå 7")).toEqual({ kind: "bots", action: "goto", who: "7" });
    expect(parseChat("/bots gå").kind).toBe("error");
    expect(parseChat("/bots følg Frida")).toEqual({ kind: "bots", action: "follow", who: "Frida" });
    expect(parseChat("/bots følg stop")).toEqual({ kind: "bots", action: "follow", who: null });
  });
});

describe("BotManager", () => {
  let store: MemoryStore;
  let accounts: AccountService;
  let sent: ToBots[];
  let bots: BotManager;

  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    store = new MemoryStore();
    accounts = new AccountService(store);
    sent = [];
    bots = new BotManager(accounts, new OnlineCharacters(), "ws://127.0.0.1:1", () => {
      const child = new EventEmitter();
      return Object.assign(child, {
        kill: () => child.emit("exit", null),
        send: (m: ToBots) => {
          sent.push(m);
          if (m.type === "stop") setTimeout(() => child.emit("exit", 0));
          return true;
        },
      }) as unknown as BotProcess;
    });
  });
  const seats = () => sent.flatMap((m) => (m.type === "start" ? m.seats : []));

  it("gør figurerne klar på egne konti med gyldige login", async () => {
    await bots.start(6);
    expect(bots.running).toBe(true);
    expect(seats()).toHaveLength(6);
    for (const s of seats()) {
      const session = await accounts.authenticate(s.token);
      expect(session?.username).toBe(botUsername(s.no));
      expect((await store.getCharacter(session!.accountId, s.characterId))?.level).toBe(s.level);
      expect(bots.isBot(s.characterId)).toBe(true);
    }
    expect(await bots.start(6)).toContain("allerede");
  });

  it("rører ikke spillernes figurer, heller ikke en med samme navn", async () => {
    const me = await accounts.register("rasmus", "et-kodeord");
    const session = (await accounts.authenticate(me.token))!;
    const mine = await accounts.createCharacter(session, BOT_NAMES[0], "mage");
    await bots.start(3);
    await bots.stop();
    await bots.clear();
    expect(await accounts.listCharacters(session)).toEqual([mine]);
    expect(seats()[0]!.name).toBe(`${BOT_NAMES[0]}-bot`);
  });

  it("stop logger ud, en ny start bruger de samme figurer forfra, og slet fjerner dem", async () => {
    await bots.start(3);
    const [first] = seats();
    await bots.stop();
    expect(bots.running).toBe(false);
    await vi.waitFor(async () => expect(await accounts.authenticate(first!.token)).toBeNull());
    sent = [];
    await bots.start(3);
    expect(seats()[0]!.characterId).toBe(first!.characterId);
    expect(await bots.clear()).toContain("Stop bottene først");
    await bots.stop();
    expect(await bots.clear()).toBe("3 botfigurer er slettet.");
  });

  it("målingen af serveren begynder forfra ved en ny start", async () => {
    await bots.start(1);
    for (let i = 0; i < 10; i++) bots.timed(() => {});
    await bots.stop();
    await bots.start(1);
    expect(bots.overview().at(-1)).toContain("ingen målinger");
    bots.timed(() => {});
    expect(bots.overview().at(-1)).toContain("ms pr. trin");
  });

  it("husker, hvad bottene har lært, til næste start, og glemmer det, når de slettes", async () => {
    let child: EventEmitter | null = null;
    const own = [{ kind: "skeleton_warrior", tactic: "guard" as const, together: false, n: 2, wins: 1, score: -0.2, from: "" }];
    bots = new BotManager(accounts, new OnlineCharacters(), "ws://127.0.0.1:1", () => {
      child = new EventEmitter();
      const c = child;
      return Object.assign(c, { kill: () => c.emit("exit", null), send: (m: ToBots) => (sent.push(m), m.type === "stop" && setTimeout(() => c.emit("exit", 0)), true) }) as unknown as BotProcess;
    });
    await bots.start(1);
    const { characterId, name } = seats()[0]!;
    expect(bots.knowledge(name)[0]).toContain("ikke lært noget");
    child!.emit("message", { type: "lore", characterId, lore: { own, heard: [] } });
    expect(bots.knowledge("1").join(" ")).toContain("1 vundet, 1 tabt");
    expect(bots.knowledge(null)[0]).toContain("dæk dig først 50 % af 2");
    await bots.stop();
    sent = [];
    await bots.start(1);
    expect(seats()[0]!.lore?.own).toEqual(own);
    await bots.stop();
    await bots.clear();
    expect(bots.knowledge(null)[0]).toContain("ikke lært noget");
  });

  it("mærker en bot i zonen, så man kan finde og følge den", async () => {
    await bots.start(2);
    const player = { bot: false, state: { x: 10, z: 20 } } as unknown as PlayerEntity;
    const { name, characterId } = seats()[1]!;
    expect(bots.locate(name)).toContain("ikke i spillet");
    bots.attach(characterId, { player, zone: "valley", teleport: () => {} });
    expect(player.bot).toBe(true);
    expect(bots.locate("2")).toEqual({ name, zone: "valley", x: 10, z: 20 });
    bots.follow("rasmus", name.toUpperCase());
    expect(bots.followed("rasmus")).toEqual({ zone: "valley", x: 10, z: 20 });
    bots.follow("rasmus", null);
    expect(bots.followed("rasmus")).toBeNull();
    bots.attach(999, { player: { bot: false } as PlayerEntity, zone: "valley", teleport: () => {} });
    expect(bots.isBot(999)).toBe(false);
  });
});
