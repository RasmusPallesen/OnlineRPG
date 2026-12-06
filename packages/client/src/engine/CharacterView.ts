import * as THREE from "three";
import type { CharacterModel, Locomotion } from "@onlinerpg/shared";
import { instantiateCharacter, loadCharacterAnimations } from "./assets";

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

/**
 * Hver KayKit-figur har alle sine våben og skjolde med i filen. Indtil
 * udstyrssystemet (M5) bestemmer det, vises et fast standardudstyr.
 */
const DEFAULT_LOADOUT: Record<CharacterModel, string[]> = {
  knight: ["1H_Sword", "Round_Shield", "Knight_Helmet"],
  barbarian: ["2H_Axe", "Barbarian_Hat"],
  mage: ["2H_Staff", "Mage_Hat"],
  rogue: ["Knife", "Knife_Offhand"],
};

/** Kropsdele hedder <Model>_<Del>; alt andet er udstyr der kan vises/skjules. */
const BODY_PARTS = ["_Cape", "_ArmLeft", "_ArmRight", "_Body", "_Head", "_LegLeft", "_LegRight"];

/**
 * Visuel repræsentation af en figur: model, animationer og navneskilt.
 * Modellen indlæses asynkront; indtil da er `root` blot en tom gruppe.
 */
export class CharacterView {
  readonly root = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private locomotion: Locomotion = "idle";
  private readonly label: THREE.Sprite;
  private disposed = false;

  constructor(name: string, model: CharacterModel, isLocal: boolean) {
    this.label = createNameLabel(name, isLocal ? "#ffe08a" : "#ffffff");
    this.label.position.y = 2.75;
    this.root.add(this.label);
    void this.loadModel(model);
  }

  setTransform(x: number, y: number, z: number, rotY: number) {
    this.root.position.set(x, y, z);
    this.root.rotation.y = rotY;
  }

  setLocomotion(locomotion: Locomotion) {
    if (locomotion === this.locomotion) return;
    this.locomotion = locomotion;
    this.play(CLIP_FOR[locomotion]);
  }

  update(dt: number) {
    this.mixer?.update(dt);
  }

  dispose() {
    this.disposed = true;
    this.mixer?.stopAllAction();
    this.root.removeFromParent();
    this.label.material.map?.dispose();
    this.label.material.dispose();
  }

  private async loadModel(model: CharacterModel) {
    const [obj, clips] = await Promise.all([instantiateCharacter(model), loadCharacterAnimations()]);
    if (this.disposed) return;
    const loadout = new Set(DEFAULT_LOADOUT[model]);
    obj.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      const isBody = BODY_PARTS.some((part) => o.name.endsWith(part));
      o.visible = isBody || loadout.has(o.name);
    });
    this.root.add(obj);
    this.mixer = new THREE.AnimationMixer(obj);
    for (const clip of clips) this.actions.set(clip.name, this.mixer.clipAction(clip));
    this.play(CLIP_FOR[this.locomotion], 0);
  }

  private play(clipName: string, fade = FADE) {
    const next = this.actions.get(clipName);
    if (!next || next === this.current) return;
    next.reset().setEffectiveWeight(1).play();
    if (this.current) next.crossFadeFrom(this.current, fade, true);
    this.current = next;
  }
}

function createNameLabel(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.font = "bold 30px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(0,0,0,0.75)";
  ctx.strokeText(text, 128, 32);
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 32);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false }));
  sprite.scale.set(1.8, 0.45, 1);
  return sprite;
}
