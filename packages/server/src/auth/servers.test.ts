import type { AddressInfo } from "node:net";
import express from "express";
import { afterEach, expect, test } from "vitest";
import type { AccountService } from "./AccountService";
import { createApiRouter } from "./api";

let close = () => {};
afterEach(() => close());

async function api() {
  const accounts = { authenticate: async (t: string | null) => (t === "ok" ? { accountId: 1, username: "test" } : null) } as unknown as AccountService;
  let players = 0;
  const app = express().use("/api", createApiRouter(accounts, () => [{ name: "Gairim", players: ++players, bots: 0 }]));
  const server = app.listen(0, "127.0.0.1");
  close = () => void server.close();
  await new Promise((r) => server.once("listening", r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/servers`;
  return (token?: string) => fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
}

test("serverlisten kræver login og tælles på ny hver gang", async () => {
  const get = await api();
  expect((await get()).status).toBe(401);
  expect(await (await get("ok")).json()).toEqual({ servers: [{ name: "Gairim", players: 1, bots: 0 }] });
  expect(await (await get("ok")).json()).toEqual({ servers: [{ name: "Gairim", players: 2, bots: 0 }] });
});
