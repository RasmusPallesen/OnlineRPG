/**
 * Måler netværket mod en kørende spilserver, som en rigtig klient oplever det:
 * ping, hvor jævnt state-patches kommer (jitter), hvor lang tid der går fra
 * input sendes til serveren har behandlet det (ack), båndbredde og hvor hurtigt
 * en tabt forbindelse genoprettes.
 *
 *   NODE_USE_ENV_PROXY=1 npx tsx scripts/netprobe.ts https://rpg.hookup.dk 60
 *
 * Bruger en testkonto (gemmes i NETPROBE_CRED_FILE, standard ./.netprobe.json)
 * og en midlertidig figur, der slettes igen bagefter.
 */
import fs from "node:fs";
import { Client } from "@colyseus/sdk";
import {
  CharacterBody,
  EMPTY_INPUT,
  Msg,
  ZONES,
  ZonePhysics,
  ZoneState,
  encodeInput,
  isZoneId,
  loadRapier,
  quantizeYaw,
  type SequencedInput,
} from "@onlinerpg/shared";

const base = (process.argv[2] ?? "http://localhost:2567").replace(/\/$/, "");
const seconds = Number(process.argv[3] ?? 60);
const credFile = process.env.NETPROBE_CRED_FILE ?? ".netprobe.json";

async function api<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(data)}`);
  return data as T;
}

async function login(): Promise<string> {
  const letters = () => Array.from({ length: 6 }, () => "abcdefghijklmnopqrstuvwxyz"[Math.floor(Math.random() * 26)]).join("");
  if (fs.existsSync(credFile)) {
    const c = JSON.parse(fs.readFileSync(credFile, "utf8")) as { username: string; password: string };
    return (await api<{ token: string }>("POST", "/auth/login", c)).token;
  }
  const c = { username: `netprobe${letters()}`, password: `${letters()}${letters()}${letters()}` };
  const res = await api<{ token: string }>("POST", "/auth/register", c);
  fs.writeFileSync(credFile, JSON.stringify(c));
  return res.token;
}

const stats = (xs: number[]) => {
  if (xs.length === 0) return "–";
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))]!.toFixed(0);
  return `min ${s[0]!.toFixed(0)} · median ${q(0.5)} · p95 ${q(0.95)} · p99 ${q(0.99)} · max ${s[s.length - 1]!.toFixed(0)} (n=${s.length})`;
};

const token = await login();
const name = `Probe${Array.from({ length: 5 }, () => "abcdefghij"[Math.floor(Math.random() * 10)]).join("")}`;
const character = await api<{ id: number }>("POST", "/characters", { name, model: "knight" }, token);
const t = () => performance.now();
try {
  const wsUrl = base.replace(/^http/, "ws");
  const client = new Client(wsUrl);
  client.auth.token = token;
  const joinStart = t();
  const room = await client.joinOrCreate("zone", { characterId: character.id }, ZoneState);
  console.log(`Inde i ${room.name} efter ${(t() - joinStart).toFixed(0)} ms`);
  for (const type of [Msg.Inventory, Msg.Quests, Msg.Attributes, Msg.Factions, Msg.Bar, Msg.Chat, Msg.Group, Msg.Combat, Msg.Xp, Msg.Notice])
    room.onMessage(type, () => {});
  room.onMessage("*", () => {});

  // Forudsig som klienten (samme fysik og kode) for at måle korrektioner.
  const zoneId = isZoneId(room.state.zoneId) ? room.state.zoneId : "start";
  const physics = new ZonePhysics(await loadRapier(), ZONES[zoneId]);
  while (!room.state.players.get(room.sessionId)) await new Promise((r) => setTimeout(r, 20));
  const meAtStart = room.state.players.get(room.sessionId)!;
  const body = new CharacterBody(physics, meAtStart.x, meAtStart.z, meAtStart.rotY);
  body.applyState(meAtStart);
  const pending: SequencedInput[] = [];
  const corrections: number[] = [];

  // Rå bytes ind (patches og beskeder).
  let bytesIn = 0;
  const hookSocket = () => {
    const ws = (room.connection as unknown as { transport: { ws: WebSocket } }).transport.ws;
    ws.addEventListener("message", (e: MessageEvent) => {
      bytesIn += (e.data as ArrayBuffer).byteLength ?? 0;
    });
  };
  hookSocket();

  const pings: number[] = [];
  const patchGaps: number[] = [];
  const ackLatency: number[] = [];
  const sentAt = new Map<number, number>();
  let lastPatch = 0;
  let lastAck = 0;
  let dropAt = 0;
  let reconnectMs: number | null = null;

  room.onStateChange(() => {
    const now = t();
    if (lastPatch) patchGaps.push(now - lastPatch);
    lastPatch = now;
    const me = room.state.players.get(room.sessionId);
    if (me) {
      while (pending.length > 0 && pending[0]!.seq <= me.ack) pending.shift();
      const bx = body.state.x, by = body.state.y, bz = body.state.z;
      body.applyState(me);
      for (const input of pending) body.step(me.dead ? { ...EMPTY_INPUT, yaw: body.state.rotY } : input);
      const error = Math.hypot(body.state.x - bx, body.state.y - by, body.state.z - bz);
      corrections.push(error);
      if (error > 0.05) console.log(`  korrektion ${(error * 100).toFixed(0)} cm ved ${((t() - joinStart) / 1000).toFixed(1)} s${dropAt ? ` (${((t() - dropAt) / 1000).toFixed(1)} s efter drop)` : ""}`);
    }
    if (me && me.ack > lastAck) {
      for (let s = lastAck + 1; s <= me.ack; s++) {
        const at = sentAt.get(s);
        if (at !== undefined) {
          ackLatency.push(now - at);
          sentAt.delete(s);
        }
      }
      lastAck = me.ack;
    }
  });
  room.onDrop((code) => console.log(`DROP (kode ${code})`));
  room.onReconnect(() => {
    reconnectMs = t() - dropAt;
    lastPatch = 0;
    lastAck = 0; // serveren starter forfra med sekvensnumre for en genforbundet klient? (måles kun)
    sentAt.clear();
    hookSocket();
    console.log(`RECONNECT efter ${reconnectMs.toFixed(0)} ms`);
  });
  let left: number | null = null;
  room.onLeave((code) => (left = code));

  // Gå i cirkler som en rigtig klient: 60 input/s, sendt samlet 20 gange i sekundet.
  let seq = 0;
  let yaw = 0;
  const outbox: ReturnType<typeof encodeInput>[] = [];
  const inputTimer = setInterval(() => {
    for (let i = 0; i < 3; i++) {
      // Løb i en slynget bane med hop, så vi rammer bygninger og terræn.
      yaw += Math.sin(seq / 180) * 0.03;
      const frozen = !room.connection.isOpen; // som klienten: stå stille uden forbindelse
      const input: SequencedInput = frozen ? { ...EMPTY_INPUT, seq: ++seq, yaw: quantizeYaw(body.state.rotY) } : { seq: ++seq, forward: 1, strafe: seq % 400 < 60 ? 1 : 0, yaw: quantizeYaw(yaw), jump: seq % 240 === 0, walk: false };
      body.step(input);
      pending.push(input);
      outbox.push(encodeInput(input));
      sentAt.set(seq, t());
    }
    room.send(Msg.Input, { inputs: outbox.splice(0) }); // SDK'et lægger i kø, mens forbindelsen er nede
  }, 50);
  const pingTimer = setInterval(() => {
    try {
      room.ping((ms) => pings.push(ms));
    } catch {
      /* tabt */
    }
  }, 1000);

  const started = t();
  await new Promise((r) => setTimeout(r, (seconds * 1000) / 2));
  console.log("Lukker forbindelsen midlertidigt for at teste genforbindelse …");
  dropAt = t();
  (room.connection as unknown as { transport: { ws: WebSocket } }).transport.ws.close(4010);
  await new Promise((r) => setTimeout(r, (seconds * 1000) / 2));
  clearInterval(inputTimer);
  clearInterval(pingTimer);
  const elapsed = (t() - started) / 1000;

  console.log(`\nResultat mod ${base} (${elapsed.toFixed(0)} s):`);
  console.log(`  Ping (ms):              ${stats(pings)}`);
  console.log(`  Patch-afstand (ms):     ${stats(patchGaps)}  [ideelt 50]`);
  console.log(`  Input→ack (ms):         ${stats(ackLatency)}`);
  const big = corrections.filter((c) => c > 0.05).length;
  console.log(`  Korrektion (cm):        ${stats(corrections.map((c) => c * 100))}`);
  console.log(`  Synlige korrektioner:   ${big} af ${corrections.length} (> 5 cm)`);
  console.log(`  Ind-trafik:             ${(bytesIn / elapsed / 1024).toFixed(1)} KiB/s`);
  console.log(`  Genforbindelse:         ${reconnectMs === null ? "MISLYKKEDES" : `${reconnectMs.toFixed(0)} ms`}`);
  console.log(`  Spillere i zonen:       ${room.state.players.size}, monstre: ${room.state.monsters?.size ?? "?"}`);
  if (left !== null) console.log(`  Forlod rummet med kode ${left}`);
  await room.leave().catch(() => {});
} finally {
  await new Promise((r) => setTimeout(r, 1500)); // lad serveren gemme og frigive figuren
  await api("DELETE", `/characters/${character.id}`, undefined, token).catch((e) => console.warn(`Kunne ikke slette figuren: ${e}`));
}
process.exit(0);
