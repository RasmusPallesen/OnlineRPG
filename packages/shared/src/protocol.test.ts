import { describe, expect, it } from "vitest";
import { CHAT_MAX_LENGTH, decodeInputPacket, encodeInput, quantizeYaw, sanitizeChat } from "./protocol";

describe("input-protokol", () => {
  it("koder og afkoder et input uden tab", () => {
    const wire = encodeInput({ seq: 7, forward: 1, strafe: -1, yaw: 1.23456, jump: true, walk: false });
    const [decoded] = decodeInputPacket({ inputs: [wire] }, 0);
    expect(decoded).toEqual({ seq: 7, forward: 1, strafe: -1, yaw: 1.235, jump: true, walk: false });
  });

  it("dropper gamle, dublerede og ugyldige input", () => {
    const inputs = [
      [3, 1, 0, 0, 0], // ældre end lastSeq
      [5, 1, 0, 0, 0],
      [5, 1, 0, 0, 0], // dublet
      [6, 1, 0, Number.NaN, 0], // ugyldig yaw
      [7, 99, -99, 0.5, 2], // akser clampes til ±1
      "skrald",
      [8.5, 0, 0, 0, 0], // ikke heltal
    ];
    const result = decodeInputPacket({ inputs }, 4);
    expect(result.map((i) => i.seq)).toEqual([5, 7]);
    expect(result[1]).toMatchObject({ forward: 1, strafe: -1, walk: true, jump: false });
  });

  it("afviser pakker uden input-liste og begrænser antallet", () => {
    expect(decodeInputPacket(null, 0)).toEqual([]);
    expect(decodeInputPacket({ inputs: "nej" }, 0)).toEqual([]);
    const many = Array.from({ length: 100 }, (_, i) => [i + 1, 0, 0, 0, 0]);
    expect(decodeInputPacket({ inputs: many }, 0).length).toBe(30);
  });
});

describe("quantizeYaw", () => {
  it("normaliserer, afrunder og er idempotent", () => {
    for (const yaw of [0, 1.23456, -1.23456, 7.5, -7.5, 100.123, Math.PI, -Math.PI]) {
      const q = quantizeYaw(yaw);
      expect(q).toBeGreaterThanOrEqual(-Math.PI - 0.001);
      expect(q).toBeLessThanOrEqual(Math.PI + 0.001);
      expect(quantizeYaw(q)).toBe(q);
      expect(Math.cos(q)).toBeCloseTo(Math.cos(yaw), 2);
    }
  });

  it("server og klient får samme yaw efter encode/decode", () => {
    const yaw = quantizeYaw(9.87654321);
    const [decoded] = decodeInputPacket({ inputs: [encodeInput({ seq: 1, forward: 1, strafe: 0, yaw, jump: false, walk: false })] }, 0);
    expect(decoded!.yaw).toBe(yaw);
  });
});

describe("sanitizeChat", () => {
  it("renser og begrænser beskeder", () => {
    expect(sanitizeChat("  hej   med\n dig ")).toBe("hej med dig");
    expect(sanitizeChat(`a${String.fromCharCode(0)}b${String.fromCharCode(0x202e)}c`)).toBe("abc");
    expect(sanitizeChat("   ")).toBeNull();
    expect(sanitizeChat(42)).toBeNull();
    expect([...sanitizeChat("æ".repeat(500))!].length).toBe(CHAT_MAX_LENGTH);
  });
});
