import { viewProfile } from "./ui/graphicsSettings";
import * as THREE from "three";
import {
  FLODDAL, FLODDAL_EVENTS, TOWNSFOLK, alongWalk, folkGround, folkLine, folkPlan, folkPlans, isDark, patrolDistance, patrolLoop, seasonOf, townPath,
  type FolkAct, type FolkPlan, type Season, type Townsman, type Walk, type ZoneDef,
} from "@onlinerpg/shared";
import { CharacterView, NO_EQUIPMENT } from "./engine/CharacterView";
import { SpeechBubble } from "./engine/SpeechBubble";
import { groundAt } from "./engine/floddalCrops";
import { folkLook } from "./folkLooks";
import type { Tool } from "./human/tools";

/**
 * Byens folk på klienten (6.140). Hvad de laver, står i shared/npc/townsfolk.ts og følger verdens ur, så alle spillere
 * ser det samme. Her går de derhen, bruger deres redskaber og siger noget, når man kommer forbi. Kun dem i nærheden
 * har en figur; resten er bare et punkt, der flytter sig.
 */

/** Så mange figurer er der højst på én gang (en figur er 20.000-40.000 trekanter). */
export const FOLK_MAX = 16;
/** Så mange færdige figurer gemmes, også når de er gået af syne. */
const FOLK_KEPT = 22;
const BUILD_PAUSE = 0.35;
const NAME_RANGE = 16;
/** Folk siger noget af sig selv, når man er så tæt på (m). */
const TALK_RANGE = 5.5;
const FOLK_PREFIX = "folk:";

interface Doing {
  pose?: string;
  /** Bevægelser ind imellem. */
  gestures?: readonly string[];
  tools?: readonly Tool[];
}
export const DOING: Record<FolkAct, Doing> = {
  stand: {},
  talk: { pose: "Idle_Talking_Loop" },
  arms: { pose: "Idle_FoldArms_Loop" },
  sell: { pose: "Idle_Talking_Loop", gestures: ["Interact", "PickUp_Table"] },
  browse: { gestures: ["PickUp_Table", "Yes"], tools: ["basket"] },
  hammer: { pose: "Human_Hammer", tools: ["hammer"] },
  chop: { pose: "Human_Chop", tools: ["axe"] },
  hoe: { pose: "Human_Mine", tools: ["hoe"] },
  sweep: { pose: "Human_Sweep", tools: ["broom"] },
  rake: { pose: "Human_Rake", tools: ["rake"] },
  scythe: { pose: "Human_Sweep", tools: ["scythe"] },
  sow: { pose: "Human_Sow" },
  fish: { pose: "Human_Fish", tools: ["rod"] },
  sit: { pose: "Human_SitBench" },
  ground: { pose: "Human_SitIdle" },
  drink: { gestures: ["Consume", "Consume", "Human_Cheer"], tools: ["mug"] },
  cheer: { pose: "Human_Dance" },
  play: { pose: "Human_Play", tools: ["lute"] },
  kneel: { pose: "Human_Kneel" },
  wash: { pose: "Human_Kneel" },
  water: { gestures: ["PickUp_Table"], tools: ["bucket"] },
  carry: { gestures: ["Interact"], tools: ["sack"] },
  sleep: { pose: "Human_Sleep" },
  watch: { pose: "Idle_FoldArms_Loop" },
  alarm: { pose: "Human_Stance" },
  lurk: { pose: "Human_Stance" },
  warm: { pose: "Idle_FoldArms_Loop" },
};
/** Det, man har med på vejen; lange redskaber står ved arbejdet. */
const CARRIED: ReadonlySet<Tool> = new Set<Tool>(["basket", "bucket", "sack", "pack", "lute"]);
const TRAVELLERS = new Set(["kaj", "bork", "ulla"]);

interface Folk {
  def: Townsman;
  plan: FolkPlan;
  x: number;
  z: number;
  rotY: number;
  path: Walk[];
  /** De sidste punkter er en smal vej ind; dér går man midt på. */
  narrow: number;
  /** Sidder eller står i en smal plads: vejen ud igen. */
  from: Walk[] | null;
  arrived: boolean;
  /** Følger sin runde. */
  locked: boolean;
  retry: number;
  aside: number;
  speed: number;
  hidden: boolean;
  view: CharacterView | null;
  season: Season | null;
  gesture: number;
  bubble: SpeechBubble | null;
  quiet: number;
  /** Vender sig mod en spiller, der taler til én. */
  facing: { x: number; z: number; left: number } | null;
  /** Skræmt væk (spejderen): planens nøgle, der er spildt. */
  spooked: string | null;
  seed: number;
}

export interface FolkWorld {
  days: number;
  /** Regn lige nu (0-1). */
  rain: number;
  /** Kameraet og spilleren (null før login). */
  eye: Walk;
  player: Walk | null;
  /** I zonens rum: vagterne er figurer fra serveren (6.146) og tegnes ikke her. */
  live?: boolean;
  /** Levende monstre i zonen. */
  monsters: Iterable<Walk>;
}

const turnTo = (from: number, to: number, k: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * Math.min(1, k);

export class Townsfolk {
  private readonly folk: Folk[];
  private active = false;
  private planIn = 0;
  private buildIn = 0;
  private hush = 4;
  private wet = false;
  private event: string | null = null;
  private lastDays: number | null = null;
  private live = false;
  /** Serverens figurer af byens vagter, dem der er på benene. */
  private readonly guards = new Map<string, CharacterView>();

  constructor(private readonly scene: THREE.Scene) {
    this.folk = TOWNSFOLK.map((def, i) => ({
      def, plan: { key: "", act: "stand", place: { x: 0, z: 0, rotY: 0 } }, x: 0, z: 0, rotY: 0, path: [], narrow: 0, from: null, arrived: true, locked: false, retry: 0, aside: 0, speed: 0,
      hidden: true, view: null, season: null, gesture: i % 5, bubble: null, quiet: 0, facing: null, spooked: null, seed: ((i * 0.618) % 1),
    }));
  }

  /** `realistic`: folkene findes kun i den realistiske stil. */
  setZone(zone: ZoneDef, realistic: boolean) {
    this.active = zone.id === "valley" && realistic;
    this.lastDays = null;
    for (const f of this.folk) this.drop(f);
  }

  /** Vagtens figur kom, eller han gik hjem eller faldt (null). */
  setGuard(id: string, view: CharacterView | null) {
    if (view) this.guards.set(id, view);
    else this.guards.delete(id);
  }

  /** Figuren, man ser: byens egen, eller vagtens fra serveren. */
  private viewOf(f: Folk): CharacterView | null {
    return this.live && f.def.guard ? (this.guards.get(f.def.id) ?? null) : f.view;
  }

  get hitboxes(): THREE.Object3D[] {
    return this.active ? this.folk.filter((f) => f.view?.root.parent && !f.def.shy).map((f) => f.view!.hitbox) : [];
  }

  /** Dem, der kan ses, til fodspor i sneen. */
  walkers(): Array<{ id: string; x: number; y: number; z: number }> {
    return this.active ? this.folk.filter((f) => f.view?.root.parent).map((f) => ({ id: FOLK_PREFIX + f.def.id, ...f.view!.root.position })) : [];
  }

  /** Hvor alle er lige nu, også dem uden figur (til afprøvning). */
  spots(): Map<string, Walk> {
    return new Map(this.folk.map((f) => [f.def.id, { x: f.x, z: f.z }]));
  }

  static idOf(entityId: string): string | null {
    return entityId.startsWith(FOLK_PREFIX) ? entityId.slice(FOLK_PREFIX.length) : null;
  }

  /** Den nærmeste af byens folk, man kan snakke med. */
  nearest(p: Walk, range: number): string | null {
    let best: Folk | null = null;
    let least = range;
    for (const f of this.folk) {
      if (!this.viewOf(f)?.root.parent || f.def.shy) continue;
      const d = Math.hypot(f.x - p.x, f.z - p.z);
      if (d < least) (least = d), (best = f);
    }
    return best?.def.id ?? null;
  }

  /** Man siger noget til en af dem: den stopper op, vender sig og svarer. */
  talk(id: string, p: Walk) {
    const f = this.folk.find((g) => g.def.id === id);
    if (!f || !this.viewOf(f) || this.lastDays === null) return;
    f.facing = { x: p.x, z: p.z, left: 5 };
    this.say(f, this.lastDays);
  }

  update(dt: number, w: FolkWorld) {
    if (!this.active) return;
    this.live = !!w.live;
    const far = Math.hypot(w.eye.x - FLODDAL.x, w.eye.z - FLODDAL.z);
    this.wet = w.rain > (this.wet ? 0.2 : 0.35);
    // Er uret stillet, eller har fanen sovet, står alle dér, hvor de skal.
    const jumped = this.lastDays === null || Math.abs(w.days - this.lastDays) > 0.02;
    this.lastDays = w.days;
    this.planIn -= dt;
    if (this.planIn <= 0 || jumped) {
      this.planIn = 0.5;
      this.event = this.findEvent(w.monsters);
      const plans = folkPlans(w.days, this.wet, this.event);
      for (const f of this.folk) {
        let plan = plans.get(f.def.id)!;
        if (f.spooked !== null) {
          if (f.spooked === plan.key) plan = folkPlan(f.def, 0.5);
          else f.spooked = null;
        }
        if (plan.key !== f.plan.key || jumped) this.follow(f, plan, jumped);
      }
    }
    for (const f of this.folk) this.move(f, dt, w);
    this.show(dt, w, far);
    this.chatter(dt, w);
  }

  /** En begivenhed i dalen kendes på monstrene: mindst to dér, hvor den holder til. */
  private findEvent(monsters: Iterable<Walk>): string | null {
    const count = new Map<string, number>();
    for (const m of monsters) {
      if (Math.abs(m.x - FLODDAL.x) > 230 || Math.abs(m.z - FLODDAL.z) > 230) continue;
      for (const { event } of FLODDAL_EVENTS) if (Math.hypot(m.x - event.x, m.z - event.z) < 14) count.set(event.id, (count.get(event.id) ?? 0) + 1);
    }
    for (const [id, n] of count) if (n >= 2) return id;
    return null;
  }

  private follow(f: Folk, plan: FolkPlan, snap: boolean) {
    f.plan = plan;
    f.locked = false;
    f.retry = 0;
    if (snap) {
      const p = plan.place ?? this.roundPoint(f, plan);
      Object.assign(f, { x: p.x, z: p.z, rotY: p.rotY, path: [], arrived: true, locked: !!plan.patrol, hidden: !!plan.place?.inside, aside: 0, from: plan.place?.via ? [...plan.place.via] : null });
      return;
    }
    f.arrived = false;
    f.hidden = false;
    if (plan.place) this.walkTo(f, plan.place);
  }

  private walkTo(f: Folk, to: Walk & { via?: readonly Walk[] }) {
    f.path = townPath({ x: f.x, z: f.z, ...(f.from && { via: f.from }) }, to);
    f.narrow = (to.via?.length ?? 0) + 1;
    f.from = null;
  }

  private roundPoint(f: Folk, plan: FolkPlan & { patrol: NonNullable<FolkPlan["patrol"]> }) {
    return alongWalk(patrolLoop(plan.patrol).points, patrolDistance(f.def, plan.patrol, plan.speed, Date.now() / 1000));
  }

  private move(f: Folk, dt: number, w: FolkWorld) {
    const { plan } = f;
    if (this.live && f.def.guard) {
      const at = this.guards.get(f.def.id)?.root.position;
      if (at) Object.assign(f, { x: at.x, z: at.z, arrived: false, facing: null });
      return;
    }
    if (f.def.shy && w.player && !f.hidden && f.spooked === null && Math.hypot(w.player.x - f.x, w.player.z - f.z) < 12) {
      f.spooked = plan.key;
      this.planIn = 0;
    }
    if (f.facing) {
      f.facing.left -= dt;
      // Den, der sidder eller sover, bliver liggende.
      if (!(f.arrived && (plan.place?.seat || (plan.place && plan.act === "sleep")))) f.rotY = turnTo(f.rotY, Math.atan2(f.facing.x - f.x, f.facing.z - f.z), dt * 7);
      if (f.facing.left <= 0) {
        f.facing = null;
        if (f.locked) f.locked = false;
      } else if (!f.arrived || f.locked) return this.pace(f, 0);
    }
    if (plan.patrol) {
      const goal = this.roundPoint(f, plan);
      if (f.locked) {
        // Glid det sidste stykke ind på runden i stedet for at hoppe.
        const off = Math.hypot(goal.x - f.x, goal.z - f.z);
        if (off > 4) {
          f.locked = false;
          return;
        }
        const k = off > 0 ? Math.min(1, (plan.speed * 1.8 * dt) / off) : 1;
        f.x += (goal.x - f.x) * k;
        f.z += (goal.z - f.z) * k;
        f.rotY = turnTo(f.rotY, goal.rotY, dt * 6);
        f.aside += (0.35 - f.aside) * Math.min(1, dt);
        return this.pace(f, plan.speed);
      }
      const gap = Math.hypot(goal.x - f.x, goal.z - f.z);
      if (gap < 1 || (gap > 400 && Math.hypot(w.eye.x - f.x, w.eye.z - f.z) > 250)) {
        f.locked = true;
        return;
      }
      f.retry -= dt;
      if (f.retry <= 0 || f.path.length === 0) {
        f.retry = Math.min(6, 0.5 + gap / 12);
        this.walkTo(f, goal);
      }
      return this.walk(f, dt, Math.max(2.4, plan.speed * 1.7));
    }
    if (f.arrived) {
      if (!f.facing) f.rotY = turnTo(f.rotY, plan.place.rotY, dt * 5);
      f.aside *= Math.max(0, 1 - dt * 3);
      return this.pace(f, 0);
    }
    const speed = f.spooked !== null ? 4.6 : plan.act === "alarm" ? 4 : plan.act === "lurk" ? 0.8 : f.def.child ? 2.4 : this.wet ? 2.3 : 1.3 + f.seed * 0.25;
    this.walk(f, dt, speed);
    if (f.path.length === 0) {
      f.arrived = true;
      f.hidden = !!plan.place.inside;
      f.from = plan.place.via ? [...plan.place.via] : null;
    }
  }

  private walk(f: Folk, dt: number, speed: number) {
    let left = speed * dt;
    while (left > 0 && f.path.length > 0) {
      const to = f.path[0]!;
      const [dx, dz] = [to.x - f.x, to.z - f.z];
      const d = Math.hypot(dx, dz);
      if (d <= left) {
        f.x = to.x;
        f.z = to.z;
        left -= d;
        f.path.shift();
        continue;
      }
      f.x += (dx / d) * left;
      f.z += (dz / d) * left;
      f.rotY = turnTo(f.rotY, Math.atan2(dx, dz), dt * 7);
      left = 0;
    }
    // Hver holder til sin side af gaden, så folk ikke går gennem hinanden.
    const side = f.path.length > f.narrow ? 0.35 + f.seed * 0.35 : 0;
    f.aside += (side - f.aside) * Math.min(1, dt * 1.2);
    this.pace(f, speed);
  }

  /** Bevægelse, redskaber og stilling på figuren. */
  private pace(f: Folk, speed: number) {
    f.speed = speed;
    const v = f.view;
    if (!v?.root.parent) return;
    const { plan } = f;
    const act = plan.place ? plan.act : null;
    const still = speed === 0;
    const at = still && f.arrived && act ? DOING[act] : null;
    const sneak = act === "lurk" && speed > 0 && speed < 2;
    v.setLocomotion(sneak || still ? "idle" : speed > 2.1 ? "run" : "walk");
    v.setPose(sneak ? "Human_Sneak" : f.facing && !plan.place?.seat && act !== "sleep" ? null : (at?.pose ?? null));
    const tools = (at?.tools ?? (act ? (DOING[act].tools ?? []).filter((t) => CARRIED.has(t)) : []));
    v.setTools(TRAVELLERS.has(f.def.id) ? ["pack", ...tools] : f.def.id === "valdemar" ? ["lute"] : tools.length ? tools : NONE);
    const x = f.x - Math.cos(f.rotY) * f.aside;
    const z = f.z + Math.sin(f.rotY) * f.aside;
    v.setTransform(x, folkGround(x, z, groundAt), z, f.rotY);
  }

  private show(dt: number, w: FolkWorld, townAway: number) {
    const away = (f: Folk) => Math.hypot(f.x - w.eye.x, f.z - w.eye.z);
    const near = this.folk.filter((f) => !f.hidden && !(this.live && f.def.guard) && away(f) < viewProfile().folk).sort((a, b) => away(a) - away(b)).slice(0, FOLK_MAX);
    const seen = new Set(near);
    const season = seasonOf(w.days);
    this.buildIn -= dt;
    if (this.buildIn <= 0) {
      const next = near.find((f) => !f.view || f.season !== season);
      if (next) {
        this.buildIn = BUILD_PAUSE;
        this.build(next, season);
      }
    }
    const dark = isDark(w.days);
    let kept = 0;
    for (const f of this.folk) {
      const v = f.view;
      if (!v) continue;
      kept++;
      const on = seen.has(f);
      if (on !== (v.root.parent !== null)) {
        if (on) {
          this.scene.add(v.root);
          this.pace(f, f.speed);
        } else v.root.removeFromParent();
      }
      if (!on) continue;
      const d = away(f);
      v.nameplate.sprite.visible = d < NAME_RANGE && !f.bubble;
      const armed = f.plan.place && f.plan.act === "alarm";
      const torch = dark && (f.def.guard || f.def.id === "birger" || TRAVELLERS.has(f.def.id)) && !armed;
      v.setEquipment({ ...NO_EQUIPMENT, mainHand: f.def.guard ? "steel_sword" : "", offHand: torch ? "torch" : f.def.guard ? "badge_shield" : "" });
      const doing = f.arrived && f.plan.place ? DOING[f.plan.act] : null;
      if (doing?.gestures && !f.facing) {
        f.gesture -= dt;
        if (f.gesture <= 0) {
          f.gesture = 3.5 + Math.random() * 5;
          v.gesture(doing.gestures[Math.floor(Math.random() * doing.gestures.length)]!);
        }
      }
      v.update(dt);
    }
    // Hukommelsen: de fjerneste figurer over grænsen (eller alle, når man er langt fra byen) smides ud.
    if (kept > FOLK_KEPT || (townAway > 700 && kept > near.length)) {
      const gone = this.folk.filter((f) => f.view && !seen.has(f)).sort((a, b) => away(b) - away(a))[0];
      if (gone) this.drop(gone);
    }
  }

  private build(f: Folk, season: Season) {
    this.drop(f);
    const { appearance, gear } = folkLook(f.def, season);
    f.season = season;
    f.view = new CharacterView({
      id: FOLK_PREFIX + f.def.id,
      name: f.def.name,
      level: 1,
      kind: { type: "player", model: f.def.guard ? "knight" : "rogue", appearance },
      npcTitle: f.def.title,
      folk: { gear, scale: f.def.child ? 0.8 : 1 },
    });
    this.scene.add(f.view.root);
    f.view.setTransform(f.x, folkGround(f.x, f.z, groundAt), f.z, f.rotY);
  }

  private drop(f: Folk) {
    f.bubble?.dispose();
    f.bubble = null;
    f.view?.dispose();
    f.view = null;
  }

  private chatter(dt: number, w: FolkWorld) {
    this.hush -= dt;
    for (const f of this.folk) {
      f.quiet -= dt;
      if (f.bubble && (!f.bubble.update(dt) || !this.viewOf(f)?.root.parent)) {
        f.bubble.dispose();
        f.bubble = null;
      }
      if (!w.player || this.hush > 0 || f.quiet > 0 || f.def.shy || !this.viewOf(f)?.root.parent) continue;
      if (f.plan.place && f.plan.act === "sleep") continue;
      if (Math.hypot(f.x - w.player.x, f.z - w.player.z) > TALK_RANGE) continue;
      this.hush = 7 + Math.random() * 6;
      this.say(f, w.days);
    }
  }

  private say(f: Folk, days: number) {
    f.quiet = 50 + Math.random() * 40;
    f.bubble?.dispose();
    f.bubble = new SpeechBubble(folkLine(f.def, days, this.wet, Math.random()));
    f.bubble.sprite.position.y = f.plan.place && f.arrived && (f.plan.place.seat || f.plan.act === "sleep") ? 1.75 : f.def.child ? 1.55 : 2.2;
    this.viewOf(f)!.root.add(f.bubble.sprite);
  }
}

const NONE: readonly Tool[] = [];
