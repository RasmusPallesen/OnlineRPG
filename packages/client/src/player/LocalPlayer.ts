import * as THREE from "three";
import {
  CharacterBody,
  EMPTY_INPUT,
  SERVER_PATCH_RATE,
  SIM_DT,
  encodeInput,
  quantizeYaw,
  type CharacterState,
  type SequencedInput,
  type WireInput,
  type ZonePhysics,
} from "@onlinerpg/shared";
import type { Keyboard } from "../input/Keyboard";
import type { ThirdPersonCamera } from "../engine/ThirdPersonCamera";
import type { CharacterView } from "../engine/CharacterView";
import { lerpAngle } from "../util/math";

/** Max simuleringstrin pr. frame, så en langsom frame ikke låser spillet. */
const MAX_STEPS_PER_FRAME = 8;
/** Input sendes samlet med samme takt som serveren sender state. */
const SEND_INTERVAL = 1 / SERVER_PATCH_RATE;
/** Hvor hurtigt en lille korrektion fra serveren glides ud (pr. sekund). */
const CORRECTION_DECAY = 12;
/** Større afvigelser end dette springes direkte til i stedet for at glides. */
const SNAP_DISTANCE = 3;

/** Så længe (ms) må et billede bruge på at gøre jorden længere fremme klar. */
const AHEAD_BUDGET_MS = 1;

/** Den del af serverens state, der skal til for at genberegne bevægelsen. */
export type ServerCharacterState = Pick<CharacterState, "x" | "y" | "z" | "rotY" | "vy" | "vx" | "vz" | "grounded"> & {
  ack: number;
  /** En død figur står stille; serveren ignorerer bevægelse, og det gør forudsigelsen også. */
  dead: boolean;
};

/**
 * Den spiller man selv styrer.
 *
 * Client-side prediction: hvert input anvendes lokalt med det samme
 * (samme kode som serveren), gemmes med et sekvensnummer og sendes til
 * serveren. Når serveren svarer med sin tilstand og det seneste input den
 * har behandlet (`ack`), sættes figuren til serverens tilstand, og de
 * input serveren endnu ikke har set, afspilles igen (reconciliation).
 * Små afvigelser glides ud visuelt, så korrektioner ikke ses som hop.
 */
export class LocalPlayer {
  readonly body: CharacterBody;
  readonly renderPosition = new THREE.Vector3();
  /** Seneste målte afvigelse mellem forudsigelse og server (meter). */
  lastCorrection = 0;
  /** Fartfaktor fra buffs (Hast), som serveren også bruger. */
  speedScale = 1;
  /** Sat, mens forbindelsen genoprettes: figuren står stille lokalt. */
  frozen = false;

  private accumulator = 0;
  private readonly prev = new THREE.Vector3();
  private readonly curr = new THREE.Vector3();
  private prevRot = 0;
  /** Visuel forskydning der glides mod nul efter en korrektion. */
  private readonly correction = new THREE.Vector3();

  private seq = 0;
  private dead: boolean;
  private pending: SequencedInput[] = [];
  private outbox: WireInput[] = [];
  private sendTimer = 0;

  constructor(
    private readonly physics: ZonePhysics,
    readonly view: CharacterView,
    private readonly keyboard: Keyboard,
    private readonly camera: ThirdPersonCamera,
    private readonly sendInputs: (inputs: WireInput[]) => void,
    spawn: ServerCharacterState,
  ) {
    this.body = new CharacterBody(physics, spawn.x, spawn.z, spawn.rotY);
    this.body.applyState(spawn);
    this.dead = spawn.dead;
    this.camera.yaw = spawn.rotY;
    this.curr.set(spawn.x, spawn.y, spawn.z);
    this.prev.copy(this.curr);
    this.prevRot = spawn.rotY;
  }

  private readInput(): SequencedInput {
    const k = this.keyboard;
    // Død, eller forbindelsen er tabt: stå stille. Input sendt uden forbindelse
    // kan gå tabt, og så ville figuren hoppe tilbage, når serveren svarer igen.
    if (this.dead || this.frozen) return { ...EMPTY_INPUT, seq: ++this.seq, yaw: quantizeYaw(this.body.state.rotY) };
    return {
      seq: ++this.seq,
      forward: k.axis(["KeyS", "ArrowDown"], ["KeyW", "ArrowUp"]),
      strafe: k.axis(["KeyA", "ArrowLeft"], ["KeyD", "ArrowRight"]),
      // Samme afrundede værdi som serveren får, så forudsigelsen er eksakt.
      yaw: quantizeYaw(this.camera.yaw),
      jump: k.isDown("Space"),
      walk: k.isDown("ShiftLeft", "ShiftRight"),
    };
  }

  update(dt: number) {
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= SIM_DT && steps < MAX_STEPS_PER_FRAME) {
      const input = this.readInput();
      this.prev.copy(this.curr);
      this.prevRot = this.body.state.rotY;
      this.body.step(input, undefined, this.speedScale);
      this.curr.set(this.body.state.x, this.body.state.y, this.body.state.z);
      this.pending.push(input);
      this.outbox.push(encodeInput(input));
      this.accumulator -= SIM_DT;
      steps++;
    }
    if (steps === MAX_STEPS_PER_FRAME) this.accumulator = 0;

    // Jorden længere fremme bygges lidt ad gangen, så løbet ikke stopper ved hvert nyt felt.
    const until = performance.now() + AHEAD_BUDGET_MS;
    this.physics.prepareAhead(this.curr.x, this.curr.z, () => performance.now() >= until);

    this.sendTimer += dt;
    if (this.sendTimer >= SEND_INTERVAL && this.outbox.length > 0) {
      this.sendInputs(this.outbox);
      this.outbox = [];
      this.sendTimer = 0;
    }

    this.correction.multiplyScalar(Math.exp(-CORRECTION_DECAY * dt));

    const alpha = this.accumulator / SIM_DT;
    this.renderPosition.lerpVectors(this.prev, this.curr, alpha).add(this.correction);
    const rot = lerpAngle(this.prevRot, this.body.state.rotY, alpha);
    this.view.setTransform(this.renderPosition.x, this.renderPosition.y, this.renderPosition.z, rot);
    this.view.setLocomotion(this.body.state.locomotion);
  }

  /** Kaldes når serveren har sendt en ny tilstand for vores figur. */
  reconcile(server: ServerCharacterState) {
    // Input serveren har behandlet, er ikke længere i spil.
    while (this.pending.length > 0 && this.pending[0]!.seq <= server.ack) this.pending.shift();

    const before = new THREE.Vector3(this.body.state.x, this.body.state.y, this.body.state.z);
    this.dead = server.dead;
    this.body.applyState(server);
    // Serveren lader en død figur stå stille, uanset hvad den har sendt.
    for (const input of this.pending) {
      this.body.step(this.dead ? { ...EMPTY_INPUT, yaw: this.body.state.rotY } : input, undefined, this.speedScale);
    }
    const after = new THREE.Vector3(this.body.state.x, this.body.state.y, this.body.state.z);

    const error = before.distanceTo(after);
    this.lastCorrection = error;
    if (error < 1e-4) return;

    // Flyt interpolationspunkterne med, og glid forskellen visuelt ud.
    const delta = after.clone().sub(before);
    this.prev.add(delta);
    this.curr.add(delta);
    if (error < SNAP_DISTANCE) this.correction.sub(delta);
    else this.correction.set(0, 0, 0);
  }

  dispose() {
    this.body.dispose();
    this.view.dispose();
  }
}
