import type RAPIER from "@dimforge/rapier3d-compat";
import {
  ROCK_RADIUS,
  TREE_TRUNK_HEIGHT,
  trunkRadius,
  rockCenterY,
  type Prop,
} from "../world/layout";
import { pieceFootprint } from "../world/village";
import { DOOR_THICK, doorsIn } from "../world/doors";
import { buildHeightGrid } from "../world/terrain";
import { START_ZONE, type ZoneDef } from "../world/zones";

export type Rapier = typeof RAPIER;

let rapierReady: Promise<Rapier> | null = null;

/**
 * Indlæser Rapiers WASM-modul (én gang). Virker både i browser og Node.
 * Importeres dynamisk, så klientens bundler lægger det (~2 MB) i en
 * separat fil, der hentes parallelt med resten.
 */
export function loadRapier(): Promise<Rapier> {
  rapierReady ??= import("@dimforge/rapier3d-compat").then(async (mod) => {
    const rapier = mod.default;
    await rapier.init();
    return rapier;
  });
  return rapierReady;
}

/** Kollisionsgrupper: 16 bit medlemskab << 16 | 16 bit filter. */
const GROUP_STATIC = 0x0001;
const GROUP_CHARACTER = 0x0002;
const groups = (membership: number, filter: number) => (membership << 16) | filter;
/** Statisk verden kolliderer med alt. */
export const STATIC_GROUPS = groups(GROUP_STATIC, 0xffff);
/** Figurer kolliderer kun med den statiske verden, ikke med hinanden. */
export const CHARACTER_GROUPS = groups(GROUP_CHARACTER, GROUP_STATIC);

/** En åben dør kolliderer ikke med noget. */
const OPEN_GROUPS = groups(0, 0);

/** Så mange felter holdes i hukommelsen; de, der er brugt for længst siden, ryger ud først. */
const MAX_TILES = 400;

/** Et felts højdegitter og rekvisitter, før de bliver til kollision. */
interface TileDraft {
  grid: Float32Array;
  props: Prop[];
}
/** Regner et felt ud i små bidder; hvert `next()` er en bid. */
type TileWork = Generator<void, TileDraft, void>;
/** Så mange halvfærdige felter gemmes; flere betyder, at figuren er sprunget et andet sted hen. */
const MAX_DRAFTS = 24;

const quatY = (angle: number) => ({ x: 0, y: Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) });

/**
 * Den statiske kollisionsverden for én zone: terræn, rekvisitter og
 * usynlige kantmure. Figurer tilføjes via {@link CharacterBody}.
 */
export class ZonePhysics {
  readonly world: RAPIER.World;
  readonly layout: Prop[];
  /** Terrænets collidere (figurer glider over deres indre kanter uden at miste farten på isen). */
  private readonly terrain = new Set<number>();
  /** Felterne, der er bygget (kun store zoner), og hvornår de sidst blev brugt. */
  private readonly tiles = new Map<string, { used: number; colliders: RAPIER.Collider[] }>();
  /** Felter, der er ved at blive gjort klar på forhånd (se {@link prepareAhead}). */
  private readonly drafts = new Map<string, { work: TileWork; done: TileDraft | null }>();
  private clock = 0;
  private readonly doors = new Map<string, RAPIER.Collider>();

  constructor(
    readonly rapier: Rapier,
    readonly zone: ZoneDef = START_ZONE,
  ) {
    this.world = new rapier.World({ x: 0, y: -20, z: 0 });
    this.layout = zone.layout();
    if (!zone.tiles) this.addTerrain();
    for (const prop of this.layout) this.addProp(prop);
    this.addBoundary();
    this.addDoors();
    // Én step opdaterer broadphase, så scene queries ser de statiske collidere.
    this.world.step();
  }

  isTerrain(handle: number): boolean {
    return this.terrain.has(handle);
  }

  /** Kaster en stråle mod den statiske verden. Returnerer afstanden eller null. */
  castRayStatic(
    origin: { x: number; y: number; z: number },
    dir: { x: number; y: number; z: number },
    maxDistance: number,
  ): number | null {
    this.prepareRay(origin, dir, maxDistance);
    const ray = new this.rapier.Ray(origin, dir);
    const hit = this.world.castRay(ray, maxDistance, true, undefined, groups(GROUP_CHARACTER, GROUP_STATIC));
    return hit ? hit.timeOfImpact : null;
  }

  /**
   * Fejer en kugle langs en retning mod den statiske verden (fx kamerakollision).
   * Returnerer hvor langt kuglen kan komme, eller null hvis intet blev ramt.
   */
  castSphereStatic(
    origin: { x: number; y: number; z: number },
    dir: { x: number; y: number; z: number },
    radius: number,
    maxDistance: number,
  ): number | null {
    this.prepareRay(origin, dir, maxDistance);
    const shape = new this.rapier.Ball(radius);
    const rot = { x: 0, y: 0, z: 0, w: 1 };
    const hit = this.world.castShape(
      origin, rot, dir, shape, 0, maxDistance, true, undefined, groups(GROUP_CHARACTER, GROUP_STATIC),
    );
    return hit ? hit.time_of_impact : null;
  }

  private prepareRay(origin: { x: number; z: number }, dir: { x: number; z: number }, distance: number) {
    if (!this.zone.tiles) return;
    // Lodrette og korte stråler holder sig i ét punkt; lange dækkes for hver 30 m.
    const far = Math.min(distance, 200) * Math.hypot(dir.x, dir.z);
    for (let t = 0; ; t += 30) {
      const k = Math.min(t, far);
      const l = Math.hypot(dir.x, dir.z) || 1;
      this.prepare(origin.x + (dir.x / l) * k, origin.z + (dir.z / l) * k);
      if (t >= far) break;
    }
  }

  /**
   * Står en figur med fødderne i dette punkt inde i noget (fx en bygning)?
   * Bruges til at flytte figurer, der blev gemt et sted, hvor der nu står et hus.
   */
  overlapsStatic(pos: { x: number; y: number; z: number }, radius: number, halfHeight: number): boolean {
    this.prepare(pos.x, pos.z);
    const shape = new this.rapier.Capsule(halfHeight, radius);
    const center = { x: pos.x, y: pos.y + halfHeight + radius + 0.15, z: pos.z };
    const hit = this.world.intersectionWithShape(
      center, { x: 0, y: 0, z: 0, w: 1 }, shape, undefined, groups(GROUP_CHARACTER, GROUP_STATIC),
    );
    return hit !== null && hit !== undefined;
  }

  /** Terrænets højde i et punkt af denne zone. */
  heightAt(x: number, z: number): number {
    return this.zone.height(x, z);
  }

  dispose() {
    this.world.free();
  }

  private addTerrain() {
    const { size, segments, height, bed } = this.zone;
    this.terrain.add(this.heightfield(buildHeightGrid(size, segments, bed ?? height), segments, size, 0, 0).handle);
  }

  /** Terræn som heightfield. `grid` er row-major med index iz * (n + 1) + ix; midten er (cx, cz). */
  private heightfield(grid: Float32Array, n: number, size: number, cx: number, cz: number): RAPIER.Collider {
    // Rapier vil have
    // index ix * (n + 1) + iz, så gitteret transponeres. (Verificeret i test.)
    const heights = new Float32Array(grid.length);
    for (let iz = 0; iz <= n; iz++) {
      for (let ix = 0; ix <= n; ix++) heights[ix * (n + 1) + iz] = grid[iz * (n + 1) + ix]!;
    }
    // Bemærk: HeightFieldFlags.FIX_INTERNAL_EDGES er fravalgt. Den gør, at en
    // figur der står præcis på et gitterpunkt ikke registreres som stående på jorden.
    const desc = this.rapier.ColliderDesc.heightfield(n, n, heights, { x: size, y: 1, z: size })
      .setTranslation(cx, 0, cz)
      .setCollisionGroups(STATIC_GROUPS)
      .setFriction(0);
    return this.world.createCollider(desc);
  }

  /**
   * Store zoner: bygger kollisionen i felterne omkring et punkt. Skal kaldes, før noget bevæger sig eller
   * kaster en stråle dér; det koster næsten intet, når felterne er der. Kollisionen er den samme på server og
   * klient, fordi alt inden for `reach` meter altid er med.
   */
  prepare(x: number, z: number, reach = 20) {
    const tiles = this.zone.tiles;
    if (!tiles) return;
    const at = (v: number) => Math.floor(v / tiles.size);
    let added = false;
    for (let tz = at(z - reach); tz <= at(z + reach); tz++)
      for (let tx = at(x - reach); tx <= at(x + reach); tx++) {
        const key = `${tx},${tz}`;
        const tile = this.tiles.get(key);
        if (tile) {
          tile.used = ++this.clock;
          continue;
        }
        this.addTile(tx, tz, key);
        added = true;
      }
    if (!added) return;
    this.trimTiles();
    // Søgninger ser først de nye collidere efter et trin (intet bevæger sig; der er ingen dynamiske legemer).
    this.world.step();
  }

  /**
   * Store zoner: gør felterne lidt længere ude klar i små bidder, indtil `late` siger stop, så {@link prepare} ikke skal bygge
   * dem i ét stræk midt i et løb. Kaldes af klienten i hvert billede. Hvad en figur støder ind i, ændrer sig ikke:
   * `prepare` bygger stadig selv det, der mangler. Returnerer false, når alt inden for `reach` meter er klar.
   */
  prepareAhead(x: number, z: number, late: () => boolean, reach = 44): boolean {
    const tiles = this.zone.tiles;
    if (!tiles) return false;
    const at = (v: number) => Math.floor(v / tiles.size);
    for (let tz = at(z - reach); tz <= at(z + reach); tz++)
      for (let tx = at(x - reach); tx <= at(x + reach); tx++) {
        const key = `${tx},${tz}`;
        if (this.tiles.has(key)) continue;
        let draft = this.drafts.get(key);
        if (!draft) {
          if (this.drafts.size >= MAX_DRAFTS) this.drafts.clear();
          this.drafts.set(key, (draft = { work: this.draftTile(tx, tz), done: null }));
        }
        while (!draft.done) {
          const next = draft.work.next();
          if (next.done) draft.done = next.value;
          if (late()) return true;
        }
        // Selve kollisionen er billig, når tallene er regnet ud; højst ét felt pr. kald.
        this.addTile(tx, tz, key);
        this.trimTiles();
        this.world.step();
        return true;
      }
    return false;
  }

  /** Smider de felter ud, der er brugt for længst siden, når der er for mange. */
  private trimTiles() {
    if (this.tiles.size > MAX_TILES) {
      const oldest = [...this.tiles].sort((a, b) => a[1].used - b[1].used).slice(0, this.tiles.size - MAX_TILES + 32);
      for (const [key, tile] of oldest) {
        for (const c of tile.colliders) {
          this.terrain.delete(c.handle);
          this.world.removeCollider(c, false);
        }
        this.tiles.delete(key);
      }
    }
  }

  /** Bygger feltets kollision; er det gjort klar på forhånd, mangler kun det sidste. */
  private addTile(tx: number, tz: number, key: string) {
    const draft = this.drafts.get(key);
    this.drafts.delete(key);
    let done = draft?.done ?? null;
    const work = draft?.work ?? this.draftTile(tx, tz);
    while (!done) {
      const next = work.next();
      if (next.done) done = next.value;
    }
    this.tiles.set(key, { used: ++this.clock, colliders: this.buildTile(tx, tz, done) });
  }

  private *draftTile(tx: number, tz: number): TileWork {
    const { zone } = this;
    const { size, props } = zone.tiles!;
    if (this.outside(tx, tz, size)) return { grid: new Float32Array(0), props: [] };
    const n = Math.round((size * zone.segments) / zone.size);
    const [cx, cz] = [(tx + 0.5) * size, (tz + 0.5) * size];
    const bed = zone.bed ?? zone.height;
    // Samme punkter som buildHeightGrid, men med en pause efter hver række.
    const cell = size / n;
    const grid = new Float32Array((n + 1) * (n + 1));
    for (let iz = 0; iz <= n; iz++) {
      for (let ix = 0; ix <= n; ix++) grid[iz * (n + 1) + ix] = bed(-size / 2 + ix * cell + cx, -size / 2 + iz * cell + cz);
      yield;
    }
    return { grid, props: props(tx, tz) };
  }

  private outside(tx: number, tz: number, size: number): boolean {
    return Math.max(Math.abs(tx + 0.5), Math.abs(tz + 0.5)) * size > this.zone.size / 2;
  }

  private buildTile(tx: number, tz: number, draft: TileDraft): RAPIER.Collider[] {
    const { zone } = this;
    const { size } = zone.tiles!;
    if (this.outside(tx, tz, size)) return [];
    const n = Math.round((size * zone.segments) / zone.size);
    const ground = this.heightfield(draft.grid, n, size, (tx + 0.5) * size, (tz + 0.5) * size);
    this.terrain.add(ground.handle);
    const props = draft.props.map((p) => this.addProp(p));
    return [ground, ...props.filter((c) => c !== null)];
  }

  private addProp(prop: Prop): RAPIER.Collider | null {
    const { ColliderDesc } = this.rapier;
    let desc: RAPIER.ColliderDesc;
    switch (prop.kind) {
      case "tree": {
        const halfHeight = (TREE_TRUNK_HEIGHT * prop.scale) / 2;
        desc = ColliderDesc.cylinder(halfHeight, trunkRadius(prop)).setTranslation(
          prop.x,
          prop.y + halfHeight,
          prop.z,
        );
        break;
      }
      case "rock":
        desc = ColliderDesc.ball(ROCK_RADIUS * prop.scale).setTranslation(prop.x, rockCenterY(prop), prop.z);
        break;
      case "block":
        desc = ColliderDesc.cuboid(prop.sx / 2, prop.sy / 2, prop.sz / 2)
          .setTranslation(prop.x, prop.y + prop.sy / 2, prop.z)
          .setRotation(quatY(prop.rotY));
        break;
      case "torch":
        return null;
      case "village": {
        const f = pieceFootprint(prop);
        if (!f) return null;
        desc = ColliderDesc.cuboid(f.halfX, f.height / 2, f.halfZ)
          .setTranslation(f.x, prop.y + f.height / 2, f.z)
          .setRotation(quatY(prop.rotY));
        break;
      }
    }
    return this.world.createCollider(desc.setCollisionGroups(STATIC_GROUPS));
  }

  /** Dørene er lukket, når zonen bygges. */
  private addDoors() {
    for (const d of doorsIn(this.zone.id)) {
      const desc = this.rapier.ColliderDesc.cuboid(d.width / 2, d.height / 2 + 0.3, DOOR_THICK / 2)
        .setTranslation(d.x, this.zone.height(d.x, d.z) + d.height / 2 - 0.3, d.z)
        .setRotation(quatY(d.rotY))
        .setCollisionGroups(STATIC_GROUPS);
      this.doors.set(d.id, this.world.createCollider(desc));
    }
  }

  /** Åbner de nævnte døre og lukker resten. Virker med det samme, også for stråler og figurer. */
  setOpenDoors(open: ReadonlySet<string>) {
    for (const [id, door] of this.doors) door.setCollisionGroups(open.has(id) ? OPEN_GROUPS : STATIC_GROUPS);
  }

  private addBoundary() {
    const half = this.zone.size / 2;
    const t = 1;
    const h = 1000;
    const walls: Array<[number, number, number, number]> = [
      [0, -half + 4, half, t],
      [0, half - 4, half, t],
      [-half + 4, 0, t, half],
      [half - 4, 0, t, half],
    ];
    for (const [x, z, hx, hz] of walls) {
      const desc = this.rapier.ColliderDesc.cuboid(hx, h, hz)
        .setTranslation(x, 0, z)
        .setCollisionGroups(STATIC_GROUPS);
      this.world.createCollider(desc);
    }
  }
}
