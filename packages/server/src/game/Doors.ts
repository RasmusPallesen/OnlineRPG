import { DOORS, DOOR_CLOSE_SECONDS, DOOR_THICK, ITEMS, doorDistance, DOOR_RANGE, doorOutside, doorsIn, encodeDoors, inDoorway, type DoorDef, type NavBarrier, type ZonePhysics, type ZoneState } from "@onlinerpg/shared";

type Spot = { x: number; z: number };

/** Hvad der sker, når en spiller prøver en dør: en besked til spilleren, eller null når alt er sagt med døren selv. */
export type DoorAnswer = { text: string | null };

/** Dørene i ét rum (6.155): hvilke der står åbne, og hvornår de falder i igen. */
export class Doors {
  private readonly defs: readonly DoorDef[];
  /** Åbne døre: id → hvornår de tidligst falder i. */
  private readonly open = new Map<string, number>();
  private shutNow: NavBarrier[] = [];
  private nextCheck = 0;

  constructor(
    private readonly physics: ZonePhysics,
    private readonly state: ZoneState,
    /** Alle levende figurer, der kan stå i en dør. */
    private readonly figures: () => Iterable<Spot>,
  ) {
    this.defs = doorsIn(physics.zone.id);
    this.sync();
  }

  /** De lukkede døre som spærringer til vejfindingen. */
  readonly shut = () => this.shutNow;

  isOpen(id: string): boolean {
    return this.open.has(id);
  }

  /** Åbner eller lukker en dør for en spiller, der står ved den. */
  use(id: unknown, at: Spot, hasKey: (item: string) => boolean, now: number, tolerance: number): DoorAnswer {
    const door = typeof id === "string" && Object.hasOwn(DOORS, id) ? DOORS[id] : undefined;
    if (!door || !this.defs.includes(door)) return { text: "Det kan du ikke." };
    if (doorDistance(door, at) > DOOR_RANGE + tolerance) return { text: "Du er for langt fra døren." };
    if (this.open.has(door.id)) {
      if (this.inTheWay(door)) return { text: "Der står nogen i vejen." };
      this.open.delete(door.id);
      this.sync();
      return { text: null };
    }
    // Slåen sidder på indersiden: indefra er en låst dør aldrig låst.
    const locked = door.key !== undefined && doorOutside(door, at);
    if (locked && !hasKey(door.key!)) return { text: `${door.name} er låst. Du mangler: ${ITEMS[door.key!]!.name}.${door.hint ? ` ${door.hint}` : ""}` };
    this.open.set(door.id, now + DOOR_CLOSE_SECONDS);
    this.sync();
    return { text: locked ? `Du låser op med: ${ITEMS[door.key!]!.name}.` : null };
  }

  /** Lader dørene falde i, når de har stået åbne længe nok, og ingen står i dem. */
  update(now: number) {
    if (this.open.size === 0 || now < this.nextCheck) return;
    this.nextCheck = now + 0.5;
    let changed = false;
    for (const [id, until] of this.open) {
      if (now < until || this.inTheWay(DOORS[id]!)) continue;
      this.open.delete(id);
      changed = true;
    }
    if (changed) this.sync();
  }

  private inTheWay(door: DoorDef): boolean {
    for (const f of this.figures()) if (inDoorway(door, f)) return true;
    return false;
  }

  private sync() {
    this.shutNow = this.defs.filter((d) => !this.open.has(d.id)).map((d) => ({ x: d.x, z: d.z, hx: d.width / 2, hz: DOOR_THICK / 2, rotY: d.rotY }));
    this.physics.setOpenDoors(new Set(this.open.keys()));
    this.state.openDoors = encodeDoors(this.open.keys());
  }
}
