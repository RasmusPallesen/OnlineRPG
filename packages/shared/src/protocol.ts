import type { MoveInput } from "./movement/character";

/** Beskednavne mellem klient og server. */
export const Msg = {
  /** Klient → server: en pakke af input (InputPacket). */
  Input: "input",
  /** Klient → server: chatbesked ({ text }). Server → klient: ChatMessage. */
  Chat: "chat",
} as const;

/**
 * Ét input i kompakt form: [seq, forward, strafe, yaw, flags].
 * flags: bit 0 = hop, bit 1 = gå.
 */
export type WireInput = [number, number, number, number, number];

export interface InputPacket {
  inputs: WireInput[];
}

export interface SequencedInput extends MoveInput {
  seq: number;
}

/** Max antal input i én pakke (klienten sender ca. 3 pr. pakke ved 60 Hz / 20 Hz). */
export const MAX_INPUTS_PER_PACKET = 30;

/** Hele milliradianer på en omgang (2π afrundet). */
const YAW_STEPS = 6283;

/**
 * Afrunder en vinkel til hele milliradianer i intervallet [-3,141; 3,141].
 * Klienten forudsiger med præcis samme værdi, som den sender, så klient og
 * server regner bit-for-bit ens. Funktionen er idempotent.
 */
export function quantizeYaw(yaw: number): number {
  let k = Math.round(yaw * 1000) % YAW_STEPS;
  if (k < 0) k += YAW_STEPS;
  if (k > YAW_STEPS >> 1) k -= YAW_STEPS;
  return k / 1000;
}

const FLAG_JUMP = 1;
const FLAG_WALK = 2;

export function encodeInput(input: SequencedInput): WireInput {
  const flags = (input.jump ? FLAG_JUMP : 0) | (input.walk ? FLAG_WALK : 0);
  return [input.seq, input.forward, input.strafe, quantizeYaw(input.yaw), flags];
}

const axis = (v: unknown) => (typeof v === "number" ? Math.sign(v) : 0);

/**
 * Validerer en input-pakke fra en klient. Ugyldige elementer droppes;
 * kun input med sekvensnummer større end `lastSeq` beholdes.
 */
export function decodeInputPacket(packet: unknown, lastSeq: number): SequencedInput[] {
  const raw = (packet as InputPacket | null)?.inputs;
  if (!Array.isArray(raw)) return [];
  const result: SequencedInput[] = [];
  let seqFloor = lastSeq;
  for (const item of raw.slice(0, MAX_INPUTS_PER_PACKET)) {
    if (!Array.isArray(item) || item.length !== 5) continue;
    const [seq, forward, strafe, yaw, flags] = item as unknown[];
    if (!Number.isInteger(seq) || (seq as number) <= seqFloor || (seq as number) > 0xffffffff) continue;
    if (typeof yaw !== "number" || !Number.isFinite(yaw)) continue;
    const f = typeof flags === "number" ? flags : 0;
    seqFloor = seq as number;
    result.push({
      seq: seq as number,
      forward: axis(forward),
      strafe: axis(strafe),
      yaw: quantizeYaw(yaw),
      jump: (f & FLAG_JUMP) !== 0,
      walk: (f & FLAG_WALK) !== 0,
    });
  }
  return result;
}

export const CHAT_MAX_LENGTH = 200;
/** Mindste tid mellem to chatbeskeder fra samme spiller (ms). */
export const CHAT_MIN_INTERVAL_MS = 700;

export interface ChatMessage {
  /** Afsenderens navn, eller null for systembeskeder. */
  from: string | null;
  text: string;
}

/** Tegnkoder der fjernes fra chat: kontroltegn, usynlige tegn og retningsskift. */
const STRIPPED_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x0000, 0x0008],
  [0x000b, 0x001f],
  [0x007f, 0x009f],
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2066, 0x2069],
  [0xfeff, 0xfeff],
];

const isStripped = (cp: number) => STRIPPED_RANGES.some(([lo, hi]) => cp >= lo && cp <= hi);

/** Renser en chatbesked: fjerner kontroltegn, samler mellemrum, begrænser længden. */
export function sanitizeChat(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const chars = [...raw.normalize("NFC")].filter((ch) => !isStripped(ch.codePointAt(0)!));
  const text = chars.join("").replace(/\s+/g, " ").trim();
  if (!text) return null;
  return [...text].slice(0, CHAT_MAX_LENGTH).join("");
}
