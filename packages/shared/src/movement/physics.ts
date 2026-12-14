import type RAPIER from "@dimforge/rapier3d-compat";
import {
  ROCK_RADIUS,
  TREE_TRUNK_HEIGHT,
  TREE_TRUNK_RADIUS,
  rockCenterY,
  type Prop,
} from "../world/layout";
import { pieceFootprint } from "../world/village";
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

const quatY = (angle: number) => ({ x: 0, y: Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) });

/**
 * Den statiske kollisionsverden for én zone: terræn, rekvisitter og
 * usynlige kantmure. Figurer tilføjes via {@link CharacterBody}.
 */
export class ZonePhysics {
  readonly world: RAPIER.World;
  readonly layout: Prop[];
  /** Terrænets collider (figurer glider over dets indre kanter uden at miste farten på isen). */
  terrainHandle = -1;

  constructor(
    readonly rapier: Rapier,
    readonly zone: ZoneDef = START_ZONE,
  ) {
    this.world = new rapier.World({ x: 0, y: -20, z: 0 });
    this.layout = zone.layout();
    this.addTerrain();
    for (const prop of this.layout) this.addProp(prop);
    this.addBoundary();
    // Én step opdaterer broadphase, så scene queries ser de statiske collidere.
    this.world.step();
  }

  /** Kaster en stråle mod den statiske verden. Returnerer afstanden eller null. */
  castRayStatic(
    origin: { x: number; y: number; z: number },
    dir: { x: number; y: number; z: number },
    maxDistance: number,
  ): number | null {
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
    const shape = new this.rapier.Ball(radius);
    const rot = { x: 0, y: 0, z: 0, w: 1 };
    const hit = this.world.castShape(
      origin, rot, dir, shape, 0, maxDistance, true, undefined, groups(GROUP_CHARACTER, GROUP_STATIC),
    );
    return hit ? hit.time_of_impact : null;
  }

  /**
   * Står en figur med fødderne i dette punkt inde i noget (fx en bygning)?
   * Bruges til at flytte figurer, der blev gemt et sted, hvor der nu står et hus.
   */
  overlapsStatic(pos: { x: number; y: number; z: number }, radius: number, halfHeight: number): boolean {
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
    // Vores gitter er row-major med index iz * (n + 1) + ix. Rapier vil have
    // index ix * (n + 1) + iz, så gitteret transponeres. (Verificeret i test.)
    const n = this.zone.segments;
    const grid = buildHeightGrid(this.zone.size, n, this.zone.height);
    const heights = new Float32Array(grid.length);
    for (let iz = 0; iz <= n; iz++) {
      for (let ix = 0; ix <= n; ix++) heights[ix * (n + 1) + iz] = grid[iz * (n + 1) + ix]!;
    }
    // Bemærk: HeightFieldFlags.FIX_INTERNAL_EDGES er fravalgt. Den gør, at en
    // figur der står præcis på et gitterpunkt ikke registreres som stående på jorden.
    const desc = this.rapier.ColliderDesc.heightfield(n, n, heights, { x: this.zone.size, y: 1, z: this.zone.size })
      .setCollisionGroups(STATIC_GROUPS)
      .setFriction(0);
    this.terrainHandle = this.world.createCollider(desc).handle;
  }

  private addProp(prop: Prop) {
    const { ColliderDesc } = this.rapier;
    let desc: RAPIER.ColliderDesc;
    switch (prop.kind) {
      case "tree": {
        const halfHeight = (TREE_TRUNK_HEIGHT * prop.scale) / 2;
        desc = ColliderDesc.cylinder(halfHeight, TREE_TRUNK_RADIUS * prop.scale).setTranslation(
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
        return;
      case "village": {
        const f = pieceFootprint(prop);
        if (!f) return;
        desc = ColliderDesc.cuboid(f.halfX, f.height / 2, f.halfZ)
          .setTranslation(f.x, prop.y + f.height / 2, f.z)
          .setRotation(quatY(prop.rotY));
        break;
      }
    }
    this.world.createCollider(desc.setCollisionGroups(STATIC_GROUPS));
  }

  private addBoundary() {
    const half = this.zone.size / 2;
    const t = 1;
    const h = 100;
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
