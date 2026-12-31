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
    /** Udseendet, spilleren valgte (se encodeAppearance); tom for figurer fra før, det kunne vælges. */
    appearance: t.string(),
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
    /** Vandret fart; nødvendig for at genberegne glid på is. */
    vx: t.float64(),
    vz: t.float64(),
    grounded: t.boolean(),
    /** Animationstilstand (Locomotion), så andre klienter kan animere figuren. */
    locomotion: t.string(),
    /** Sekvensnummeret på det seneste input serveren har behandlet for spilleren. */
    ack: t.uint32(),
    level: t.uint8(),
    /** Erfaring mod næste niveau (nulstilles ved level-up). */
    xp: t.uint32(),
    hp: t.uint16(),
    maxHp: t.uint16(),
    /** Energi (våbenklasser) eller mana (magikere og præster), se CLASSES. */
    resource: t.uint16(),
    maxResource: t.uint16(),
    /** Valgt specialisering (SpecId), eller tom. */
    spec: t.string(),
    /** Målet (monster-id) for spillerens auto-angreb, eller tom, når auto-angreb er slået fra. */
    auto: t.string(),
    /** Det mål (monster- eller spiller-id), spilleren har valgt, eller tom. Makkere bruger det til at assistere. */
    target: t.string(),
    /** Kombinationspoint (Skygge). */
    combo: t.uint8(),
    /** Aktive statuseffekter som "id:sekunder,...", se StatusSet.encode. */
    statuses: t.string(),
    /** Administratorens usynlighed (/usynlig): monstre ser ikke figuren, og andre spillere tegner den ikke. */
    invisible: t.boolean(),
    /** Død spillere kan ikke bevæge sig eller bruge evner, før de genopstår. */
    dead: t.boolean(),
    /** Synligt udstyr (genstands-id'er, tom = intet), så andre kan se det. */
    mainHand: t.string(),
    offHand: t.string(),
    head: t.string(),
    chest: t.string(),
    legs: t.string(),
    shoulders: t.string(),
    back: t.string(),
    arms: t.string(),
    hands: t.string(),
    waist: t.string(),
    feet: t.string(),
  },
  "PlayerState",
);
export type PlayerState = SchemaType<typeof PlayerState>;

/**
 * Et monster. Klienten forudsiger ikke monstre (de interpoleres), så
 * position og retning sendes med float32.
 */
export const MonsterState = schema(
  {
    /** Monstertype, se MONSTERS. */
    kind: t.string(),
    level: t.uint8(),
    x: t.float32(),
    y: t.float32(),
    z: t.float32(),
    rotY: t.float32(),
    locomotion: t.string(),
    /** 32 bit: en boss mod mange spillere kan komme over 65.535 (crowdFactor). */
    hp: t.uint32(),
    maxHp: t.uint32(),
    dead: t.boolean(),
    /** Aktive statuseffekter, se StatusSet.encode. */
    statuses: t.string(),
    /** sessionId på den spiller monstret angriber, eller tom. */
    target: t.string(),
    /** Det monstret bærer (genstands-id'er, tom = intet). Det falder, når monstret dør. */
    mainHand: t.string(),
    offHand: t.string(),
    head: t.string(),
    chest: t.string(),
    legs: t.string(),
    /** Klassen et menneskemonster fik ved fødslen (se MonsterDef.classes), ellers tom. */
    cls: t.string(),
    /** Sover skjult eller er opløst (MonsterTraits): klienten viser det ikke, og det kan ikke vælges. */
    hidden: t.boolean(),
    /** En vagt (6.146), der er en NPC (dens id) eller en af byens folk ("folk:" og id); ellers tom. */
    npc: t.string(),
    /** Hvor meget der er tilbage af knæk-bjælken (0-100, MonsterTraits.poise); 0 uden bjælke, og mens fjenden er knækket. */
    poise: t.uint8(),
  },
  "MonsterState",
);
export type MonsterState = SchemaType<typeof MonsterState>;

/** Et lejrbål (6.158). */
export const CampfireState = schema(
  {
    x: t.float32(),
    y: t.float32(),
    z: t.float32(),
    /** Navnet på den, der tændte det. */
    owner: t.string(),
    /** Sekunder, brændet rækker endnu (rundet, så det ikke sendes hvert trin). 0 = kun gløder. */
    fuel: t.uint16(),
    /** Slag, bålet kan tåle endnu. */
    hp: t.uint8(),
  },
  "CampfireState",
);
export type CampfireState = SchemaType<typeof CampfireState>;

/**
 * Rod-state for en zone. Spillere er indekseret efter sessionId,
 * monstre efter et id der starter med MONSTER_ID_PREFIX.
 */
export const ZoneState = schema(
  {
    zoneId: t.string(),
    players: t.map(PlayerState),
    monsters: t.map(MonsterState),
    /** De døre, der står åbne (id'er, se encodeDoors i world/doors.ts). */
    openDoors: t.string().default(""),
    campfires: t.map(CampfireState),
  },
  "ZoneState",
);
export type ZoneState = SchemaType<typeof ZoneState>;
