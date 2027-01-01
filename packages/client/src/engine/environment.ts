import * as THREE from "three";
import {
  ROCK_RADIUS,
  TREE_TRUNK_HEIGHT,
  TREE_TRUNK_RADIUS,
  WALL_TORCH,
  buildHeightGrid,
  createRng,
  rockCenterY,
  daylight,
  moonDirection,
  moonShine,
  solarPhase,
  sunDirection,
  sunElevation,
  type Prop,
  type WeatherId,
  type ZoneDef,
} from "@onlinerpg/shared";
import { viewProfile } from "../ui/graphicsSettings";
import { skyScale } from "./viewDistance";
import { DOME_RADIUS, MOON_STRENGTH, SUN_STRENGTH, Sky, createSkyState, sampleSky, glowTexture } from "./sky";
import { SkyEnvironment } from "./skyEnvironment";
import { LandShadow, installLandShadow } from "./landShadow";
import { perf } from "./perf";
import { Rain, type RainGround } from "./rain";
import { Aurora, Snowfall } from "./frostSky";
import { SNOW_SIGHT, SeasonSnow, THUNDER_ABOVE, blizzardOf, installSnow } from "./snow";
import { WeatherBlend, grayOut, skyVeil } from "./weather";
import { Wetness, wetUniforms } from "./wetness";
import { OVERLAY_LAYER, lightBothLayers } from "./paintStyles";
import { createRealisticFlame, type Flame } from "./torchFlame";

const A = new THREE.Color();
const B = new THREE.Color();

/** Hvor langt man ser, hvor kameraet står, i forhold til zonens normale sigt (Ravneskovens områder). Sættes af spillet. */
export const atmosphereSight = { value: 1 };

export type ZoneLook = ZoneDef["look"];

/** Himmel, lys og tåge for en zone (dag/nat udendørs, den mørke krypt, den askegrå hede). */
export interface Atmosphere {
  /** Det kraftigste lys (solen om dagen, månen om natten); skyggerne følger spilleren. */
  readonly sun: THREE.DirectionalLight;
  /** Retningen til lyset (normaliseret), til at placere skyggekameraet. */
  readonly lightDir: THREE.Vector3;
  /** Den sande retning til solen eller månen. `lightDir` bliver aldrig helt flad; det gør denne. */
  readonly trueDir: THREE.Vector3;
  /** 0 = fuld dag, 1 = nat. Styrer fakler og lanterner. */
  readonly darkness: number;
  setLook(look: ZoneLook): void;
  /** Vejret: det blendes blødt (`instant`: spring med det samme). */
  setWeather(id: WeatherId, instant?: boolean): void;
  /** Vejret lige nu (til lyd og andet); lyn og regn. */
  readonly weather: WeatherBlend;
  /** Hvor vådt landskabet er efter regnen. */
  readonly wetness: Wetness;
  /** Årstidens sne og kulde. */
  readonly snow: SeasonSnow;
  /** Er man udendørs (ikke i krypten)? Vejret høres kun udendørs. */
  readonly outdoors: boolean;
  /** Sætter himmel, tåge og lys for verdens tid i døgn (dato, klokken og månefase, se shared/world/calendar). `dt` er sekunder siden sidst. */
  update(days: number, camera: THREE.PerspectiveCamera, dt?: number): void;
  /** Hvor regnen rammer jorden i zonen, til stænkene (se RainGround). */
  setRainGround(ground: RainGround | null): void;
}

/** Krypten har ingen himmel og ingen døgncyklus: næsten sort, med et svagt blåt skær og fakkellys. */
const CRYPT = { sky: "#08070c", fogNear: 12, fogFar: 70, hemiSky: "#7f88b8", hemiGround: "#3a3340", hemi: 1.7, sun: "#9aa8e0", sunPower: 1.3 } as const;
/** Askeheden: rødgrå, overskyet himmel; farverne trækkes mod disse. */
const ASH_SKY = new THREE.Color("#7a5a50");
const ASH_TOP = new THREE.Color("#4a3a3c");
// Den realistiske stil: overskyet, køligt og diset som på referencebillederne.
const ASH_SKY_REAL = new THREE.Color("#b3b8ba");
const ASH_TOP_REAL = new THREE.Color("#8796a3");
/** Det mindste lys fra himlen om natten, når skyerne skjuler månen (lysstyrke gange intensitet): ved nymåne og ved fuldmåne. */
const NIGHT_LEAST = { dark: 0.17, moon: 0.27 };
/** Månelysets styrke ved fuldmåne, og hvor meget af nattens øvrige lys (himlen, tågen, skyggerne) der er tilbage uden måne. */
const MOON_POWER = 1.35;
const MOONLESS = 0.5;
/** Det samme om dagen i Lindevang og Dalen: i uvejr er der halvmørkt i skoven, men ikke sort. Skru her for lysere eller mørkere uvejr. */
const DAY_LEAST = 0.75;
const ASH_DAY_LEAST = 0.6;
const LOW_SUN = new THREE.Color("#ffc68c");
const MOON_COLOR = new THREE.Color("#a9bcff");
/** Frostplateauet: kold, blålig himmel og et køligt, lavt sollys; sneen kaster lyset op igen. */
const FROST_HORIZON = new THREE.Color("#c9d9ea");
const FROST_TOP = new THREE.Color("#5f86b8");
const FROST_SUN = new THREE.Color("#ffe6c8");
/** Luftens farve i tæt sne. */
const BLIZZARD_DAY = new THREE.Color("#b4bcc7");
const BLIZZARD_NIGHT = new THREE.Color("#4a5270");
const FROST_GROUND = new THREE.Color("#b8c4d4");
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * `ibl`: den realistiske stil lyser udendørs med miljølys (scene.environment);
 * halvkuglelyset skrues så ned, så lyset ikke tælles dobbelt. Med `renderer` kommer
 * miljølyset fra himlen selv (skyEnvironment.ts).
 */
export function createAtmosphere(scene: THREE.Scene, options: { ibl?: boolean; renderer?: THREE.WebGLRenderer } = {}): Atmosphere {
  const skyColor = new THREE.Color("#9cc7e8");
  scene.background = skyColor;
  const fog = new THREE.Fog(skyColor, 50, 160);
  scene.fog = fog;

  const hemisphere = lightBothLayers(new THREE.HemisphereLight("#cfe6ff", "#5a6b3a", 1.3));
  scene.add(hemisphere);

  const sun = lightBothLayers(new THREE.DirectionalLight("#fff1d6", 2.4));
  sun.position.set(30, 50, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  /** Skyggekortets halve side (m); i dalen er træerne større, og man ser længere. */
  const shadowReach = (s: number) => {
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 150 });
    sun.shadow.camera.updateProjectionMatrix();
  };
  shadowReach(30);
  scene.add(sun, sun.target);

  const sky = new Sky();
  scene.add(sky.group);
  const skyLight = options.ibl && options.renderer ? new SkyEnvironment(options.renderer, sky) : null;
  /** Zonen er lige skiftet, eller døgnet er stillet: miljølyset skal passe fra første billede. */
  let fresh = true;
  let lastDays = 0;
  const weather = new WeatherBlend();
  const wetness = new Wetness();
  const season = new SeasonSnow();
  if (options.ibl) {
    installSnow();
    installLandShadow();
  }
  const landShadow = options.ibl && options.renderer ? new LandShadow(options.renderer) : null;
  /** Vejret er sat uden overgang; det sker, når det er regnet ud, hvor koldt der er. */
  let settle = false;
  const rain = new Rain();
  scene.add(rain.object);
  const snow = new Snowfall();
  scene.add(snow.object);
  const aurora = new Aurora();
  scene.add(aurora.object);
  const state = createSkyState();
  const dir = new THREE.Vector3(0.5, 0.8, 0.3).normalize();
  const trueDir = dir.clone();
  let look: ZoneLook = "outdoor";
  let darkness = 0;

  return {
    sun,
    lightDir: dir,
    trueDir,
    get darkness() {
      return darkness;
    },
    weather,
    wetness,
    snow: season,
    get outdoors() {
      return look !== "crypt" && look !== "castle";
    },
    setWeather(id, instant = false) {
      weather.set(id, instant);
      if (instant) settle = true;
    },
    setRainGround(ground) {
      rain.ground = ground;
    },
    setLook(next) {
      look = next;
      landShadow?.setLook(next);
      fresh = true;
      shadowReach(next === "valley" || next === "raven" ? 42 : 30);
      // Himlens kuppel skal stå bag de fjerneste bjerge.
      if (next !== "valley" && next !== "raven") sky.group.scale.setScalar(1);
      sky.setVisible(next !== "crypt" && next !== "castle");
      rain.object.visible = false;
      snow.object.visible = false;
      aurora.object.visible = false;
      if (next !== "outdoor" && next !== "frost" && next !== "valley" && next !== "raven") scene.environmentIntensity = 0;
      sun.shadow.autoUpdate = true;
      if (next === "crypt" || next === "castle") {
        darkness = 1;
        skyColor.set(CRYPT.sky);
        fog.color.copy(skyColor);
        fog.near = CRYPT.fogNear;
        fog.far = CRYPT.fogFar;
        hemisphere.color.set(CRYPT.hemiSky);
        hemisphere.groundColor.set(CRYPT.hemiGround);
        hemisphere.intensity = CRYPT.hemi;
        sun.color.set(CRYPT.sun);
        sun.intensity = CRYPT.sunPower;
        dir.set(0.5, 0.8, 0.3).normalize();
      }
    },
    update(days, camera, dt = 1 / 60) {
      // Det regner og tørrer også, mens man er inde.
      season.update(days, look, camera.position.y, weather.now.cover, weather.now.rain, daylight(solarPhase(days)), Math.min(dt, 0.25));
      weather.snow = options.ibl ? season.share : 0;
      weather.thunder = season.temperature > THUNDER_ABOVE;
      if (settle) {
        weather.set(weather.target, true);
        wetness.settle(weather.target, weather.snow);
        season.settle(weather.now.rain);
        settle = false;
      }
      wetness.update(weather.target, Math.min(dt, 0.25), weather.snow);
      // Tøbrud: smeltevandet gør jorden våd og samler sig i lavningerne.
      if (options.ibl && season.melt > 0) {
        wetness.wet = Math.max(wetness.wet, 0.8 * season.melt);
        wetness.pools = Math.max(wetness.pools, 0.55 * season.melt);
      }
      // Solens fase: himlens farver, tågen og mørket følger solopgang og solnedgang, som flytter sig med årstiden.
      const phase = solarPhase(days);
      const sd = sunDirection(days);
      if (look === "crypt" || look === "castle") return;
      weather.update(dt);
      const w = weather.now;
      wetUniforms.uWet.value = wetness.wet;
      wetUniforms.uPools.value = wetness.pools;
      wetUniforms.uDrops.value = w.rain * (1 - weather.snow);
      wetUniforms.uWetTime.value = weather.time;
      // Er døgnet stillet (/tid eller /dato), skal miljølyset skifte i samme billede som solen og skyggerne.
      if (Math.abs(days - lastDays) > 0.01) fresh = true;
      lastDays = days;
      sampleSky(phase, state);
      state.sunPower *= SUN_STRENGTH;
      const day = daylight(phase);
      // Vintersolen kommer aldrig højt op: lyset er gyldent hele dagen.
      state.sunColor.lerp(LOW_SUN, 0.5 * day * (1 - smooth(0.26, 0.62, sd.y)));
      darkness = 1 - day;
      const ash = look === "ash";
      const frost = look === "frost";
      // De store zoner ser kilometer frem; i Ravneskoven afhænger det af området (`sight`).
      const valley = look === "valley" || look === "raven";
      // Månen lyser efter sin fase og højde. Uden måne er hele natten mørkere: himlen, tågen og skyggerne.
      const md = moonDirection(days);
      const moonUp = MOON_STRENGTH * moonShine(days) * smooth(-0.02, 0.35, md.y);
      // Under et tæt skydække er forskellen mindre: lyset kommer fra alle sider, og natten må ikke blive sort.
      const veil = skyVeil(w);
      const nightLight = 1 - darkness * (1 - MOONLESS) * (1 - 0.6 * veil) * (1 - moonUp);
      state.horizon.multiplyScalar(nightLight);
      state.top.multiplyScalar(nightLight);
      state.hemi *= nightLight;
      if (frost) {
        // Koldt: himlen trækkes mod isblå, solen bliver blegere, og sneen lyser skyggerne op nedefra.
        state.horizon.lerp(A.copy(FROST_HORIZON).multiplyScalar(0.12 + 0.88 * day), 0.45 * day);
        state.top.lerp(B.copy(FROST_TOP).multiplyScalar(0.1 + 0.9 * day), 0.4 * day);
        state.sunColor.lerp(FROST_SUN, 0.5);
        state.hemiGround.lerp(A.copy(FROST_GROUND).multiplyScalar(0.25 + 0.75 * day), 0.7);
        state.sunPower *= 0.85;
      }
      // Sneen på jorden kaster lyset op igen.
      if (options.ibl && season.cover > 0) state.hemiGround.lerp(A.copy(FROST_GROUND).multiplyScalar(0.12 + 0.88 * day), 0.6 * season.cover);
      if (ash) {
        const bright = 0.25 + 0.75 * day;
        const real = options.ibl;
        state.horizon.lerp(A.copy(real ? ASH_SKY_REAL : ASH_SKY).multiplyScalar(bright), real ? 0.9 : 0.55);
        state.top.lerp(B.copy(real ? ASH_TOP_REAL : ASH_TOP).multiplyScalar(bright), real ? 0.9 : 0.6);
        state.hemiSky.lerp(A.copy(ASH_SKY).multiplyScalar(0.4 + 0.6 * day), 0.4);
        state.hemi *= 0.95;
        state.sunPower *= 0.8;
      }
      // Vejret: himmel og lys trækkes mod gråt, og skyerne tager lyset (og sol, måne og stjerner) fra himlen.
      grayOut(state.horizon, w.gray, w.light);
      grayOut(state.top, w.gray, w.light);
      grayOut(state.hemiSky, w.gray * 0.8, w.light);
      grayOut(state.sunColor, w.gray * 0.7, 1);
      state.hemi *= 0.45 + 0.55 * w.light;
      state.sunPower *= w.light * w.light;
      // Snefaldet: luften er lys af sne, også om natten, og i snestorm er himlen og horisonten ét.
      const falling = frost ? w.rain : w.rain * weather.snow;
      const blizzard = (weather.blizzard = blizzardOf(falling));
      if (falling > 0) {
        state.horizon.lerp(A.copy(BLIZZARD_NIGHT).lerp(B.copy(BLIZZARD_DAY), day), 0.35 * falling + 0.5 * blizzard);
        state.top.lerp(state.horizon, Math.max(0.5 * falling, blizzard));
      }
      // Lynet lyser alt op et øjeblik.
      if (weather.flash > 0) {
        state.horizon.lerp(A.set("#cfd8ff"), weather.flash * 0.55);
        state.top.lerp(A.set("#aab8ff"), weather.flash * 0.4);
        state.hemi += weather.flash * 3;
      }
      const ashOvercast = ash ? (options.ibl ? 0.85 : 0.5) : 0;
      sky.update(days, camera, state, darkness, Math.max(ashOvercast, w.cover * 0.85 + w.dark * 0.15), {
        time: weather.time,
        // Når solen er væk, er skydækket også uden huller (over 1 lukker de sidste).
        cover: Math.max(ash ? Math.max(w.cover, 0.55) : w.cover, veil * 1.15) * (1 - blizzard),
        dark: w.dark,
        wind: w.wind,
        veil,
        flash: weather.flash,
        moon: moonUp * darkness,
      });
      // På plateauet sner det altid lidt; regnvejr bliver til snefald og storm til snestorm.
      rain.update(weather.time, camera, frost ? 0 : w.rain * (1 - weather.snow), state.horizon, w.wind, options.renderer?.domElement.height ?? 900);
      snow.update(weather.time, camera, frost ? 0.22 + 0.78 * w.rain : w.rain * weather.snow, 0.25 + 0.75 * day, w.wind, blizzard, state.horizon);
      aurora.update(weather.time, camera, frost ? darkness : 0, w.cover);

      skyColor.copy(state.horizon);
      fog.color.copy(state.horizon);
      // Plateauet: tågen lukker horisonten lidt tættere end i Lindevang, og endnu tættere i snevejr.
      // Dalen: man ser flere kilometer, og afstanden gør bjergene blå. I regn og tåge lukker det til som andre steder.
      const fogNear = valley ? 60 + 120 * day : ash ? (options.ibl ? 22 + 10 * day : 18 + 7 * day) : frost ? (30 + 16 * day) * (1 - 0.35 * w.rain) : 28 + 22 * day;
      const fogFar = valley ? 900 + 1700 * day : ash ? (options.ibl ? 120 + 60 * day : 80 + 35 * day) : frost ? (130 + 60 * day) * (1 - 0.35 * w.rain) : 110 + 50 * day;
      fog.near = fogNear * w.fogScale * atmosphereSight.value;
      fog.far = fogFar * w.fogScale * atmosphereSight.value;
      if (falling > 0) {
        const sight = Math.min(fog.far, SNOW_SIGHT.light + (fog.far - SNOW_SIGHT.light) * (1 - Math.min(1, falling * 3)));
        fog.far = sight + (Math.min(sight, SNOW_SIGHT.blizzard) - sight) * blizzard;
        fog.near = Math.min(fog.near, fog.far * 0.3) * (1 - blizzard);
      }
      if (valley) {
        // En kortere synsafstand: tågen lukker, før landskabet hører op, og himlen rykker med ind.
        const view = viewProfile();
        sky.group.scale.setScalar(skyScale(DOME_RADIUS, view.sight));
        fog.far = Math.min(fog.far, view.fog);
        fog.near = Math.min(fog.near, fog.far * 0.3);
      }
      hemisphere.color.copy(state.hemiSky);
      hemisphere.groundColor.copy(state.hemiGround);
      const elev = sunElevation(phase);
      const moonShare = moonUp * smooth(0, 0.15, -elev);
      hemisphere.intensity = state.hemi;
      if (options.ibl && (look === "outdoor" || look === "ash" || look === "frost" || valley)) {
        hemisphere.intensity *= 0.3;
        // Himlens eget kort har ikke solen med; om natten er det derfor lidt stærkere end HDRI-himlen.
        const night = (skyLight ? 0.16 : 0.11) * nightLight;
        scene.environmentIntensity = (night + (0.8 - night) * day) * (look === "ash" ? 0.6 : 1) * (0.35 + 0.65 * w.light) + weather.flash * 0.6;
        if (skyLight) {
          perf.time("Miljølys", () => (scene.environment = skyLight.update(dt, look, state, sky.glow, fresh)));
          fresh = false;
        }
      }

      // Nøglelyset: solen over horisonten, ellers månen.
      const sunI = state.sunPower * smooth(-0.03, 0.3, sd.y);
      const moonI = (ash ? 0.75 : 1) * MOON_POWER * moonShare;
      if (sunI >= moonI) {
        dir.set(sd.x, sd.y, sd.z);
        sun.color.copy(state.sunColor);
        sun.intensity = sunI;
      } else {
        dir.set(md.x, md.y, md.z);
        sun.color.copy(MOON_COLOR);
        sun.intensity = moonI;
      }
      dir.normalize();
      trueDir.copy(dir);
      landShadow?.update(trueDir, dt);
      // Lavt lys giver lange skygger; kameraets udsnit bliver stabilt, hvis lyset aldrig kommer helt fladt ind.
      if (dir.y < 0.28) {
        dir.y = 0.28;
        dir.normalize();
      }
      // Bag skyerne kaster sol og måne ingen skygger: lyset spredes og kommer fra hele himlen i stedet.
      hemisphere.intensity += sun.intensity * dir.y * veil * 0.8;
      sun.intensity *= 1 - veil;
      // Uden måne er en stormnat mørk, men aldrig sort: der er altid lidt lys at finde vej i.
      const { r, g, b } = hemisphere.color;
      const ambient = (r * 0.2126 + g * 0.7152 + b * 0.0722) * hemisphere.intensity;
      const least = ((NIGHT_LEAST.dark + (NIGHT_LEAST.moon - NIGHT_LEAST.dark) * moonUp) * darkness + (look === "outdoor" || valley ? DAY_LEAST : ash ? ASH_DAY_LEAST : 0) * day) * veil;
      if (ambient < least) hemisphere.intensity *= least / Math.max(ambient, 1e-4);
      // Uden lys er der ingen grund til at tegne skyggekortet. `castShadow` røres ikke: det ville oversætte alle shadere igen.
      sun.shadow.autoUpdate = sun.intensity > 0.001 || !sun.shadow.map;
    },
  };
}

const GRASS_LOW = new THREE.Color("#6f9c45");
const GRASS_HIGH = new THREE.Color("#8bb257");
const DIRT = new THREE.Color("#9a7b52");
const ROCK = new THREE.Color("#8a8984");
const SNOW = new THREE.Color("#eef2f3");
const ASH_LOW = new THREE.Color("#5a514b");
const ASH_HIGH = new THREE.Color("#72655a");
const ASH_ROCK = new THREE.Color("#403a37");
const FLAGSTONE_A = new THREE.Color("#4a4640");
const FLAGSTONE_B = new THREE.Color("#5c564d");

/**
 * Terrænmesh bygget fra præcis samme højdegitter som kollisionen,
 * med flad skygge og farver efter højde og hældning.
 */
export function createTerrain(zone: ZoneDef): THREE.Mesh {
  const n = zone.segments;
  const cell = zone.size / n;
  const half = zone.size / 2;
  const grid = buildHeightGrid(zone.size, n, zone.height);
  const crypt = zone.look === "crypt" || zone.look === "castle";
  const ash = zone.look === "ash";
  const frost = zone.look === "frost";
  const h = (ix: number, iz: number) => grid[iz * (n + 1) + ix]!;

  const positions: number[] = [];
  const colors: number[] = [];
  const rng = createRng(99);
  const color = new THREE.Color();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const normal = new THREE.Vector3();

  const pushTri = (p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3) => {
    normal.crossVectors(e1.subVectors(p2, p1), e2.subVectors(p3, p1)).normalize();
    const height = (p1.y + p2.y + p3.y) / 3;
    const slope = 1 - Math.abs(normal.y);
    if (crypt) color.copy(FLAGSTONE_A).lerp(FLAGSTONE_B, rng());
    else if (ash) color.copy(slope > 0.3 || height > 10 ? ASH_ROCK : ASH_LOW).lerp(ASH_HIGH, rng());
    else if (frost) color.copy(slope > 0.45 ? ROCK : SNOW).multiplyScalar(0.92 + 0.08 * rng());
    else if (height > 20) color.copy(SNOW);
    else if (slope > 0.35 || height > 12) color.copy(ROCK);
    else if (slope > 0.2) color.copy(DIRT);
    else color.copy(GRASS_LOW).lerp(GRASS_HIGH, rng());
    for (const p of [p1, p2, p3]) {
      positions.push(p.x, p.y, p.z);
      colors.push(color.r, color.g, color.b);
    }
  };

  const p00 = new THREE.Vector3();
  const p10 = new THREE.Vector3();
  const p01 = new THREE.Vector3();
  const p11 = new THREE.Vector3();
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      const x0 = -half + ix * cell;
      const z0 = -half + iz * cell;
      p00.set(x0, h(ix, iz), z0);
      p10.set(x0 + cell, h(ix + 1, iz), z0);
      p01.set(x0, h(ix, iz + 1), z0 + cell);
      p11.set(x0 + cell, h(ix + 1, iz + 1), z0 + cell);
      // Samme diagonal (10-01) som Rapiers heightfield; verificeret med raycasts.
      pushTri(p00, p01, p10);
      pushTri(p10, p01, p11);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  mesh.receiveShadow = true;
  return mesh;
}

/** Træer, sten og ruiner. Træer og sten tegnes med instancing (få draw calls). */
export function createProps(layout: Prop[], look: ZoneLook = "outdoor"): THREE.Group {
  const group = new THREE.Group();
  const trees = layout.filter((p) => p.kind === "tree");
  const rocks = layout.filter((p) => p.kind === "rock");
  const blocks = layout.filter((p) => p.kind === "block");

  const trunkGeo = new THREE.CylinderGeometry(TREE_TRUNK_RADIUS * 0.8, TREE_TRUNK_RADIUS, TREE_TRUNK_HEIGHT, 6);
  trunkGeo.translate(0, TREE_TRUNK_HEIGHT / 2, 0);
  const leafLowGeo = new THREE.ConeGeometry(1.7, 2.6, 7);
  leafLowGeo.translate(0, TREE_TRUNK_HEIGHT + 1.0, 0);
  const leafHighGeo = new THREE.ConeGeometry(1.2, 2.2, 7);
  leafHighGeo.translate(0, TREE_TRUNK_HEIGHT + 2.4, 0);
  const rockGeo = new THREE.DodecahedronGeometry(ROCK_RADIUS, 0);

  const trunkMat = new THREE.MeshLambertMaterial({ color: "#7a5230", flatShading: true });
  const leafMat = new THREE.MeshLambertMaterial({ color: "#ffffff", flatShading: true });
  const rockMat = new THREE.MeshLambertMaterial({ color: "#8c8c88", flatShading: true });
  // Kryptens sten er mørkere og skifter lidt fra blok til blok.
  const stoneColors = look === "ash" ? ["#5b5650", "#68615a", "#4d4944"] : look === "crypt" || look === "castle" ? ["#6e6a63", "#625e58", "#78736a", "#58544e"] : ["#a39d8f"];
  const stoneMats = stoneColors.map((color) => new THREE.MeshLambertMaterial({ color, flatShading: true }));

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const leafColor = new THREE.Color();
  const leafTints = look === "ash" ? ["#4b3f36", "#5a4a3d", "#3d322b"] : look === "frost" ? ["#3c5a50", "#46655a", "#c9d4dc"] : ["#3f7a3a", "#4a8a3c", "#356b35", "#5b8f3a"];

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  const leavesLow = new THREE.InstancedMesh(leafLowGeo, leafMat, trees.length);
  const leavesHigh = new THREE.InstancedMesh(leafHighGeo, leafMat, trees.length);
  trees.forEach((t, i) => {
    q.setFromAxisAngle(up, t.rotY);
    m.compose(pos.set(t.x, t.y - 0.1, t.z), q, scl.setScalar(t.scale));
    trunks.setMatrixAt(i, m);
    leavesLow.setMatrixAt(i, m);
    leavesHigh.setMatrixAt(i, m);
    leafColor.set(leafTints[i % leafTints.length]!);
    leavesLow.setColorAt(i, leafColor);
    leavesHigh.setColorAt(i, leafColor);
  });

  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
  rocks.forEach((r, i) => {
    q.setFromEuler(new THREE.Euler(r.rotY * 0.7, r.rotY, r.rotY * 1.3));
    m.compose(pos.set(r.x, rockCenterY(r), r.z), q, scl.setScalar(r.scale));
    rockMesh.setMatrixAt(i, m);
  });

  for (const im of [trunks, leavesLow, leavesHigh, rockMesh]) {
    im.castShadow = true;
    im.receiveShadow = true;
    group.add(im);
  }

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  boxGeo.translate(0, 0.5, 0);
  for (const b of blocks) {
    if (b.kind !== "block") continue;
    const mesh = new THREE.Mesh(boxGeo, stoneMats[Math.abs(Math.round(b.x * 7 + b.z * 13)) % stoneMats.length]!);
    mesh.position.set(b.x, b.y, b.z);
    mesh.scale.set(b.sx, b.sy, b.sz);
    mesh.rotation.y = b.rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

const TORCH_POWER = 60;
/** Så mange fakler lyser ad gangen (de nærmeste); et fast antal holder skyggeprogrammerne ens. */
const TORCH_LIGHTS = 8;
const TORCH_RANGE = 26;
/**
 * Hængelygternes lys. De sidder ofte under en meter fra en mur, og fakkelens lys brænder muren ud på den afstand.
 * Lygten er derfor svagere og aftager langsommere: en femtedel af lyset ved muren, men over halvdelen 10 m ude.
 */
const LANTERN_POWER = 11;
const LANTERN_DECAY = 1;

/**
 * Fakler og lanterner med levende flamme. Alle har flamme og skær, men kun de
 * nærmeste TORCH_LIGHTS lyser (en pulje af punktlys flyttes rundt). Lyset
 * styres af mørket: om dagen lyser de næsten ikke, om natten fuldt.
 */
/** Fakler som lygter: flammen i lygten (punkt i pælens koordinater) og pælens drejning. */
export interface LanternStyle {
  flame: THREE.Vector3;
  rotY(x: number, z: number): number;
}

export function createTorches(
  layout: Prop[],
  lantern?: LanternStyle,
  /**
   * `stands: false`: fødder og ophæng er i modellen (den realistiske krypt).
   * `realisticFlames`: levende flammer i lag med gløder i stedet for den enkle flamme.
   */
  options: { stands?: boolean; realisticFlames?: boolean } = {},
): {
  group: THREE.Group;
  update(time: number, darkness: number, focus: THREE.Vector3): void;
} {
  const group = new THREE.Group();
  const torches = layout.filter((p): p is Extract<Prop, { kind: "torch" }> => p.kind === "torch");
  const postGeo = new THREE.CylinderGeometry(0.12, 0.18, 1.1, 6);
  postGeo.translate(0, 0.55, 0);
  const bowlGeo = new THREE.CylinderGeometry(0.42, 0.22, 0.34, 8);
  bowlGeo.translate(0, 1.27, 0);
  const flameGeo = new THREE.SphereGeometry(0.26, 8, 6);
  flameGeo.scale(1, 1.8, 1);
  flameGeo.translate(0, 1.75, 0);
  // Vægfaklen (enkel udgave til de andre stile): skaft skråt ud fra et ophæng.
  const wallFlame = new THREE.Vector3(WALL_TORCH.flame.x, WALL_TORCH.flame.y, WALL_TORCH.flame.z);
  const stickBase = new THREE.Vector3(0, WALL_TORCH.bracket - 0.2, 0.1);
  const stickDir = wallFlame.clone().sub(stickBase);
  const stickGeo = new THREE.CylinderGeometry(0.06, 0.035, stickDir.length(), 6);
  stickGeo.translate(0, stickDir.length() / 2, 0);
  stickGeo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), stickDir.clone().normalize()));
  stickGeo.translate(stickBase.x, stickBase.y, stickBase.z);
  const plateGeo = new THREE.BoxGeometry(0.16, 0.34, 0.06);
  plateGeo.translate(0, WALL_TORCH.bracket, 0.03);
  const coreGeo = new THREE.SphereGeometry(0.14, 6, 5);
  coreGeo.scale(1, 1.8, 1);
  coreGeo.translate(0, 1.68, 0);
  const iron = new THREE.MeshLambertMaterial({ color: "#2b2724", flatShading: true });
  const flameMat = new THREE.MeshBasicMaterial({ color: "#ff9a2e", transparent: true, opacity: 0.9 });
  const coreMat = new THREE.MeshBasicMaterial({ color: "#fff0a8" });
  const candleMat = new THREE.MeshBasicMaterial({ color: "#ffcf73", toneMapped: false });
  // Lygtens flamme med foden i origo, så den flimrer opad og bliver i lygten.
  const candleGeo = new THREE.SphereGeometry(0.14, 6, 5);
  candleGeo.scale(0.55, 1.8, 0.55);
  candleGeo.translate(0, 0.25, 0);
  const haloMat = new THREE.SpriteMaterial({
    map: glowTexture("rgba(255,170,80,0.75)", "rgba(255,120,30,0)", 64, 0.05),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false,
  });
  const flames: Array<{
    x: number;
    y: number;
    z: number;
    lit: boolean;
    /** Inde i et hus: brænder ens dag og nat. */
    indoor: boolean;
    flame: THREE.Object3D;
    halo: THREE.Sprite;
    phase: number;
    size: number;
    /** Lysets styrke i forhold til TORCH_POWER. */
    power: number;
    live?: Flame;
  }> = [];
  torches.forEach((t, i) => {
    // Et bål på jorden: kun ilden; stenene og brændet er i modellen.
    const fire = t.mount === "fire";
    const indoor = t.mount === "indoor";
    const lamp = fire || indoor ? undefined : lantern;
    const g = new THREE.Group();
    g.position.set(t.x, t.y, t.z);
    // Lygtepælene (realistisk stil) tegnes med landsbyen; her kun en lille flamme inde i lygten.
    const flameAt = new THREE.Group();
    let flame: THREE.Object3D;
    let live: Flame | undefined;
    if (lamp) {
      g.rotation.y = lamp.rotY(t.x, t.z);
      // I lygten kun en lille lysflamme (fakkelflammens kerne, skaleret ned); den store,
      // halvgennemsigtige fakkelflamme ville fylde hele lygten.
      const k = 0.42;
      flameAt.scale.setScalar(k);
      flameAt.position.copy(lamp.flame).setY(lamp.flame.y - 0.25 * k);
      flame = new THREE.Mesh(candleGeo, candleMat);
      flameAt.add(flame);
    } else {
      // Fakkelfødder og ophæng kan høre til modellen (den realistiske krypt); så kun flammen her.
      const wall = t.mount === "wall";
      if (!fire && !indoor && options.stands !== false) {
        if (wall) g.add(new THREE.Mesh(stickGeo, iron), new THREE.Mesh(plateGeo, iron));
        else g.add(new THREE.Mesh(postGeo, iron), new THREE.Mesh(bowlGeo, iron));
      }
      if (wall) g.rotation.y = t.rotY;
      if (indoor) {
        // Lyset og flammen tegnes med huset; her er kun skæret og lyset.
        flame = new THREE.Object3D();
      } else if (fire) {
        live = createRealisticFlame(i * 1.7, 2.4);
        flameAt.position.set(0, 0.12, 0);
        flame = new THREE.Group();
        flameAt.add(live.object);
      } else if (options.realisticFlames) {
        // Flammens fod på fakkelhovedet, eller i ildfadets skål (Blender-modellens skål slutter i 1,44 m).
        live = createRealisticFlame(i * 1.7, wall ? 1.5 : 2.2);
        flameAt.position.copy(wall ? wallFlame.clone().setY(wallFlame.y - 0.04) : new THREE.Vector3(0, 1.36, 0));
        flame = new THREE.Group();
        flameAt.add(live.object);
      } else {
        if (wall) {
          // Flammens geometri har foden i 1,75 m; flyt den op på fakkelhovedet og gør den lidt mindre.
          flameAt.position.copy(wallFlame).setY(wallFlame.y - 1.75 * 0.6 + 0.1);
          flameAt.scale.setScalar(0.6);
        }
        flame = new THREE.Mesh(flameGeo, flameMat);
        flameAt.add(flame, new THREE.Mesh(coreGeo, coreMat));
      }
    }
    g.add(flameAt);
    const halo = new THREE.Sprite(haloMat);
    // Skæret er regnet i skærmfarver (toneMapped: false) og lægges oven på en eventuel malet stil.
    halo.layers.set(OVERLAY_LAYER);
    const wallTorch = !lamp && t.mount === "wall";
    halo.position.copy(lamp ? lamp.flame : wallTorch ? wallFlame.clone().setY(wallFlame.y + 0.15) : new THREE.Vector3(0, indoor ? 0.1 : fire ? 0.7 : 1.75, 0));
    g.add(halo);
    group.add(g);
    g.updateMatrixWorld(true);
    // Fakkelens lys sidder lidt over flammen, lygtens i lygten (lygtens metal tager kun
    // lidt af punktlysene, se LANTERN i realisticVillage.ts).
    // Vægfaklens lys sidder et stykke ude fra muren og er lidt svagere, så stenene lige
    // bag den ikke brænder ud og overdøver flammen; lyset falder i stedet ud i rummet.
    const lightAt = lamp ? lamp.flame.clone() : wallTorch ? new THREE.Vector3(0, wallFlame.y + 0.2, wallFlame.z + 0.9) : new THREE.Vector3(0, indoor ? 0.1 : fire ? 1.3 : 1.9, 0);
    const light = g.localToWorld(lightAt);
    flames.push({ x: light.x, y: light.y, z: light.z, lit: t.lit, flame, halo, phase: i * 1.7, indoor, size: lamp || indoor ? 0.4 : wallTorch ? 0.5 : 1, power: lamp || indoor ? LANTERN_POWER / TORCH_POWER : wallTorch ? 0.55 : 1, live });
  });

  const lights = Array.from({ length: TORCH_LIGHTS }, () => {
    const l = lightBothLayers(new THREE.PointLight("#ff9a45", 0, TORCH_RANGE, lantern ? LANTERN_DECAY : 1.5));
    group.add(l);
    return l;
  });
  const order: Array<{ f: (typeof flames)[number]; d: number }> = [];

  return {
    group,
    update(time, darkness, focus) {
      // Lyset er næsten væk om dagen, men et blødt skær er der altid.
      const glow = 0.06 + 0.94 * darkness;
      order.length = 0;
      for (const f of flames) {
        const k = 1 + 0.12 * Math.sin(time * 11 + f.phase) + 0.07 * Math.sin(time * 23 + f.phase * 2);
        f.flame.scale.set(1 / Math.sqrt(k), k, 1 / Math.sqrt(k));
        f.live?.update(time);
        const dark = f.indoor ? 0.5 : darkness;
        f.halo.scale.setScalar((2.6 + 1.2 * dark) * (0.92 + 0.08 * k));
        f.halo.scale.multiplyScalar((0.35 + 0.65 * dark) * f.size);
        if (f.lit) order.push({ f, d: (f.x - focus.x) ** 2 + (f.z - focus.z) ** 2 });
      }
      order.sort((a, b) => a.d - b.d);
      lights.forEach((light, i) => {
        const o = order[i];
        if (!o || o.d > (TORCH_RANGE + 20) ** 2) {
          light.intensity = 0;
          return;
        }
        const k = 0.9 + 0.2 * Math.sin(time * 11 + o.f.phase);
        // Lyset toner ud mod grænsen, så en lampe ikke springer til og fra.
        const fade = 1 - smooth(TORCH_RANGE, TORCH_RANGE + 20, Math.sqrt(o.d));
        light.position.set(o.f.x, o.f.y, o.f.z);
        // Lyset indenfor må ikke skinne ud gennem væggene.
        light.distance = o.f.indoor ? 9 : TORCH_RANGE;
        light.intensity = TORCH_POWER * o.f.power * k * (o.f.indoor ? 0.42 : glow) * fade;
      });
    },
  };
}
