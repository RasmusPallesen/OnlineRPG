import { describe, expect, it } from "vitest";
import { Inventory, starterInventory, type TradeSnapshot } from "@onlinerpg/shared";
import { Trades, TRADE_INVITE_MS, TRADE_RANGE, type Trader } from "./trade";

function setup() {
  const mk = (id: string, name: string, x = 0): Trader => {
    const inventory = new Inventory(starterInventory("knight"), "knight");
    return { id, inventory, state: { name, dead: false }, body: { state: { x, y: 0, z: 0 } } };
  };
  const players = new Map<string, Trader>([["a", mk("a", "Anna")], ["b", mk("b", "Bo", 3)]]);
  const sent: { a: Array<TradeSnapshot | null>; b: Array<TradeSnapshot | null>; [k: string]: Array<TradeSnapshot | null> } = { a: [], b: [] };
  const notices: string[] = [];
  const changed: string[] = [];
  let now = 0;
  const trades = new Trades(
    {
      player: (id) => players.get(id),
      send: (id, s) => void sent[id]!.push(s),
      inventoryChanged: (id) => void changed.push(id),
      notice: (id, text) => void notices.push(`${id}:${text}`),
    },
    () => now,
  );
  const open = () => {
    expect(trades.request("a", "b")).toBeNull();
    expect(trades.accept("b")).toBeNull();
  };
  return { players, sent, notices, changed, trades, open, advance: (ms: number) => (now += ms) };
}

describe("handel", () => {
  it("en invitation skal accepteres af den inviterede, før vinduet er åbent", () => {
    const t = setup();
    expect(t.trades.request("a", "b")).toBeNull();
    expect(t.sent.a.at(-1)!.phase).toBe("invited");
    expect(t.sent.b.at(-1)!.phase).toBe("incoming");
    expect(t.trades.accept("a")).not.toBeNull();
    expect(t.trades.accept("b")).toBeNull();
    expect(t.sent.a.at(-1)!.phase).toBe("open");
  });

  it("afviser handel med sig selv, døde, for langt væk og en optaget spiller", () => {
    const t = setup();
    expect(t.trades.request("a", "a")).not.toBeNull();
    t.players.get("b")!.body.state.x = TRADE_RANGE + 1;
    expect(t.trades.request("a", "b")).toMatch(/for langt/);
    t.players.get("b")!.body.state.x = 3;
    t.players.get("b")!.state.dead = true;
    expect(t.trades.request("a", "b")).toMatch(/død/);
    t.players.get("b")!.state.dead = false;
    t.trades.request("a", "b");
    expect(t.trades.request("a", "b")).toMatch(/allerede/);
  });

  it("bytter udstyr og guld, når begge har accepteret", () => {
    const t = setup();
    t.open();
    const a = t.players.get("a")!.inventory;
    const b = t.players.get("b")!.inventory;
    a.copper = 100;
    b.copper = 5;
    b.add("worn_sword", 1);
    expect(t.trades.offer("a", [{ id: "minor_potion", n: 2 }], 40)).toBeNull();
    expect(t.trades.offer("b", [{ id: "worn_sword", n: 1 }], 0)).toBeNull();
    expect(t.trades.confirm("a", true)).toBeNull();
    expect(t.trades.has("a")).toBe(true);
    expect(t.trades.confirm("b", true)).toBeNull();
    expect(t.trades.has("a")).toBe(false);
    expect(a.count("minor_potion")).toBe(1);
    expect(b.count("minor_potion")).toBe(5);
    expect(a.count("worn_sword")).toBe(1);
    expect(b.count("worn_sword")).toBe(0);
    expect(a.copper).toBe(60);
    expect(b.copper).toBe(45);
    expect(t.changed.sort()).toEqual(["a", "b"]);
    expect(t.sent.a.at(-1)).toBeNull();
  });

  it("ændres et tilbud, nulstilles begge accepter", () => {
    const t = setup();
    t.open();
    t.trades.confirm("a", true);
    expect(t.sent.b.at(-1)!.theirs.accepted).toBe(true);
    t.trades.offer("b", [], 0);
    expect(t.sent.b.at(-1)!.theirs.accepted).toBe(false);
    expect(t.sent.a.at(-1)!.mine.accepted).toBe(false);
  });

  it("kan ikke byde mere, end man har (tilbuddet skæres ned)", () => {
    const t = setup();
    t.open();
    t.trades.offer("a", [{ id: "minor_potion", n: 99 }, { id: "ikke_en_ting", n: 1 }], 12345);
    const mine = t.sent.a.at(-1)!.mine;
    expect(mine.items).toEqual([{ id: "minor_potion", n: 3 }]);
    expect(mine.copper).toBe(0);
  });

  it("alt eller intet: en fuld taske stopper handlen, og intet flyttes", () => {
    const t = setup();
    t.open();
    const a = t.players.get("a")!.inventory;
    const b = t.players.get("b")!.inventory;
    for (let i = 0; i < b.bag.length; i++) b.bag[i] = { id: "worn_sword", n: 1 };
    a.add("worn_sword", 1);
    a.copper = 50;
    t.trades.offer("a", [{ id: "minor_potion", n: 3 }], 50);
    t.trades.confirm("a", true);
    t.trades.confirm("b", true);
    expect(t.trades.has("a")).toBe(true);
    expect(t.notices.some((n) => /for fuld/.test(n))).toBe(true);
    expect(a.copper).toBe(50);
    expect(a.count("minor_potion")).toBe(3);
    expect(t.sent.a.at(-1)!.mine.accepted).toBe(false);
  });

  it("et navngivet mesterværk skifter hænder uden at miste noget, og kun netop det", () => {
    const t = setup();
    t.open();
    const [a, b] = [t.players.get("a")!.inventory, t.players.get("b")!.inventory];
    const made = { q: 3, by: "Anna", metal: "iron", name: "Vinterbid" } as const;
    a.put({ id: "forged_sword", n: 1, made: { q: 0, by: "Anna", metal: "copper" } });
    a.put({ id: "forged_sword", n: 1, made });
    // Klienten kan ikke finde på en kvalitet, den ikke har.
    t.trades.offer("a", [{ id: "forged_sword", n: 1, made: { ...made, by: "Snyd" } }, { id: "forged_sword", n: 1 }], 0);
    expect(t.sent.b.at(-1)!.theirs.items).toEqual([]);
    t.trades.offer("a", [{ id: "forged_sword", n: 5, made }], 0);
    expect(t.sent.b.at(-1)!.theirs.items).toEqual([{ id: "forged_sword", n: 1, made }]);
    t.trades.confirm("a", true);
    t.trades.confirm("b", true);
    expect(b.bag.find((s) => s?.id === "forged_sword")).toEqual({ id: "forged_sword", n: 1, made });
    expect(a.bag.filter((s) => s?.id === "forged_sword").map((s) => s!.made!.q)).toEqual([0]);
  });

  it("tingene skal stadig findes, når handlen gennemføres", () => {
    const t = setup();
    t.open();
    const a = t.players.get("a")!.inventory;
    t.trades.offer("a", [{ id: "minor_potion", n: 3 }], 0);
    t.trades.confirm("a", true);
    a.remove("minor_potion", 3);
    t.trades.confirm("b", true);
    expect(t.trades.has("a")).toBe(true);
    expect(t.players.get("b")!.inventory.count("minor_potion")).toBe(3);
  });

  it("afbrydes ved annullering, udløbet invitation og afstand", () => {
    const t = setup();
    t.trades.request("a", "b");
    t.advance(TRADE_INVITE_MS + 1);
    t.trades.tick();
    expect(t.trades.has("a")).toBe(false);
    expect(t.notices.some((n) => /svarede ikke/.test(n))).toBe(true);

    t.open();
    t.players.get("b")!.body.state.x = 500;
    t.trades.tick();
    expect(t.trades.has("a")).toBe(false);

    t.players.get("b")!.body.state.x = 3;
    t.open();
    t.trades.cancel("b");
    expect(t.trades.has("a")).toBe(false);
    expect(t.sent.a.at(-1)).toBeNull();
    expect(t.notices.at(-1)).toMatch(/afbrød/);
  });
});
