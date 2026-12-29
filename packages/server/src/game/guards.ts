import {
  MONSTERS,
  NPCS,
  TOWNSFOLK,
  alongWalk,
  folkGround,
  folkHome,
  folkPlans,
  isDark,
  npcZone,
  patrolDistance,
  patrolLoop,
  townPath,
  type Equipment,
  type FolkPlan,
  type MonsterKind,
  type NpcDef,
  type Townsman,
  type Walk,
  type ZoneId,
} from "@onlinerpg/shared";
import type { MonsterEntity, MonsterWorld } from "./MonsterEntity";

/**
 * Vagterne (6.146): NPC'er og byens folk, der kan kæmpe. De er figurer i zonen som monstrene (samme kamp, liv og
 * hjælp til hinanden), men når der er ro, passer de deres post eller går deres runde. Hvor Floddals vagter skal være,
 * står i shared/npc/townsfolk.ts, så de følger det samme ur som resten af byen.
 */

/** Vagttypen, byens folk med `guard` kæmper som. */
const TOWN_GUARD: MonsterKind = "floddal_guard";
/** Id'et foran byens folk i MonsterState.npc (NPC'er har deres eget id). */
export const FOLK_GUARD_PREFIX = "folk:";
/** Så ofte (sekunder) ser vagterne på uret, og så ofte flyttes de, som ingen kan se. */
const PLAN_SECONDS = 0.5;
const UNSEEN_SECONDS = 5;
/** Når ingen er så tæt på (m), hvirvler vi ikke en vagt gennem gaderne, men sætter ham, hvor han skal være. */
const UNSEEN = 220;
/** Under alarm ser vagterne så langt (m): helt hen til fjenderne uden for porten. */
const ALARM_SIGHT = 32;
/** Skridtene på gaden: byens folk går langsommere end en spiller, der går (2,4 m/s). */
const STROLL = 0.6;
/** Så langt (m) fra sin linje på gaden finder vagten vej uden om huse i stedet for at gå lige på. */
const OFF_STREET = 1.5;
/** Kommer vagten ikke ud af stedet så længe (sekunder), sættes han frem til næste punkt på vejen. */
const STUCK_SECONDS = 4;
const NEAR = 0.7;

const TOWN_GEAR: Equipment = { mainHand: "steel_sword", offHand: "badge_shield", chest: "chainmail", legs: "leather_leggings" };

/** Det, vagterne skal bruge fra zonen. */
export interface GuardHost extends MonsterWorld {
  readonly zoneId: ZoneId;
  /** Verdens tid i døgn; null uden ur (så går byens folk ikke på vagt). */
  days(): number | null;
  /** Vejret og begivenheden i Dalen lige nu. */
  scene(): { wet: boolean; event: string | null };
  addGuard(kind: MonsterKind, npc: string, name: string, gear: Equipment, at: Walk & { rotY: number }): MonsterEntity;
  removeGuard(guard: MonsterEntity): void;
  seen(p: Walk, radius: number): boolean;
  /** En vagt faldt: liget overtages af zonen. */
  fallen(guard: MonsterEntity): void;
}

/** En NPC på en fast post. */
interface Post {
  npc: NpcDef;
  guard: MonsterEntity | null;
  respawnAt: number;
}

/** En af byens folk på vagt. */
interface Watch {
  folk: Townsman;
  guard: MonsterEntity | null;
  respawnAt: number;
  plan: FolkPlan | null;
  /** Vejen, der gås nu, og punktet vagten kom fra. En runde begynder forfra, når den er gået. */
  path: Walk[];
  from: Walk | null;
  round: boolean;
  stuckAt: number;
  stuck: Walk;
  nextUnseen: number;
}

const far = (a: Walk, b: Walk) => Math.hypot(a.x - b.x, a.z - b.z);

export class Guards {
  private readonly posts = new Map<string, Post>();
  private readonly watches: Watch[];
  private nextPlan = 0;
  private lastDays: number | null = null;

  constructor(private readonly world: GuardHost) {
    this.watches = world.zoneId !== "valley" ? [] : TOWNSFOLK.filter((f) => f.guard).map((folk) => ({
      folk, guard: null, respawnAt: 0, plan: null, path: [], from: null, round: false, stuckAt: 0, stuck: { x: 0, z: 0 }, nextUnseen: 0,
    }));
  }

  /** Vagten, en NPC er lige nu. `undefined`: NPC'en er ikke vagt; `null`: han er faldet og ikke på benene endnu. */
  of(npcId: string): MonsterEntity | null | undefined {
    const post = this.posts.get(npcId);
    return post && (post.guard?.alive ? post.guard : null);
  }

  update() {
    if (this.world.time < this.nextPlan) return;
    this.nextPlan = this.world.time + PLAN_SECONDS;
    this.updatePosts();
    if (this.watches.length > 0) this.updateWatches();
  }

  private updatePosts() {
    for (const [id, post] of this.posts) {
      // Spilmesterens NPC'er kan forsvinde igen.
      if (NPCS[id]?.guard && npcZone(NPCS[id]!) === this.world.zoneId) continue;
      if (post.guard?.alive) this.world.removeGuard(post.guard);
      this.posts.delete(id);
    }
    for (const npc of Object.values(NPCS)) {
      if (!npc.guard || npcZone(npc) !== this.world.zoneId || !MONSTERS[npc.guard]) continue;
      let post = this.posts.get(npc.id);
      if (!post) this.posts.set(npc.id, (post = { npc, guard: null, respawnAt: 0 }));
      this.bury(post, npc.guard);
      if (post.guard || this.world.time < post.respawnAt) continue;
      const guard = this.world.addGuard(npc.guard, npc.id, npc.name, npc.equipment, npc);
      guard.duty = () => {
        // Hjem til posten efter en kamp, og så med blikket den rigtige vej.
        if (guard.moveTowards(this.world, guard.home, NEAR, false)) guard.body.state.rotY = npc.rotY;
        else if (guard.lost(this.world.time)) guard.place(npc.x, npc.z);
      };
      post.guard = guard;
    }
  }

  private bury(at: { guard: MonsterEntity | null; respawnAt: number }, kind: MonsterKind) {
    if (!at.guard || at.guard.alive) return;
    this.world.fallen(at.guard);
    at.respawnAt = at.guard.diedAt + (MONSTERS[kind]?.respawn ?? 60);
    at.guard = null;
  }

  // --- Byens folk på vagt ---

  private updateWatches() {
    const days = this.world.days();
    if (days === null || !MONSTERS[TOWN_GUARD]) return;
    const { wet, event } = this.world.scene();
    const jumped = this.lastDays === null || Math.abs(days - this.lastDays) > 0.02;
    this.lastDays = days;
    const plans = folkPlans(days, wet, event);
    const dark = isDark(days);
    for (const w of this.watches) {
      this.bury(w, TOWN_GUARD);
      const plan = plans.get(w.folk.id)!;
      const changed = plan.key !== w.plan?.key;
      w.plan = plan;
      const off = !!plan.place?.inside;
      if (!w.guard) {
        if (off || this.world.time < w.respawnAt) continue;
        this.report(w, jumped);
      } else if (w.guard.ai === "idle" && !w.guard.foe) {
        if (jumped || !this.world.seen(w.guard.body.state, UNSEEN)) {
          if (off) {
            this.leave(w);
            continue;
          }
          if (jumped || changed || this.world.time >= w.nextUnseen) this.snap(w);
        } else if (changed || !w.from) this.setOut(w);
        else if (off && w.path.length === 0) {
          this.leave(w);
          continue;
        }
      }
      if (w.guard) this.dress(w.guard, dark, !!plan.place && plan.act === "alarm");
    }
  }

  /** Møder på arbejde: ud ad døren, eller på plads, hvis ingen ser det. */
  private report(w: Watch, snap: boolean) {
    const home = folkHome(w.folk);
    const guard = this.world.addGuard(TOWN_GUARD, FOLK_GUARD_PREFIX + w.folk.id, w.folk.name, TOWN_GEAR, { x: home.x, z: home.z, rotY: home.rotY + Math.PI });
    guard.duty = () => this.patrol(w, guard);
    w.guard = guard;
    if (snap || !this.world.seen(home, UNSEEN)) this.snap(w);
    else this.setOut(w);
  }

  private leave(w: Watch) {
    if (w.guard) this.world.removeGuard(w.guard);
    w.guard = null;
    w.path = [];
    w.from = null;
  }

  private spotOf(w: Watch): Walk & { rotY: number } {
    const plan = w.plan!;
    if (plan.place) return plan.place;
    return alongWalk(patrolLoop(plan.patrol).points, patrolDistance(w.folk, plan.patrol, plan.speed, Date.now() / 1000));
  }

  /** Sætter vagten, hvor han skal være. */
  private snap(w: Watch) {
    const spot = this.spotOf(w);
    const guard = w.guard!;
    guard.place(spot.x, spot.z, folkGround(spot.x, spot.z));
    guard.body.state.rotY = spot.rotY;
    w.from = { x: spot.x, z: spot.z };
    w.nextUnseen = this.world.time + UNSEEN_SECONDS;
    w.path = [];
    w.round = false;
    this.settle(w, guard);
  }

  /** Lægger vejen til det nye sted (eller til det nærmeste sted på runden). */
  private setOut(w: Watch) {
    const guard = w.guard!;
    const at = { x: guard.body.state.x, z: guard.body.state.z };
    w.from = at;
    w.round = false;
    w.path = w.plan!.place ? townPath(at, w.plan!.place) : [];
    this.settle(w, guard);
  }

  private settle(w: Watch, guard: MonsterEntity) {
    w.stuckAt = this.world.time;
    w.stuck = { x: guard.body.state.x, z: guard.body.state.z };
  }

  /** Tjenesten i hvert trin, når der er ro. */
  private patrol(w: Watch, guard: MonsterEntity) {
    const s = guard.body.state;
    const plan = w.plan;
    // Snoren følger med på runden, så en kamp får plads dér, hvor den begynder.
    guard.home = { x: s.x, z: s.z, rotY: s.rotY };
    if (!plan || !w.from) return guard.standStill();
    if (w.path.length === 0 && plan.patrol) this.nextRound(w, s);
    const to = w.path[0];
    if (!to) {
      guard.pace = 1;
      guard.standStill();
      if (plan.place) {
        // Skubbet væk fra sin plads af en kamp: gå tilbage.
        if (!plan.place.inside && far(s, plan.place) > 1.5) this.setOut(w);
        else s.rotY = plan.place.rotY;
      }
      return;
    }
    const alarm = !!plan.place && plan.act === "alarm";
    guard.pace = alarm ? 1 : plan.patrol && w.round ? Math.min(1, plan.speed / 2.4) : STROLL;
    const direct = offLine(w.from, to, s) < OFF_STREET;
    if (guard.moveTowards(this.world, to, NEAR, !alarm, direct)) {
      w.from = to;
      w.path.shift();
      this.settle(w, guard);
      return;
    }
    if (this.world.time - w.stuckAt < STUCK_SECONDS) return;
    if (far(s, w.stuck) < 1) {
      guard.place(to.x, to.z, folkGround(to.x, to.z));
      w.from = to;
      w.path.shift();
    }
    this.settle(w, guard);
  }

  /** Runden fra det punkt, der er nærmest: hen til det ad gaden, og så hele vejen rundt. */
  private nextRound(w: Watch, at: Walk) {
    const { points } = patrolLoop((w.plan as FolkPlan & { patrol: NonNullable<FolkPlan["patrol"]> }).patrol);
    let best = 0;
    for (let i = 1; i < points.length; i++) if (far(points[i]!, at) < far(points[best]!, at)) best = i;
    const round = [...points.slice(best), ...points.slice(1, best + 1)];
    w.round = far(points[best]!, at) < 12;
    w.path = w.round ? round : townPath({ x: at.x, z: at.z }, points[best]!);
  }

  /** Fakkel om natten på runden, skjold i kamp og alarm. */
  private dress(guard: MonsterEntity, dark: boolean, alarm: boolean) {
    guard.sight = alarm ? ALARM_SIGHT : null;
    guard.state.offHand = dark && !alarm && !guard.fighting ? "torch" : (guard.gear.offHand ?? "");
  }
}

/** Hvor langt `p` er fra stykket ab. */
function offLine(a: Walk, b: Walk, p: Walk): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z);
}
