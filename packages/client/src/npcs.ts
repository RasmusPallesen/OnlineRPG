import * as THREE from "three";
import {
  questKind,
  type QuestKind,
  NPCS,
  NPC_LOOKS,
  QuestLog,
  npcAvailable,
  QUESTS, questsFrom,
  type Progress,
  type ZoneId,
  FACTIONS,
  npcZone,
  ZONES,
  type ZoneDef,
  type InventoryData,
  type NpcDef,
  type QuestLogData,
  type MaterialId,
} from "@onlinerpg/shared";
import { CharacterView, NO_EQUIPMENT, type QuestMarker, type QuestMarkers } from "./engine/CharacterView";
import type { MapMarker } from "./ui/mapView";

/** Så langt væk (m) ses NPC'erne i en stor zone; en figur med eget ansigt er mange trekanter (6.136). */
const NPC_RANGE = 80;
/** Sekunder mellem to figurer, der bygges, så billedet ikke hakker, når man kommer til byen. */
const BUILD_PAUSE = 0.3;

/** Id'er på NPC'ernes klikflader (så de ikke forveksles med spillere og monstre). */
const NPC_PREFIX = "npc:";

export const npcIdOfHitbox = (entityId: string): string | null =>
  entityId.startsWith(NPC_PREFIX) ? entityId.slice(NPC_PREFIX.length) : null;

/** Tæller genstande i en taske (til quests med "saml"-mål). */
export function itemCounter(inventory: InventoryData | null) {
  return {
    count: (id: string) => inventory?.bag.reduce((n, s) => n + (s?.id === id ? s.n : 0), 0) ?? 0,
    material: (id: string) => inventory?.pouch?.[id as MaterialId] ?? 0,
  };
}

/** Spillerens fremskridt (niveau, afleverede quests, nøgler), som UI'et kender det. */
export function progressOf(
  quests: QuestLogData | null,
  inventory: InventoryData | null,
  level: number,
  factions: Record<string, number> | null = null,
): Progress {
  const done = new Set(quests?.done ?? []);
  const keys = new Set(inventory?.keys ?? []);
  return {
    level,
    questDone: (q) => done.has(q),
    hasKey: (k) => keys.has(k),
    standing: (f) => factions?.[f] ?? FACTIONS[f].base,
  };
}

/** Status for hver quest en NPC har, set fra spillerens side. */
export function npcQuestMarkers(
  npc: NpcDef,
  quests: QuestLogData | null,
  inventory: InventoryData | null,
  level: number,
  factions: Record<string, number> | null = null,
): QuestMarkers | null {
  if (!quests) return null;
  const log = new QuestLog(quests);
  const items = itemCounter(inventory);
  const standing = progressOf(quests, inventory, level, factions).standing;
  const given = questsFrom(npc.id).map((q) => ({ kind: questKind(q.id), status: log.status(q.id, level, items, (k) => !!inventory?.keys?.includes(k), standing) }));
  // En besked, der venter på at blive afleveret hos denne NPC, vises som et "klar"-mærke.
  const waiting = (kind: QuestKind) => Object.entries(quests.active).some(([id, counts]) => questKind(id) === kind && QUESTS[id]?.objectives.some((o, i) => o.type === "talk" && o.npc === npc.id && !counts[i]));
  const mark = (kind: QuestKind): QuestMarker => {
    const has = (status: QuestMarker) => given.some((q) => q.kind === kind && q.status === status);
    if (waiting(kind) || has("ready")) return "ready";
    return has("available") ? "available" : has("active") ? "active" : null;
  };
  const marks = { story: mark("story"), craft: mark("craft") };
  return marks.story || marks.craft ? marks : null;
}

/**
 * Landsbyens NPC'er på klienten. De står fast (de er data i shared, ikke
 * i serverens state), drejer sig mod en, når man taler med dem, og vender
 * tilbage bagefter.
 */
export class NpcViews {
  readonly views = new Map<string, CharacterView>();
  /** Mærket over hver synlig NPC (til minimappet). */
  private readonly marks = new Map<string, QuestMarkers | null>();
  private facing: string | null = null;
  /** Vagterne (6.146) er figurer fra serveren; her er dem, der er på benene. */
  private readonly guards = new Map<string, CharacterView>();
  /** I zonens rum: vagterne kommer fra serveren, så de faste figurer skal ikke også stå der. */
  private live = false;
  /** Zonens NPC'er, hvis figur ikke er bygget endnu. */
  private waiting: NpcDef[] = [];
  private buildIn = 0;
  private progress: Progress = progressOf(null, null, 1);
  private present = true;
  private zoneId: ZoneId = "start";

  /** Figurerne bygges først med setZone, så startskærmen ikke henter dem. */
  constructor(private readonly scene: THREE.Scene) {}

  /** Skifter zone: kun zoner med NPC'er viser dem. */
  setZone(zone: ZoneDef) {
    this.present = zone.npcs;
    this.zoneId = zone.id;
    this.rebuild();
  }

  /** Tegner NPC'erne igen ud fra NPCS (når indholdet fra serveren er hentet). */
  rebuild() {
    for (const view of this.views.values()) view.dispose();
    this.views.clear();
    this.marks.clear();
    this.facing = null;
    this.waiting = this.present ? Object.values(NPCS).filter((n) => npcZone(n) === this.zoneId) : [];
    // I en stor zone bygges figurerne først, når man nærmer sig dem (se update).
    if (!ZONES[this.zoneId].tiles) for (const npc of this.waiting.splice(0)) this.build(npc);
  }

  /** Vagtens figur kom, eller den faldt (null). */
  setGuard(npcId: string, view: CharacterView | null) {
    if (!NPCS[npcId]) return;
    if (view) {
      this.guards.set(npcId, view);
      view.setQuestMarkers(this.marks.get(npcId) ?? null);
    } else {
      this.guards.get(npcId)?.setQuestMarkers(null);
      this.guards.delete(npcId);
    }
  }

  private fromServer(npc: NpcDef): boolean {
    return this.live && !!npc.guard;
  }

  /** Hvor NPC'en er nu; null, hvis det er en vagt, der er slået ud. */
  spot(npc: NpcDef): { x: number; z: number } | null {
    return this.fromServer(npc) ? (this.guards.get(npc.id)?.root.position ?? null) : npc;
  }

  private build(npc: NpcDef) {
    const view = new CharacterView({
      id: NPC_PREFIX + npc.id,
      name: npc.name,
      level: 1,
      kind: { type: "player", model: npc.model, appearance: NPC_LOOKS[npc.id] },
      npcTitle: npc.title,
    });
    view.setEquipment({
      ...NO_EQUIPMENT,
      mainHand: npc.equipment.mainHand ?? "",
      offHand: npc.equipment.offHand ?? "",
      head: npc.equipment.head ?? "",
      chest: npc.equipment.chest ?? "",
      legs: npc.equipment.legs ?? "",
      // En figur med eget ansigt (6.137) har kun det på, den bærer: ingen går barfodet i byen.
      feet: NPC_LOOKS[npc.id] ? "walking_boots" : "",
    });
    view.setTransform(npc.x, ZONES[this.zoneId].height(npc.x, npc.z), npc.z, npc.rotY);
    view.root.visible = npcAvailable(npc, this.progress) && !this.fromServer(npc);
    this.scene.add(view.root);
    view.setQuestMarkers(view.root.visible ? (this.marks.get(npc.id) ?? null) : null);
    this.views.set(npc.id, view);
  }

  get hitboxes(): THREE.Object3D[] {
    return [...this.views.values()].filter((v) => v.root.visible && v.root.parent).map((v) => v.hitbox);
  }

  /** NPC'erne, man kan se i zonen, til minimappet. */
  mapMarkers(): MapMarker[] {
    return this.here()
      .filter((n) => npcAvailable(n, this.progress))
      .flatMap((n) => {
        const at = this.spot(n);
        return at ? [{ kind: "npc" as const, x: at.x, z: at.z, name: n.name, quest: this.marks.get(n.id) ?? null }] : [];
      });
  }

  /** Alle zonens NPC'er, også dem, hvis figur ikke er bygget endnu. */
  private here(): NpcDef[] {
    return [...[...this.views.keys()].map((id) => NPCS[id]!), ...this.waiting];
  }

  /** `eye` er kameraet: i en stor zone tegnes kun NPC'erne i nærheden, og figurerne bygges én ad gangen. */
  update(dt: number, eye: { x: number; z: number }, live = false) {
    if (live !== this.live) {
      this.live = live;
      for (const [id, v] of this.views) if (NPCS[id]!.guard) v.root.visible = !live && npcAvailable(NPCS[id]!, this.progress);
    }
    if (!ZONES[this.zoneId].tiles) {
      for (const v of this.views.values()) v.update(dt);
      return;
    }
    const away = (n: NpcDef) => Math.hypot(n.x - eye.x, n.z - eye.z);
    this.buildIn -= dt;
    if (this.buildIn <= 0 && this.waiting.length > 0) {
      this.buildIn = BUILD_PAUSE;
      this.waiting.sort((a, b) => away(a) - away(b));
      if (away(this.waiting[0]!) < NPC_RANGE) this.build(this.waiting.shift()!);
    }
    for (const [id, v] of this.views) {
      const near = away(NPCS[id]!) < NPC_RANGE;
      if (near !== (v.root.parent !== null)) {
        if (near) this.scene.add(v.root);
        else v.root.removeFromParent();
      }
      if (near) v.update(dt);
    }
  }

  updateMarkers(quests: QuestLogData | null, inventory: InventoryData | null, level: number, factions: Record<string, number> | null = null) {
    this.progress = progressOf(quests, inventory, level, factions);
    for (const npc of this.here()) {
      // En NPC, der ikke er dukket op endnu (se NpcDef.requires), er ikke at se.
      const shown = npcAvailable(npc, this.progress);
      const mark = shown ? npcQuestMarkers(npc, quests, inventory, level, factions) : null;
      this.marks.set(npc.id, mark);
      this.guards.get(npc.id)?.setQuestMarkers(mark);
      const view = this.views.get(npc.id);
      if (!view) continue;
      view.root.visible = shown && !this.fromServer(npc);
      view.setQuestMarkers(mark);
    }
  }

  /** Den nærmeste NPC inden for `range` meter, eller null. */
  nearest(p: { x: number; z: number }, range: number): NpcDef | null {
    let best: NpcDef | null = null;
    let bestDist = range;
    for (const npc of Object.values(NPCS)) {
      if (npcZone(npc) !== this.zoneId || !npcAvailable(npc, this.progress)) continue;
      const at = this.spot(npc);
      if (!at) continue;
      const d = Math.hypot(at.x - p.x, at.z - p.z);
      if (d <= bestDist) {
        best = npc;
        bestDist = d;
      }
    }
    return best;
  }

  /** Drejer NPC'en mod spilleren (og den forrige tilbage). */
  face(npcId: string | null, p?: { x: number; z: number }) {
    if (this.facing && this.facing !== npcId) this.turn(this.facing, NPCS[this.facing]!.rotY);
    this.facing = npcId;
    if (npcId && p) {
      const npc = NPCS[npcId]!;
      this.turn(npcId, Math.atan2(p.x - npc.x, p.z - npc.z));
    }
  }

  private turn(npcId: string, rotY: number) {
    const npc = NPCS[npcId]!;
    this.views.get(npcId)?.setTransform(npc.x, ZONES[this.zoneId].height(npc.x, npc.z), npc.z, rotY);
  }
}
