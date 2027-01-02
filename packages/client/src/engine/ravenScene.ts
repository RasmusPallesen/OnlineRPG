import * as THREE from "three";
import { coastDistance, type Prop } from "@onlinerpg/shared";
import { createBlockers, smooth } from "./landCover";
import type { Habitat } from "./nature";
import { PlantField } from "./plantField";
import { createRealisticVillage } from "./realisticVillage";
import { RavenCastle } from "./ravenCastle";
import { RavenCamps } from "./ravenThings";
import { RAVEN_LAND, ravenHill } from "./ravenLand";
import { foliageSound, season, seasonMotes } from "./season";
import { ValleyDetails, solidProps } from "./valleyDetails";
import { ValleyForest } from "./valleyForest";
import { ValleyMaps } from "./valleyMaps";
import { ValleyMood, moteAmounts } from "./valleyMood";
import { ValleyMotes } from "./valleyMotes";
import { type LandScene, type ValleyFrame, landBudget, valleyLanternYaw } from "./valleyScene";
import { ValleyTerrain } from "./valleyTerrain";
import { ValleyWater } from "./valleyWater";
import type { PlaceSounds } from "./weatherAudio";

/** Hele Ravneskoven (6.196): Dalens teknik med skovens eget land (ravenLand.ts), havet, broerne og slottet på kanten. */
export class RavenScene implements LandScene {
  readonly object = new THREE.Group();
  readonly mood = new ValleyMood();
  /** Hvor tæt man er på havet (0-1), til lyden af brændingen. */
  private surf = 0;
  private readonly maps = new ValleyMaps(RAVEN_LAND);
  private readonly terrain = new ValleyTerrain(this.maps);
  private readonly forest: ValleyForest;
  private readonly water = new ValleyWater(RAVEN_LAND);
  private readonly plants: PlantField;
  private readonly details: ValleyDetails;
  private readonly motes = new ValleyMotes();
  private readonly castle = new RavenCastle();
  private readonly camps = new RavenCamps();
  private readonly budget = landBudget();

  constructor(renderer: THREE.WebGLRenderer, layout: Prop[]) {
    this.object.name = "ravenwood";
    this.forest = new ValleyForest(renderer, layout, RAVEN_LAND);
    const solid = createBlockers(solidProps(layout));
    const { maps } = this;
    this.plants = new PlantField({
      size: RAVEN_LAND.size,
      height: maps.height,
      cover: maps.cover,
      paving: maps.paving,
      blocked: (x, z) => maps.mask(x, z)[2] < 0.04 || RAVEN_LAND.kept!(x, z) || solid(x, z),
      treeLine: Infinity,
      tint: maps.tint,
    });
    this.details = new ValleyDetails(maps, solid);
    const lanterns = createRealisticVillage(layout, valleyLanternYaw(layout));
    this.object.add(this.terrain.object, this.forest.object, this.plants.object, this.details.object, lanterns, this.castle.object, this.camps.object, this.water.object, this.motes.object);
  }

  get ready(): Promise<void> {
    return this.forest.ready;
  }
  samples(): THREE.Object3D[] {
    return [...this.details.samples(), ...this.plants.samples()];
  }
  heightAt(x: number, z: number) {
    return this.maps.height(x, z);
  }

  sounds(): PlaceSounds {
    // Ved havet er det bølgerne, man hører, ikke åen.
    return { water: this.mood.water * (1 - this.surf), surf: this.surf, leaves: this.mood.forest, mill: 0, foliage: foliageSound(season.day) };
  }

  habitat(at: THREE.Vector3): Habitat {
    const { forest, meadow, water, highland, air } = this.mood;
    const still = RAVEN_LAND.still().reduce((d, p) => Math.min(d, Math.hypot(at.x - p.x, at.z - p.z) - p.r), 99);
    const lake = Math.max(0, Math.min(1, 1 - still / 60));
    return { look: "raven", forest, meadow, water, lake, town: 0, ruin: ravenHill(at.x, at.z), highland, life: air?.life ?? 1 };
  }

  ground(x: number, z: number) {
    const [, shade, , bare] = this.maps.cover(x, z);
    return { shade, bare, paving: 99, road: this.maps.mask(x, z)[1] };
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
    this.castle.update(time, day);
    this.camps.update(time, day, weather.wind, f.sky, f.pixels);
    this.mood.update(this.maps, camera.x, camera.z, dt);
    this.surf = 1 - smooth(8, 120, coastDistance(camera.x, camera.z));
    const surface = Math.max(this.maps.height(camera.x, camera.z), RAVEN_LAND.water(camera.x, camera.z) ?? -Infinity);
    this.motes.update(time, camera, surface, seasonMotes(moteAmounts(this.mood, day, weather), season.air), f.sun, f.sunDir, f.sky, weather.wind, f.pixels, season.air.withered);
  }

  dispose() {
    for (const part of [this.terrain, this.forest, this.water, this.plants, this.details, this.castle, this.camps, this.motes]) part.dispose();
  }
}
