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
    /**
     * Position, retning og lodret fart sendes med fuld præcision (float64).
     * Klienten genberegner bevægelsen fra præcis denne tilstand; selv små
     * afrundinger kan give en anden kollision og dermed synlige korrektioner.
     */
    x: t.float64(),
    y: t.float64(),
    z: t.float64(),
    rotY: t.float64(),
    /** Lodret fart og jordkontakt; nødvendigt for at klienten kan genberegne hop. */
    vy: t.float64(),
    grounded: t.boolean(),
    /** Animationstilstand (Locomotion), så andre klienter kan animere figuren. */
    locomotion: t.string(),
    /** Sekvensnummeret på det seneste input serveren har behandlet for spilleren. */
    ack: t.uint32(),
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
