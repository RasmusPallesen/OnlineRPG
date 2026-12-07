import * as THREE from "three";
import {
  NPCS,
  QuestLog,
  questsFrom,
  terrainHeight,
  type InventoryData,
  type NpcDef,
  type QuestLogData,
} from "@onlinerpg/shared";
import { CharacterView, type QuestMarker } from "./engine/CharacterView";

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

/** Status for hver quest en NPC har, set fra spillerens side. */
export function npcQuestMarker(
  npc: NpcDef,
  quests: QuestLogData | null,
  inventory: InventoryData | null,
  level: number,
): QuestMarker {
  if (!quests) return null;
  const log = new QuestLog(quests);
  const items = itemCounter(inventory);
  const statuses = questsFrom(npc.id).map((q) => log.status(q.id, level, items));
  if (statuses.includes("ready")) return "ready";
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
  private facing: string | null = null;

  constructor(private readonly scene: THREE.Scene) {
    this.rebuild();
  }

  /** Tegner NPC'erne igen ud fra NPCS (når indholdet fra serveren er hentet). */
  rebuild() {
    for (const view of this.views.values()) view.dispose();
    this.views.clear();
    this.facing = null;
    for (const npc of Object.values(NPCS)) {
      const view = new CharacterView({
        id: NPC_PREFIX + npc.id,
        name: npc.name,
        level: 1,
        kind: { type: "player", model: npc.model },
        npcTitle: npc.title,
      });
      view.setEquipment({
        mainHand: npc.equipment.mainHand ?? "",
        offHand: npc.equipment.offHand ?? "",
        head: npc.equipment.head ?? "",
        chest: npc.equipment.chest ?? "",
        legs: npc.equipment.legs ?? "",
      });
      view.setTransform(npc.x, terrainHeight(npc.x, npc.z), npc.z, npc.rotY);
      this.scene.add(view.root);
      this.views.set(npc.id, view);
    }
  }

  get hitboxes(): THREE.Object3D[] {
    return [...this.views.values()].map((v) => v.hitbox);
  }

  update(dt: number) {
    for (const v of this.views.values()) v.update(dt);
  }

  updateMarkers(quests: QuestLogData | null, inventory: InventoryData | null, level: number) {
    for (const [id, view] of this.views) view.setQuestMarker(npcQuestMarker(NPCS[id]!, quests, inventory, level));
  }

  /** Den nærmeste NPC inden for `range` meter, eller null. */
  nearest(p: { x: number; z: number }, range: number): NpcDef | null {
    let best: NpcDef | null = null;
    let bestDist = range;
    for (const npc of Object.values(NPCS)) {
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
    this.views.get(npcId)?.setTransform(npc.x, terrainHeight(npc.x, npc.z), npc.z, rotY);
  }
}
