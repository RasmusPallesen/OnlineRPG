import * as THREE from "three";
import { FLODDAL, VALLEY_SIZE, WATERMILL, gravelDistance, lakeDistance, monasteryFloor, monasterySolid, nearField, plazaDistance, type Prop, roadDistance, valleyWater, type WeatherLook } from "@onlinerpg/shared";
import { createBlockers, smooth } from "./landCover";
import type { Habitat } from "./nature";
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
import { FloddalCrops } from "./floddalCrops";
import { underRoof } from "./shelter";
import { FloddalTown } from "./floddalTown";
import type { PlaceSounds } from "./weatherAudio";
import { ValleyWater } from "./valleyWater";
import { foliageSound, season, seasonMotes } from "./season";

/** Så tæt på (m) tegner kameraet i dalen; i de små zoner er det 0,1. Hvor langt det ser, står i viewDistance.ts. */
export const VALLEY_NEAR = 0.2;

export interface ValleyFrame {
  /** Indlæsningsskærmen dækker verden: byg så hurtigt som muligt, for ingen ser, at billedet hakker. */
  hurry: boolean;
  /** Isen på stille vand (0-1). */
  ice: number;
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

/** Det, spillet bruger fra et stort landskab: Dalen her og Ravneskoven (ravenScene.ts). */
export interface LandScene {
  readonly object: THREE.Group;
  readonly mood: ValleyMood;
  readonly ready: Promise<void>;
  samples(): THREE.Object3D[];
  heightAt(x: number, z: number): number;
  sounds(at: THREE.Vector3): PlaceSounds;
  habitat(at: THREE.Vector3): Habitat;
  ground(x: number, z: number): { shade: number; bare: number; paving: number; road: number };
  update(f: ValleyFrame): void;
  dispose(): void;
}

/** Millisekunder pr. billede til at bygge landskabet. De første sekunder efter en ankomst bruges der mere tid. */
export function landBudget() {
  const seen = new THREE.Vector3(Infinity, 0, 0);
  let rush = 0;
  return ({ camera, dt, hurry }: Pick<ValleyFrame, "camera" | "dt" | "hurry">) => {
    if (seen.distanceTo(camera) > 150) rush = 2.5;
    seen.copy(camera);
    rush -= dt;
    return { terrain: hurry ? 60 : rush > 0 ? 24 : 2.5, forest: hurry ? 30 : rush > 0 ? 12 : 1.5, plants: hurry ? 40 : rush > 0 ? 12 : 1.5 };
  };
}

/** Hele dalen, som den tegnes: terræn, skov, vand, planter, Floddal og det, der svæver i luften. */
export class ValleyScene implements LandScene {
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
  private readonly town = new FloddalTown();
  private readonly crops = new FloddalCrops();
  private readonly monastery = new ValleyMonastery();
  private readonly budget = landBudget();

  constructor(renderer: THREE.WebGLRenderer, layout: Prop[]) {
    this.object.name = "valley";
    this.forest = new ValleyForest(renderer, layout);
    const blockers = createBlockers(solidProps(layout));
    const solid = (x: number, z: number) => blockers(x, z) || monasterySolid(x, z) || underRoof(x, z, 0.5);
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
    this.village = new ValleyVillage(this.town.smoke);
    // Lygterne kommer fra det samme byggesæt som i Lindevang.
    const lanterns = createRealisticVillage(layout, valleyLanternYaw(layout));
    this.object.add(this.terrain.object, this.forest.object, this.plants.object, this.details.object, this.village.object, this.town.object, this.crops.object, lanterns, this.monastery.object, this.water.object, this.motes.object);
  }

  /** Færdig, når skovens træer er bygget. */
  get ready(): Promise<void> {
    return this.forest.ready;
  }

  /** Planter og skum, der måske først ses længere fremme (se warmup.ts). */
  samples(): THREE.Object3D[] {
    return [...this.details.samples(), ...this.plants.samples()];
  }

  /** Terrænets højde på de trekanter, der tegnes. */
  heightAt(x: number, z: number) {
    return this.maps.height(x, z);
  }

  /** Hvor meget man hører af floden, løvet og møllen dér, hvor man står. */
  sounds(at: THREE.Vector3): PlaceSounds {
    const mill = Math.hypot(at.x - WATERMILL.x, at.z - WATERMILL.z);
    return { water: this.mood.water, leaves: this.mood.forest, mill: Math.max(0, 1 - mill / 45), foliage: foliageSound(season.day) };
  }

  /** Stedet, som dyrene ser det (se nature.ts). */
  habitat(at: THREE.Vector3): Habitat {
    const { forest, meadow, water, ruin, highland } = this.mood;
    const town = 1 - smooth(110, 240, Math.hypot(at.x - FLODDAL.x, at.z - FLODDAL.z));
    // Kornmarkerne er fulde af græshopper og lærker som engene.
    const fields = 1 - smooth(0, 25, nearField(at.x, at.z)?.edge ?? 99);
    // Koret i sivene høres et stykke fra søen; ved floden sidder der kun enkelte frøer.
    const lake = Math.max(1 - smooth(4, 75, lakeDistance(at.x, at.z)), 0.25 * water);
    return { look: "valley", forest, meadow: Math.max(meadow, 0.8 * fields), water, lake, town, ruin, highland };
  }

  /** Jorden under en fod: skygge, bar jord og afstanden til brosten og vej (til fodtrinenes lyd). */
  ground(x: number, z: number) {
    const [, shade, , bare] = this.maps.cover(x, z);
    return { shade, bare, paving: monasteryFloor(x, z) > 0.5 ? -1 : plazaDistance(x, z), road: Math.min(roadDistance(x, z), gravelDistance(x, z)) };
  }

  update(f: ValleyFrame) {
    const { camera, time, weather, day, dt } = f;
    const budget = this.budget(f);
    this.terrain.update(camera, budget.terrain);
    this.forest.update(time, camera, weather.wind, day, dt, budget.forest);
    this.plants.setFeet(f.feet);
    this.plants.update(time, camera, weather.wind, day, budget.plants);
    this.details.update(time, camera, weather.wind);
    this.water.update(time, weather.wind, weather.rain, f.ice, day, f.feet.filter((p) => this.maps.mask(p.x, p.z)[2] < 0.6));
    this.village.update(time, dt, weather.wind, f.sky, f.pixels, camera);
    this.town.update(time, day);
    this.crops.update(time, weather.wind, camera);
    this.monastery.update(time, camera, weather, day);
    this.mood.update(this.maps, camera.x, camera.z, dt);
    // Over søen svæver de over vandspejlet, ikke over bunden.
    const surface = Math.max(this.maps.height(camera.x, camera.z), valleyWater(camera.x, camera.z) ?? -Infinity);
    this.motes.update(time, camera, surface, seasonMotes(moteAmounts(this.mood, day, weather), season.air), f.sun, f.sunDir, f.sky, weather.wind, f.pixels, season.air.withered);
  }

  dispose() {
    this.terrain.dispose();
    this.forest.dispose();
    this.water.dispose();
    this.plants.dispose();
    this.details.dispose();
    this.village.dispose();
    this.town.dispose();
    this.crops.dispose();
    this.monastery.dispose();
    this.motes.dispose();
  }
}

/** Lygterne i dalen er drejet, som de står i layoutet (i Lindevang peger de mod origo). */
export function valleyLanternYaw(layout: readonly Prop[]): typeof lanternRotY {
  const yaw = new Map(layout.flatMap((p) => (p.kind === "torch" ? [[`${p.x},${p.z}`, p.rotY] as const] : [])));
  return (x, z) => yaw.get(`${x},${z}`) ?? 0;
}
