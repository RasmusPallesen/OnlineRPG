import * as THREE from "three";
import { ITEMS, MONSTERS, type CharacterModel, type Locomotion, type MonsterKind } from "@onlinerpg/shared";
import { Nameplate } from "./Nameplate";
import { tintedMaterial } from "./armorTint";
import {
  instantiateCharacter,
  instantiateMonster,
  instantiateItem,
  loadCharacterAnimations,
  loadMonsterAnimations,
} from "./assets";

/** Hvilken KayKit-animation hver bevægelsestilstand bruger. */
const CLIP_FOR: Record<Locomotion, string> = {
  idle: "Idle",
  walk: "Walking_A",
  run: "Running_A",
  back: "Walking_Backwards",
  strafeLeft: "Running_Strafe_Left",
  strafeRight: "Running_Strafe_Right",
  jump: "Jump_Idle",
  fall: "Jump_Idle",
};

const FADE = 0.18;
/** Ind- og udtoning af angrebsanimationer oven på bevægelsen (sekunder). */
const ACTION_FADE_IN = 0.08;
const ACTION_FADE_OUT = 0.2;

/** Det synlige udstyr (genstands-id'er; tom streng = intet). */
export interface VisibleEquipment {
  mainHand: string;
  offHand: string;
  head: string;
  chest: string;
  legs: string;
}

/** Knoglen hver plads hænger på (navne som GLTFLoader renser dem). */
const SLOT_BONES = { mainHand: "handslotr", offHand: "handslotl", head: "head" } as const;
/** Kropsdele der farves af rustning på bryst og ben. */
const CHEST_PARTS = /_(Body|ArmLeft|ArmRight|Cloak)$/;
const LEG_PARTS = /_(LegLeft|LegRight)$/;

function tintOf(id: string): string | null {
  const visual = ITEMS[id]?.visual;
  return visual && "tint" in visual ? visual.tint : null;
}

/** Knogler i overkroppen (navne som GLTFLoader renser dem: "upperarm.l" → "upperarml"). */
const isUpperBody = (bone: string) => /^(spine|chest|head|upperarm|lowerarm|wrist|hand|elbow)/.test(bone);

export type ViewKind = { type: "player"; model: CharacterModel } | { type: "monster"; kind: MonsterKind };

export interface ViewOptions {
  /** sessionId eller monster-id; bruges når man klikker på figuren. */
  id: string;
  name: string;
  level: number;
  kind: ViewKind;
  isLocal?: boolean;
  /** En NPC: venlig farve og titel i stedet for niveau og livsbjælke. */
  npcTitle?: string;
}

/** Tegnet over en NPC: "!" har en quest til en, "?" venter på at man afleverer. */
export type QuestMarker = "available" | "ready" | "active" | null;

interface Overlay {
  action: THREE.AnimationAction;
  bones: THREE.Object3D[];
  elapsed: number;
  duration: number;
}

/**
 * Visuel repræsentation af en figur eller et monster: model, animationer,
 * navneskilt og en usynlig "klikflade" til at vælge den som mål.
 *
 * Bevægelsesanimationen kører i én mixer. Angreb og "ramt" afspilles i en
 * anden mixer ovenpå og blandes kun ind i overkroppen, så figuren kan løbe
 * og slå på samme tid. Står den stille, bruges hele kroppen.
 */
export class CharacterView {
  readonly root = new THREE.Group();
  /** Usynlig cylinder der rammes, når man klikker på figuren. */
  readonly hitbox: THREE.Mesh;
  readonly nameplate: Nameplate;
  private mixer: THREE.AnimationMixer | null = null;
  private overlayMixer: THREE.AnimationMixer | null = null;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly clips = new Map<string, THREE.AnimationClip>();
  private readonly overlayClips = new Map<string, { full: THREE.AnimationClip; upper: THREE.AnimationClip }>();
  private bones: THREE.Object3D[] = [];
  private upperBones: THREE.Object3D[] = [];
  private current: THREE.AnimationAction | null = null;
  private overlay: Overlay | null = null;
  private locomotion: Locomotion = "idle";
  private dead = false;
  /** En hel-krops-animation (fx opvågning) der kører, indtil den er færdig. */
  private special: THREE.AnimationAction | null = null;
  private pendingSpawn = false;
  private disposed = false;
  /** Hast-effekt: lysende ring ved fødderne og striber, der stiger op. */
  private haste: THREE.Group | null = null;
  private readonly savedQuat: THREE.Quaternion[] = [];
  private readonly savedPos: THREE.Vector3[] = [];
  private model: THREE.Object3D | null = null;
  private equipment: VisibleEquipment = { mainHand: "", offHand: "", head: "", chest: "", legs: "" };
  /** Våbenmodeller hængt på hænderne (fjernes, når udstyret skifter). */
  private attached: THREE.Object3D[] = [];
  private equipmentVersion = 0;
  private hips: THREE.Object3D | null = null;
  private questMarker: THREE.Sprite | null = null;
  private questMarkerKind: QuestMarker = null;
  private age = 0;
  /** Størrelse i forhold til et almindeligt skelet (kaptajnen og kongen er større). */
  private readonly scale: number;

  constructor(readonly options: ViewOptions) {
    const isMonster = options.kind.type === "monster";
    const def = options.kind.type === "monster" ? MONSTERS[options.kind.kind] : undefined;
    this.scale = def?.scale ?? 1;
    this.nameplate = new Nameplate(options.name, options.level, {
      color: options.npcTitle ? "#9fe27f" : options.isLocal ? "#ffe08a" : def?.rare ? "#c58bff" : def?.elite ? "#ffd23a" : isMonster ? "#ff8a7a" : "#ffffff",
      showHealth: !options.npcTitle,
      subtitle: options.npcTitle,
    });
    this.nameplate.sprite.position.y = 2.6 * this.scale;
    this.root.add(this.nameplate.sprite);

    this.hitbox = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 2, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    this.hitbox.position.y = this.scale;
    this.hitbox.scale.setScalar(this.scale);
    this.hitbox.userData.entityId = options.id;
    this.root.add(this.hitbox);

    void this.loadModel();
  }

  get isDead(): boolean {
    return this.dead;
  }

  /** Viser (eller fjerner) et udråbstegn eller spørgsmålstegn over hovedet. */
  setQuestMarker(marker: QuestMarker) {
    if (marker === this.questMarkerKind) return;
    this.questMarkerKind = marker;
    if (this.questMarker) {
      this.root.remove(this.questMarker);
      this.questMarker = null;
    }
    if (!marker) return;
    const glyph = marker === "available" ? "!" : "?";
    const color = marker === "active" ? "#b8b8b8" : "#ffd23a";
    this.questMarker = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTexture(glyph, color), depthWrite: false }));
    this.questMarker.scale.set(0.7, 0.7, 1);
    this.questMarker.position.y = 3.25;
    this.questMarker.renderOrder = 11;
    this.root.add(this.questMarker);
  }

  setTransform(x: number, y: number, z: number, rotY: number) {
    this.root.position.set(x, y, z);
    this.root.rotation.y = rotY;
  }

  setLocomotion(locomotion: Locomotion) {
    if (locomotion === this.locomotion) return;
    this.locomotion = locomotion;
    if (!this.dead && !this.special) this.play(CLIP_FOR[locomotion]);
  }

  setHealth(hp: number, maxHp: number) {
    this.nameplate.setHealth(hp, maxHp);
  }

  setLevel(level: number) {
    this.nameplate.setLevel(level);
  }

  /** Viser døden (en gang) eller vender tilbage til livet. */
  setDead(dead: boolean) {
    if (dead === this.dead) return;
    this.dead = dead;
    this.stopOverlay();
    this.special = null;
    this.nameplate.setDimmed(dead);
    if (dead) {
      const death = this.options.kind.type === "monster" ? "Death_C_Skeletons" : "Death_A";
      this.play(this.clips.has(death) ? death : "Death_A", FADE, true);
    } else {
      this.play(CLIP_FOR[this.locomotion]);
    }
  }

  /** Viser det udstyr, figuren eller monstret bærer. */
  setEquipment(equipment: VisibleEquipment) {
    const e = this.equipment;
    if ((Object.keys(e) as Array<keyof VisibleEquipment>).every((k) => e[k] === equipment[k])) return;
    this.equipment = { ...equipment };
    void this.applyEquipment();
  }

  /** Monstre der dukker op, kravler op af jorden. */
  playSpawn() {
    if (!this.mixer) {
      this.pendingSpawn = true;
      return;
    }
    const action = this.actions.get("Spawn_Ground_Skeletons");
    if (!action || this.dead) return;
    this.special = action;
    this.play("Spawn_Ground_Skeletons", 0, true);
  }

  /** Afspiller en angrebs- eller "ramt"-animation oven på bevægelsen. */
  playAction(clipName: string) {
    if (this.dead || this.special || !this.overlayMixer) return;
    const clips = this.overlayClips.get(clipName) ?? this.buildOverlayClip(clipName);
    if (!clips) return;
    const upperOnly = this.locomotion !== "idle";
    const clip = upperOnly ? clips.upper : clips.full;
    this.stopOverlay();
    const action = this.overlayMixer.clipAction(clip);
    action.reset().setLoop(THREE.LoopOnce, 1).play();
    action.clampWhenFinished = true;
    this.overlay = {
      action,
      bones: upperOnly ? this.upperBones : this.bones,
      elapsed: 0,
      duration: clip.duration,
    };
  }

  playHit() {
    this.playAction("Hit_A");
  }

  /** Tænder/slukker den visuelle effekt for fartbuffet Hast. */
  setHaste(on: boolean) {
    if (on === (this.haste !== null)) return;
    if (!on) {
      this.disposeHaste();
      return;
    }
    const group = new THREE.Group();
    const mat = () =>
      new THREE.MeshBasicMaterial({
        color: 0x7fe8ff,
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 32), mat());
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    ring.name = "ring";
    group.add(ring);
    const streakGeo = new THREE.PlaneGeometry(0.04, 0.5);
    for (let i = 0; i < 6; i++) {
      const streak = new THREE.Mesh(streakGeo, mat());
      const a = (i / 6) * Math.PI * 2;
      streak.userData = { a, phase: i / 6 };
      streak.name = "streak";
      streak.position.set(Math.cos(a) * 0.6, 0.5, Math.sin(a) * 0.6);
      streak.rotation.y = -a + Math.PI / 2;
      group.add(streak);
    }
    this.haste = group;
    this.root.add(group);
  }

  private disposeHaste() {
    const g = this.haste;
    if (!g) return;
    this.haste = null;
    g.removeFromParent();
    const geos = new Set<THREE.BufferGeometry>();
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        geos.add(o.geometry);
        (o.material as THREE.Material).dispose();
      }
    });
    geos.forEach((geo) => geo.dispose());
  }

  private animateHaste() {
    const g = this.haste;
    if (!g) return;
    const t = this.age;
    for (const child of g.children) {
      const m = child as THREE.Mesh;
      const mat = m.material as THREE.MeshBasicMaterial;
      if (child.name === "ring") {
        child.scale.setScalar(1 + Math.sin(t * 6) * 0.08);
        mat.opacity = 0.45 + Math.sin(t * 6) * 0.15;
      } else {
        const f = (t * 1.6 + (child.userData.phase as number)) % 1;
        child.position.y = 0.1 + f * 1.7;
        mat.opacity = Math.sin(f * Math.PI) * 0.7;
      }
    }
  }

  update(dt: number) {
    this.age += dt;
    this.animateHaste();
    if (this.questMarker) this.questMarker.position.y = 3.25 + Math.sin(this.age * 2.5) * 0.08;
    this.mixer?.update(dt);
    const overlay = this.overlay;
    if (!overlay || !this.overlayMixer) return;

    // Gem bevægelsens pose, læg angrebet ovenpå, og bland de to.
    const { bones } = overlay;
    for (let i = 0; i < bones.length; i++) {
      (this.savedQuat[i] ??= new THREE.Quaternion()).copy(bones[i]!.quaternion);
      (this.savedPos[i] ??= new THREE.Vector3()).copy(bones[i]!.position);
    }
    overlay.elapsed += dt;
    this.overlayMixer.update(dt);
    const t = overlay.elapsed;
    const w = Math.min(1, t / ACTION_FADE_IN, Math.max(0, (overlay.duration - t) / ACTION_FADE_OUT));
    for (let i = 0; i < bones.length; i++) {
      const bone = bones[i]!;
      bone.quaternion.copy(this.savedQuat[i]!.slerp(bone.quaternion, w));
      bone.position.copy(this.savedPos[i]!.lerp(bone.position, w));
    }
    if (overlay.elapsed >= overlay.duration) this.stopOverlay();
  }

  /** Verdenspunkt over hovedet (til skadetal og projektiler). */
  headPosition(target = new THREE.Vector3()): THREE.Vector3 {
    return target.copy(this.root.position).setY(this.root.position.y + 2.1);
  }

  /** Hvor kroppen ligger på jorden (et lig ligger ikke, hvor figuren stod). */
  groundPosition(target = new THREE.Vector3()): THREE.Vector3 {
    if (!this.hips) return target.copy(this.root.position);
    this.hips.getWorldPosition(target);
    return target.setY(this.root.position.y);
  }

  chestPosition(target = new THREE.Vector3()): THREE.Vector3 {
    return target.copy(this.root.position).setY(this.root.position.y + 1.2);
  }

  dispose() {
    this.disposed = true;
    this.mixer?.stopAllAction();
    this.overlayMixer?.stopAllAction();
    this.root.removeFromParent();
    this.disposeHaste();
    this.nameplate.dispose();
    this.hitbox.geometry.dispose();
    (this.hitbox.material as THREE.Material).dispose();
  }

  private stopOverlay() {
    this.overlay?.action.stop();
    this.overlay = null;
  }

  private async loadModel() {
    const { kind } = this.options;
    const [obj, clips] =
      kind.type === "player"
        ? await Promise.all([instantiateCharacter(kind.model), loadCharacterAnimations()])
        : await Promise.all([instantiateMonster(kind.kind), loadMonsterAnimations()]);
    if (this.disposed) return;

    this.model = obj;
    await this.applyEquipment();
    if (this.disposed) return;

    obj.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bones.push(o);
    });
    this.upperBones = this.bones.filter((b) => isUpperBody(b.name));
    this.hips = this.bones.find((b) => b.name === "hips") ?? null;

    obj.scale.setScalar(this.scale);
    this.root.add(obj);
    this.mixer = new THREE.AnimationMixer(obj);
    this.overlayMixer = new THREE.AnimationMixer(obj);
    for (const clip of clips) {
      this.clips.set(clip.name, clip);
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }
    this.mixer.addEventListener("finished", (e) => {
      if (e.action === this.special) {
        this.special = null;
        if (!this.dead) this.play(CLIP_FOR[this.locomotion]);
      }
    });

    if (this.dead) {
      const death = this.options.kind.type === "monster" ? "Death_C_Skeletons" : "Death_A";
      this.play(death, 0, true);
      // Allerede død ved indlæsning: spring til slutningen af animationen.
      const action = this.actions.get(death);
      if (action) action.time = action.getClip().duration;
    } else if (this.pendingSpawn) {
      this.playSpawn();
    } else {
      this.play(CLIP_FOR[this.locomotion], 0);
    }
  }

  /**
   * Viser udstyret: våben, skjolde og hatte hænges på knoglerne som
   * modeller, og rustning farver kroppen. Figurernes og skeletternes egne
   * våben og hatte (ikke-skinnede dele) skjules, så kun det, figuren
   * faktisk bærer, ses.
   */
  private async applyEquipment() {
    const obj = this.model;
    if (!obj) return;
    const version = ++this.equipmentVersion;
    const eq = this.equipment;
    const models: Array<{ name: string; bone: string }> = [];
    for (const slot of ["mainHand", "offHand", "head"] as const) {
      const visual = ITEMS[eq[slot]]?.visual;
      if (visual && "model" in visual) models.push({ name: visual.model, bone: SLOT_BONES[slot] });
    }
    const loaded = await Promise.all(models.map((m) => instantiateItem(m.name)));
    // Udstyret kan være skiftet igen, mens modellerne blev hentet.
    if (this.disposed || version !== this.equipmentVersion) return;

    const chestTint = tintOf(eq.chest);
    const legsTint = tintOf(eq.legs);
    obj.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || this.attached.some((a) => isInside(o, a))) return;
      const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh;
      mesh.visible = skinned || o.name.endsWith("_Cape");
      if (!skinned) return;
      const base = (mesh.userData.baseMaterial ??= mesh.material) as THREE.Material;
      const tint = CHEST_PARTS.test(o.name) ? chestTint : LEG_PARTS.test(o.name) ? legsTint : null;
      mesh.material = tint ? tintedMaterial(base, tint) : base;
    });
    for (const a of this.attached) a.removeFromParent();
    this.attached = [];
    loaded.forEach((item, i) => {
      const bone = obj.getObjectByName(models[i]!.bone);
      if (!bone) return;
      bone.add(item);
      this.attached.push(item);
    });
  }

  private buildOverlayClip(name: string) {
    const clip = this.clips.get(name);
    if (!clip) return null;
    const upperTracks = clip.tracks.filter((t) => isUpperBody(THREE.PropertyBinding.parseTrackName(t.name).nodeName));
    const entry = { full: clip, upper: new THREE.AnimationClip(`${name}_upper`, clip.duration, upperTracks) };
    this.overlayClips.set(name, entry);
    return entry;
  }

  private play(clipName: string, fade = FADE, once = false) {
    const next = this.actions.get(clipName);
    if (!next || next === this.current) return;
    next.reset().setEffectiveWeight(1);
    if (once) {
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
    } else {
      next.setLoop(THREE.LoopRepeat, Infinity);
    }
    next.play();
    if (this.current && fade > 0) next.crossFadeFrom(this.current, fade, true);
    else this.current?.stop();
    this.current = next;
  }
}

function isInside(o: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === ancestor) return true;
  return false;
}

const markerTextures = new Map<string, THREE.CanvasTexture>();

/** Et stort, tykt "!" eller "?" med sort kant (deles mellem alle NPC'er). */
function markerTexture(glyph: string, color: string): THREE.CanvasTexture {
  const key = glyph + color;
  let texture = markerTextures.get(key);
  if (!texture) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d")!;
    ctx.font = "900 110px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 14;
    ctx.strokeStyle = "rgba(40,25,0,0.9)";
    ctx.strokeText(glyph, 64, 70);
    ctx.fillStyle = color;
    ctx.fillText(glyph, 64, 70);
    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    markerTextures.set(key, texture);
  }
  return texture;
}
