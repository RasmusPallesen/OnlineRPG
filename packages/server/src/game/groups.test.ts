import { describe, expect, it } from "vitest";
import { GROUP_MAX_SIZE } from "@onlinerpg/shared";
import { Groups, INVITE_SECONDS } from "./groups";

describe("Groups", () => {
  const make = () => {
    let t = 0;
    const groups = new Groups(() => t);
    return { groups, advance: (s: number) => (t += s) };
  };
  const join = (g: Groups, leader: string, other: string) => {
    expect(g.invite(leader, other)).toBeNull();
    expect(g.accept(other)).toBeNull();
  };

  it("en invitation og et ja laver en gruppe med to", () => {
    const { groups } = make();
    join(groups, "a", "b");
    expect(groups.membersOf("a")).toEqual(["a", "b"]);
    expect(groups.membersOf("b")).toEqual(["a", "b"]);
    expect(groups.isLeader("a")).toBe(true);
    expect(groups.isLeader("b")).toBe(false);
  });

  it("højst seks i en gruppe", () => {
    const { groups } = make();
    for (let i = 1; i < GROUP_MAX_SIZE; i++) join(groups, "a", `p${i}`);
    expect(groups.membersOf("a")).toHaveLength(GROUP_MAX_SIZE);
    expect(groups.invite("a", "extra")).toMatch(/fuld/);
  });

  it("kun lederen kan invitere, og man kan ikke være i to grupper", () => {
    const { groups } = make();
    join(groups, "a", "b");
    expect(groups.invite("b", "c")).toMatch(/leder/);
    join(groups, "x", "y");
    expect(groups.invite("a", "y")).toMatch(/allerede/);
    expect(groups.invite("a", "a")).toMatch(/dig selv/);
  });

  it("invitationer udløber og kan afvises", () => {
    const { groups, advance } = make();
    groups.invite("a", "b");
    advance(INVITE_SECONDS + 1);
    expect(groups.accept("b")).toMatch(/ingen invitation/);
    groups.invite("a", "b");
    expect(groups.decline("b")).toBeNull();
    expect(groups.accept("b")).toMatch(/ingen invitation/);
  });

  it("når lederen går, overtager den næste; med én tilbage opløses gruppen", () => {
    const { groups } = make();
    join(groups, "a", "b");
    join(groups, "a", "c");
    expect(groups.leave("a").remaining).toEqual(["b", "c"]);
    expect(groups.isLeader("b")).toBe(true);
    expect(groups.leave("c").disbanded).toEqual(["b"]);
    expect(groups.groupOf("b")).toBeUndefined();
  });

  it("kun lederen kan smide ud", () => {
    const { groups } = make();
    join(groups, "a", "b");
    join(groups, "a", "c");
    expect(groups.kick("b", "c")).toMatch(/leder/);
    expect(groups.kick("a", "x")).toMatch(/ikke i din gruppe/);
    expect(groups.kick("a", "c")).toBeNull();
    expect(groups.promote("b", "a")).toMatch(/leder/);
    expect(groups.promote("a", "a")).toMatch(/allerede/);
    expect(groups.promote("a", "x")).toMatch(/ikke i din gruppe/);
    expect(groups.promote("a", "b")).toBeNull();
    expect(groups.isLeader("b")).toBe(true);
    expect(groups.isLeader("a")).toBe(false);
  });
});
