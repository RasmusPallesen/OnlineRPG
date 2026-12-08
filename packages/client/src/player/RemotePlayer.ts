import { SERVER_PATCH_RATE, type Locomotion } from "@onlinerpg/shared";
import type { CharacterView } from "../engine/CharacterView";
import { lerpAngle } from "../util/math";

/**
 * Andre spillere vises lidt "bagud" i tid og interpoleres mellem to
 * kendte server-tilstande. Med 20 opdateringer i sekundet og 150 ms
 * forsinkelse er der næsten altid to tilstande at glide imellem.
 */
const INTERPOLATION_DELAY_MS = 150;
const PATCH_INTERVAL_MS = 1000 / SERVER_PATCH_RATE;
const MAX_SNAPSHOTS = 32;

interface Snapshot {
  t: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  locomotion: Locomotion;
}

export class RemotePlayer {
  private readonly snapshots: Snapshot[] = [];

  constructor(readonly view: CharacterView) {}

  /** Registrér en ny tilstand fra serveren. */
  push(state: Omit<Snapshot, "t">, now = performance.now()) {
    const last = this.snapshots[this.snapshots.length - 1];
    // Har spilleren stået stille længe, kom der ingen opdateringer. Indsæt den
    // gamle tilstand lige før den nye, så bevægelsen starter blødt herfra.
    if (last && now - last.t > PATCH_INTERVAL_MS * 1.5) {
      this.snapshots.push({ ...last, t: now - PATCH_INTERVAL_MS });
    }
    this.snapshots.push({ ...state, t: now });
    if (this.snapshots.length > MAX_SNAPSHOTS) this.snapshots.splice(0, this.snapshots.length - MAX_SNAPSHOTS);
  }

  update(now = performance.now()) {
    const snaps = this.snapshots;
    if (snaps.length === 0) return;
    const renderTime = now - INTERPOLATION_DELAY_MS;

    // Find de to tilstande der omgiver renderTime.
    let i = snaps.length - 1;
    while (i > 0 && snaps[i - 1]!.t > renderTime) i--;
    const b = snaps[i]!;
    const a = snaps[Math.max(0, i - 1)]!;

    let alpha = 1;
    if (b.t > a.t) alpha = Math.min(Math.max((renderTime - a.t) / (b.t - a.t), 0), 1);

    this.view.setTransform(
      a.x + (b.x - a.x) * alpha,
      a.y + (b.y - a.y) * alpha,
      a.z + (b.z - a.z) * alpha,
      lerpAngle(a.rotY, b.rotY, alpha),
    );
    this.view.setLocomotion(alpha < 1 ? a.locomotion : b.locomotion);

    // Tilstande før `a` skal ikke bruges igen.
    if (i > 1) snaps.splice(0, i - 1);
  }
}
