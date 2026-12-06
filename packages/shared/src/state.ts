import { schema, t, type SchemaType } from "@colyseus/schema";

/**
 * Synkroniseret state for én spiller. Positioner er i meter;
 * y er op. rotY er figurens retning i radianer.
 */
export const PlayerState = schema(
  {
    name: t.string(),
    /** Figurmodel, se CHARACTER_MODELS. */
    model: t.string(),
    x: t.float32(),
    y: t.float32(),
    z: t.float32(),
    rotY: t.float32(),
  },
  "PlayerState",
);
export type PlayerState = SchemaType<typeof PlayerState>;

/** Rod-state for en zone. Spillere er indekseret efter sessionId. */
export const ZoneState = schema(
  {
    zoneId: t.string(),
    players: t.map(PlayerState),
  },
  "ZoneState",
);
export type ZoneState = SchemaType<typeof ZoneState>;
