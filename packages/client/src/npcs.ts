import * as THREE from "three";
import {
  NPCS,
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
} from "@onlinerpg/shared";
import { CharacterView, NO_EQUIPMENT, type QuestMarker } from "./engine/CharacterView";
import type { MapMarker } from "./ui/mapView";

/** Id'er på NPC'ernes klikflader (så de ikke forveksles med spillere og monstre). */
const NPC_PREFIX = "npc:";

export const npcIdOfHitbox = (entityId: string): string | null =>
  entityId.startsWith(NPC_PREFIX) ? entityId.slice(NPC_PREFIX.length) : null;

/** Tæller genstande i en taske (til quests med "saml"-mål). */
export function itemCounter(inventory: InventoryData | null) {
  return {
    count: (id: string) => inventory?.bag.reduce((n, s) => n + (s?.id === id ? s.n : 0), 0) ?? 0,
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
export function npcQuestMarker(
  npc: NpcDef,
  quests: QuestLogData | null,
  inventory: InventoryData | null,
  level: number,
  factions: Record<string, number> | null = null,
): QuestMarker {
  if (!quests) return null;
  const log = new QuestLog(quests);
  const items = itemCounter(inventory);
  const statuses = questsFrom(npc.id).map((q) => log.status(q.id, level, items, (k) => !!inventory?.keys?.includes(k), progressOf(quests, inventory, level, factions).standing));
  // En besked, der venter på at blive afleveret hos denne NPC, vises som et "klar"-mærke.
  const waiting = Object.entries(quests.active).some(([id, counts]) => QUESTS[id]?.objectives.some((o, i) => o.type === "talk" && o.npc === npc.id && !counts[i]));
  if (waiting || statuses.includes("ready")) return "ready";
  if (statuses.includes("available")) return "available";
  if (statuses.includes("active")) return "active";
  return null;
}

/**
 * Landsbyens NPC'er på klienten. De står fast (de er data i shared, ikke
 * i serverens state), drejer sig mod en, når man taler med dem, og vender
 * tilbage bagefter.
 */
export class NpcViews {
  readonly views = new Map<string, CharacterView>();
  /** Mærket over hver synlig NPC (til minimappet). */
  private readonly marks = new Map<string, QuestMarker>();
  private facing: string | null = null;
  private progress: Progress = progressOf(null, null, 1);
  private present = true;
  private zoneId: ZoneId = "start";

  constructor(private readonly scene: THREE.Scene) {
    this.rebuild();
  }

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
    // Kun startzonen har byens NPC'er.
    for (const npc of this.present ? Object.values(NPCS).filter((n) => npcZone(n) === this.zoneId) : []) {
      const view = new CharacterView({
        id: NPC_PREFIX + npc.id,
        name: npc.name,
        level: 1,
        kind: { type: "player", model: npc.model },
        npcTitle: npc.title,
      });
      view.setEquipment({
        ...NO_EQUIPMENT,
        mainHand: npc.equipment.mainHand ?? "",
        offHand: npc.equipment.offHand ?? "",
        head: npc.equipment.head ?? "",
        chest: npc.equipment.chest ?? "",
        legs: npc.equipment.legs ?? "",
      });
      view.setTransform(npc.x, ZONES[this.zoneId].height(npc.x, npc.z), npc.z, npc.rotY);
      view.root.visible = npcAvailable(npc, this.progress);
      this.scene.add(view.root);
      this.views.set(npc.id, view);
    }
  }

  get hitboxes(): THREE.Object3D[] {
    return [...this.views.values()].filter((v) => v.root.visible).map((v) => v.hitbox);
  }

  /** NPC'erne, man kan se i zonen, til minimappet. */
  mapMarkers(): MapMarker[] {
    return [...this.views]
      .filter(([, v]) => v.root.visible)
      .map(([id]) => ({ kind: "npc", x: NPCS[id]!.x, z: NPCS[id]!.z, name: NPCS[id]!.name, quest: this.marks.get(id) ?? null }));
  }

  update(dt: number) {
    for (const v of this.views.values()) v.update(dt);
  }

  updateMarkers(quests: QuestLogData | null, inventory: InventoryData | null, level: number, factions: Record<string, number> | null = null) {
    this.progress = progressOf(quests, inventory, level, factions);
    for (const [id, view] of this.views) {
      const npc = NPCS[id]!;
      // En NPC, der ikke er dukket op endnu (se NpcDef.requires), er ikke at se.
      view.root.visible = npcAvailable(npc, this.progress);
      const mark = view.root.visible ? npcQuestMarker(npc, quests, inventory, level, factions) : null;
      view.setQuestMarker(mark);
      this.marks.set(id, mark);
    }
  }

  /** Den nærmeste NPC inden for `range` meter, eller null. */
  nearest(p: { x: number; z: number }, range: number): NpcDef | null {
    let best: NpcDef | null = null;
    let bestDist = range;
    for (const npc of Object.values(NPCS)) {
      if (npcZone(npc) !== this.zoneId || !npcAvailable(npc, this.progress)) continue;
      const d = Math.hypot(npc.x - p.x, npc.z - p.z);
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
