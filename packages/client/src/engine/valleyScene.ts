import * as THREE from "three";
import { VALLEY_SIZE, WATERMILL, monasterySolid, type Prop, valleyWater, type WeatherLook } from "@onlinerpg/shared";
import { createBlockers } from "./landCover";
import { PlantField } from "./plantField";
import { createRealisticVillage, type lanternRotY } from "./realisticVillage";
import { ValleyDetails, solidProps } from "./valleyDetails";
import { ValleyForest } from "./valleyForest";
import { ValleyMaps } from "./valleyMaps";
import { ValleyMood, moteAmounts } from "./valleyMood";
import { ValleyMonastery } from "./valleyMonastery";
import { ValleyMotes } from "./valleyMotes";
import { ValleyTerrain } from "./valleyTerrain";
import { ValleyVillage } from "./valleyVillage";
import type { PlaceSounds } from "./weatherAudio";
import { ValleyWater } from "./valleyWater";

/** Kameraets rækkevidde i dalen; i de små zoner er den 0,1 til 500 m. */
export const VALLEY_VIEW = { near: 0.2, far: 3600 } as const;

export interface ValleyFrame {
  time: number;
  dt: number;
  camera: THREE.Vector3;
  weather: WeatherLook;
  /** Dagslys (0-1). */
  day: number;
  sun: THREE.DirectionalLight;
  sunDir: THREE.Vector3;
  /** Himlens farve ved horisonten. */
  sky: THREE.Color;
  /** Billedets højde i pixels (partiklernes størrelse). */
  pixels: number;
  feet: ReadonlyArray<{ x: number; y: number; z: number; radius: number; speed: number }>;
}

/** Hele dalen, som den tegnes: terræn, skov, vand, planter, Floddal og det, der svæver i luften. */
export class ValleyScene {
  readonly object = new THREE.Group();
  readonly mood = new ValleyMood();
  private readonly maps = new ValleyMaps();
  private readonly terrain = new ValleyTerrain(this.maps);
  private readonly forest: ValleyForest;
  private readonly water = new ValleyWater();
  private readonly plants: PlantField;
  private readonly details: ValleyDetails;
  private readonly village: ValleyVillage;
  private readonly motes = new ValleyMotes();
  private readonly monastery = new ValleyMonastery();
  private readonly houses: THREE.Group;
  /** Ruderne i Floddal: der er lys i dem om aftenen. */
  private glass: THREE.MeshStandardMaterial | null = null;
  private readonly seen = new THREE.Vector3(Infinity, 0, 0);
  /** Så længe (s) efter ankomsten bruges der mere tid pr. billede på at bygge landskabet. */
  private rush = 0;

  constructor(renderer: THREE.WebGLRenderer, layout: Prop[]) {
    this.object.name = "valley";
    this.forest = new ValleyForest(renderer, layout);
    const blockers = createBlockers(solidProps(layout));
    const solid = (x: number, z: number) => blockers(x, z) || monasterySolid(x, z);
    const { maps } = this;
    this.plants = new PlantField({
      size: VALLEY_SIZE,
      height: maps.height,
      cover: maps.cover,
      paving: maps.paving,
      // Ingen planter under vandet eller i huse og stammer.
      blocked: (x, z) => maps.mask(x, z)[2] < 0.04 || solid(x, z),
      treeLine: Infinity,
      tint: maps.tint,
    });
    this.details = new ValleyDetails(maps, solid);
    this.village = new ValleyVillage(layout);
    this.houses = createRealisticVillage(layout, valleyLanternYaw(layout));
    this.object.add(this.terrain.object, this.forest.object, this.plants.object, this.details.object, this.village.object, this.houses, this.monastery.object, this.water.object, this.motes.object);
  }

  /** Terrænets højde på de trekanter, der tegnes. */
  heightAt(x: number, z: number) {
    return this.maps.height(x, z);
  }

  /** Hvor meget man hører af floden, løvet og møllen dér, hvor man står. */
  sounds(at: THREE.Vector3, day: number): PlaceSounds {
    const mill = Math.hypot(at.x - WATERMILL.x, at.z - WATERMILL.z);
    return { water: this.mood.water, leaves: this.mood.forest, mill: Math.max(0, 1 - mill / 45), day };
  }

  update(f: ValleyFrame) {
    const { camera, time, weather, day, dt } = f;
    if (this.seen.distanceTo(camera) > 150) this.rush = 2.5;
    this.seen.copy(camera);
    this.rush -= dt;
    const budget = this.rush > 0 ? 24 : 2.5;
    this.terrain.update(camera, budget);
    this.forest.update(time, camera, weather.wind, day, dt, this.rush > 0 ? 12 : 1.5);
    this.plants.setFeet(f.feet);
    this.plants.update(time, camera, weather.wind, day, this.rush > 0 ? 3 : 1);
    this.details.update(time, camera, weather.wind);
    this.water.update(time, weather.wind, weather.rain, day, f.feet.filter((p) => this.maps.mask(p.x, p.z)[2] < 0.6));
    this.village.update(time, dt, weather.wind, f.sky, f.pixels, camera);
    this.monastery.update(time, camera, weather, day);
    this.lightWindows(day, time);
    this.mood.update(this.maps, camera.x, camera.z, dt);
    // Over søen svæver de over vandspejlet, ikke over bunden.
    const surface = Math.max(this.maps.height(camera.x, camera.z), valleyWater(camera.x, camera.z) ?? -Infinity);
    this.motes.update(time, camera, surface, moteAmounts(this.mood, day, weather), f.sun, f.sunDir, f.sky, weather.wind, f.pixels);
  }

  /** Husene hentes i baggrunden, så ruderne findes først, når de er der. */
  private lightWindows(day: number, time: number) {
    if (!this.glass) {
      const pane = this.houses.children.find((o) => o.name === "MI_WindowGlass") as THREE.Mesh | undefined;
      if (!pane) return;
      // En kopi: byggesættets materiale deles med Lindevang.
      this.glass = (pane.material as THREE.MeshStandardMaterial).clone();
      this.glass.emissive.set("#ff9a3c");
      pane.material = this.glass;
    }
    this.glass.emissiveIntensity = 1.5 * (1 - THREE.MathUtils.smoothstep(day, 0.25, 0.75)) * (0.93 + 0.07 * Math.sin(time * 5.3) * Math.sin(time * 1.7));
  }

  dispose() {
    this.terrain.dispose();
    this.forest.dispose();
    this.water.dispose();
    this.plants.dispose();
    this.details.dispose();
    this.village.dispose();
    this.monastery.dispose();
    this.motes.dispose();
  }
}

/** Lygterne i dalen er drejet, som de står i layoutet (i Lindevang peger de mod origo). */
export function valleyLanternYaw(layout: readonly Prop[]): typeof lanternRotY {
  const yaw = new Map(layout.flatMap((p) => (p.kind === "torch" ? [[`${p.x},${p.z}`, p.rotY] as const] : [])));
  return (x, z) => yaw.get(`${x},${z}`) ?? 0;
}
