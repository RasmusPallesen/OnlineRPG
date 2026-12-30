/** Menneskelaboratoriet (menneskelab.html): form, klæd på og afspil. Bruger kun src/human/ og spillets modeller. */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { HumanBase } from "./body";
import { chain, makeClips } from "./clips";
import { GEAR, type GearSlot } from "./gear";
import { Human } from "./human";
import { BEARDS, EYE_COLORS, HAIRS, HAIR_COLORS, SHAPES, SKINS, SLOTS, defaultRecipe, fullShape, parseRecipe, randomRecipe, type Recipe, type Sex, type Slot } from "./recipe";
import { SNEAK_SPEED } from "./clips";
import { makeTool, type Tool } from "./tools";
import { GripGuard } from "../engine/gripGuard";
import { WEAPONS, holdItem } from "./weapons";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $("stage");
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.86;
stage.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color("#77716a");
scene.fog = new THREE.Fog("#77716a", 7, 16);
{ const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.5; pm.dispose(); }
const sun = new THREE.DirectionalLight("#fff0da", 2.4);
sun.position.set(2.2, 4.2, 3.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -1.8, right: 1.8, top: 2.4, bottom: -1.2, near: 0.5, far: 11 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.012;
const rim = new THREE.DirectionalLight("#a9c4ee", 1.5);
rim.position.set(-3, 2.6, -3.5);
scene.add(sun, rim);
const floor = new THREE.Mesh(new THREE.CircleGeometry(16, 64), new THREE.MeshStandardMaterial({ color: "#6b655d", roughness: 0.95 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
const ringMark = new THREE.Mesh(new THREE.RingGeometry(0.98, 1, 96), new THREE.MeshBasicMaterial({ color: "#d9cfc0", transparent: true, opacity: 0.35 }));
ringMark.rotation.x = -Math.PI / 2;
ringMark.position.y = 0.003;
scene.add(floor, ringMark);
const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 60);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.minDistance = 0.35;
orbit.maxDistance = 9;
orbit.maxPolarAngle = 1.62;

// ---------------------------------------------------------------- data
const MODELS = "models/realistic/";
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
interface Actor { human: Human; mixer: THREE.AnimationMixer; clips: Map<string, THREE.AnimationClip> }
const actors = {} as Record<Sex, Actor>;
const items = new Map<string, Promise<THREE.Object3D>>();
const item = (name: string) => {
  if (/^(broom|rake|scythe|hoe|hammer|rod|mug)$/.test(name)) return Promise.resolve(makeTool(name as Exclude<Tool, "axe" | "pickaxe">) as THREE.Object3D);
  let p = items.get(name);
  if (!p) { p = loader.loadAsync(`${MODELS}items/${name}.glb`).then((g) => { g.scene.traverse((o) => { o.castShadow = true; }); return g.scene; }); items.set(name, p); }
  return p;
};

/** Rækkefølgen er den, der er bestilt. `made` = lavet til de nye figurer; resten er spillets CC0-klip. */
const MOVES: Array<{ id: string; label: string; clip: string; once?: boolean; speed?: number; glow?: string;
  /** Klip, der afspilles én gang først (fx sætter sig, før figuren sidder). */ intro?: string;
  /** Redskab i hænderne i stedet for figurens våben; "" = tomme hænder. */ tool?: string;
  /** Det, der arbejdes på. */ prop?: "tree" | "rock" }> = [
  { id: "idle", label: "Står", clip: "Idle_Loop" },
  { id: "walk", label: "Går", clip: "Walk_Loop", speed: 1.4 },
  { id: "run", label: "Løber", clip: "Jog_Fwd_Loop", speed: 4 },
  { id: "jump", label: "Hopper", clip: "Human_Jump", once: true },
  { id: "kick", label: "Spark", clip: "Human_Kick", once: true },
  { id: "punch", label: "Knytnæveslag", clip: "Punch_Cross", once: true },
  { id: "slashA", label: "Våbenslag 1", clip: "Sword_Regular_A", once: true },
  { id: "slashB", label: "Våbenslag 2", clip: "Sword_Regular_B", once: true },
  { id: "slashC", label: "Våbenslag 3", clip: "Sword_Regular_C", once: true },
  { id: "stance", label: "Angrebspositur", clip: "Human_Stance" },
  { id: "death", label: "Dør", clip: "Death01", once: true },
  { id: "cheer", label: "Jubler", clip: "Human_Cheer", once: true },
  { id: "knock", label: "Væltes bagover", clip: "Human_Knockdown", once: true },
  { id: "ward", label: "Defensiv formular", clip: "Human_CastWard", once: true, glow: "#7fd0ff" },
  { id: "control", label: "Crowd control", clip: "Human_CastControl", once: true, glow: "#b888ff" },
  { id: "bow", label: "Skyder med bue", clip: "Human_Bow", once: true, tool: "2h_bow" },
  { id: "crossbow", label: "Skyder med armbrøst", clip: "Human_Crossbow", once: true, tool: "1h_crossbow" },
  { id: "whirl", label: "Hvirvelhug", clip: "Human_Whirl", once: true, tool: "2h_axe" },
  { id: "bash", label: "Skjoldslag", clip: "Human_ShieldBash", once: true },
  { id: "leap", label: "Springhug", clip: "Human_Leap", once: true, tool: "2h_axe" },
  { id: "attack", label: "Angrebsformular", clip: "Human_CastAttack", once: true, glow: "#ff9a45" },
  { id: "cast", label: "Cast time", clip: "Human_CastLoop", glow: "#ffe08a" },
  { id: "block", label: "Blokerer", clip: "Human_Block", once: true },
  { id: "sneak", label: "Sniger", clip: "Human_Sneak", speed: SNEAK_SPEED },
  { id: "sleep", label: "Sover", clip: "Human_Sleep", intro: "Human_LieDown", tool: "" },
  { id: "sit", label: "Sætter sig", clip: "Human_SitIdle", intro: "Human_SitDown", tool: "" },
  { id: "rise", label: "Rejser sig", clip: "Human_StandUp", once: true, tool: "" },
  { id: "use", label: "Bruger hånden", clip: "Human_Use", once: true, tool: "" },
  { id: "chop", label: "Fælder med økse", clip: "Human_Chop", tool: "felling_axe", prop: "tree" },
  { id: "mine", label: "Miner med hakke", clip: "Human_Mine", tool: "pickaxe", prop: "rock" },
  { id: "hoe", label: "Hakker jord", clip: "Human_Mine", tool: "hoe" },
  { id: "bench", label: "Sidder på bænk", clip: "Human_SitBench", tool: "" },
  { id: "sweep", label: "Fejer", clip: "Human_Sweep", tool: "broom" },
  { id: "scythe", label: "Høster med le", clip: "Human_Sweep", tool: "scythe" },
  { id: "rake", label: "River", clip: "Human_Rake", tool: "rake" },
  { id: "hammer", label: "Hamrer", clip: "Human_Hammer", tool: "hammer" },
  { id: "fish", label: "Fisker", clip: "Human_Fish", tool: "rod" },
  { id: "kneel", label: "Knæler", clip: "Human_Kneel", tool: "" },
  { id: "sow", label: "Sår", clip: "Human_Sow", tool: "" },
  { id: "play", label: "Spiller lut", clip: "Human_Play", tool: "" },
  { id: "dance", label: "Danser", clip: "Human_Dance", tool: "" },
  { id: "ringdance", label: "Danser i ring", clip: "Human_RingDance", tool: "" },
];
const OUTFITS: Record<string, { label: string; gear: Recipe["gear"] }> = {
  ingen: { label: "Kun lændeklæde", gear: {} },
  borger: { label: "Landsbyboer", gear: { chest: { style: "skjorte" }, legs: { style: "stofbukser" }, feet: { style: "sko" }, waist: { style: "laederbaelte" } } },
  stof: { label: "Stofklæder", gear: { head: { style: "haette" }, shoulders: { style: "skulderslag" }, chest: { style: "skjorte", color: "#6d7a5a" }, arms: { style: "stofbind" }, hands: { style: "stofhandsker" }, waist: { style: "skaerf" }, legs: { style: "stofbukser" }, feet: { style: "stofsko" } } },
  skytte: { label: "Skovløber", gear: { head: { style: "haette" }, chest: { style: "laedervest" }, legs: { style: "laederbukser" }, feet: { style: "laederstoevler" }, arms: { style: "laederbracers" }, hands: { style: "fingerloese" }, waist: { style: "taskebaelte" }, back: { style: "kappe" }, mainHand: { style: "knife" } } },
  barbar: { label: "Barbar", gear: { head: { style: "hornhjelm" }, shoulders: { style: "pelskrave" }, legs: { style: "laederbukser" }, feet: { style: "pelsstoevler" }, arms: { style: "laederbracers" }, waist: { style: "kampbaelte" }, mainHand: { style: "2h_axe" } } },
  soldat: { label: "Soldat", gear: { head: { style: "nasalhjelm" }, chest: { style: "ringbrynje" }, shoulders: { style: "laederskuldre" }, legs: { style: "ringbukser" }, feet: { style: "laederstoevler" }, arms: { style: "pladebracers" }, hands: { style: "laederhandsker" }, waist: { style: "laederbaelte" }, mainHand: { style: "1h_sword" }, offHand: { style: "round_shield" } } },
  ridder: { label: "Ridder", gear: { head: { style: "ridderhjelm" }, chest: { style: "pladebrynje" }, shoulders: { style: "pladeskuldre" }, legs: { style: "pladeben" }, feet: { style: "pladestoevler" }, arms: { style: "pladearme" }, hands: { style: "pladehandsker" }, waist: { style: "laederbaelte" }, back: { style: "heltekappe" }, mainHand: { style: "1h_sword" }, offHand: { style: "rectangle_shield" } } },
  magiker: { label: "Magiker", gear: { chest: { style: "kaabe" }, waist: { style: "skaerf" }, feet: { style: "laederstoevler" }, shoulders: { style: "skulderslag", color: "#2e3a63", trim: "#c2a25a" }, arms: { style: "stofbind" }, mainHand: { style: "2h_staff" } } },
};
const SLOT_LABEL: Record<Slot, string> = { head: "Hjelm", shoulders: "Skuldre", chest: "Brynje", arms: "Arme", hands: "Hænder", waist: "Bælte", legs: "Bukser", feet: "Støvler", back: "Ryg", mainHand: "Højre hånd", offHand: "Venstre hånd" };
const TWO_HANDED = /^2h_/;

let recipe: Recipe = defaultRecipe("male");
let tab = "krop", move = "idle", view = "hel", pace = 1, loopOnce = true;
let held: THREE.Object3D[] = [];
let guard: GripGuard | null = null;
let current: THREE.AnimationAction | null = null;
const KEY = "menneskelab";
const actor = () => actors[recipe.sex];

// ---------------------------------------------------------------- figuren
let buildMs = 0, turn = 0;
function rebuild() {
  const t0 = performance.now(), { human } = actor();
  for (const s of ["male", "female"] as const) actors[s].human.root.visible = s === recipe.sex;
  human.apply(recipe);
  buildMs = performance.now() - t0;
  const f = (n: number) => Math.round(n).toLocaleString("da-DK");
  $("facts").textContent = `${f(human.triangles)} trekanter · ${fullShape(recipe).height!.toFixed(2).replace(".", ",")} m · bygget på ${f(buildMs)} ms`;
  void arm();
  try { localStorage.setItem(KEY, JSON.stringify(recipe)); } catch { /* ikke tilladt her */ }
  if (tab === "udstyr") writeRecipe();
}
async function arm() {
  const mine = ++turn, { human } = actor(), { tool, prop } = MOVES.find((x) => x.id === move)!;
  // Ved træet og stenen ses figuren fra siden, så de ikke står i vejen.
  human.root.rotation.y = prop ? 1.15 : 0;
  for (const [k, o] of Object.entries(props)) { o.visible = k === prop; o.rotation.y = 1.15; }
  const want = tool !== undefined ? (tool ? [["mainHand", tool] as const] : []) : (["mainHand", "offHand"] as const).flatMap((h) => { const s = recipe.gear[h]?.style; return s && Object.hasOwn(WEAPONS[h], s) ? [[h, s] as const] : []; });
  const got = await Promise.all(want.map(([, s]) => item(s)));
  if (mine !== turn) return;
  for (const h of held) h.removeFromParent();
  held = want.map(([h, s], i) => holdItem(got[i]!.clone(), h, s, (n) => human.bone(n)));
  // Redskaberne har klip, der er lavet til dem.
  guard?.release();
  guard = tool === undefined && held.length ? new GripGuard(human.root, human.root, held.map((item, i) => ({ item, side: want[i]![0] === "mainHand" ? "r" : "l", strapped: want[i]![0] === "offHand" && /shield|spellbook/.test(want[i]![1]) })), (m) => m.userData.slot === "back" || /hair|hår/i.test(m.name)) : null;
}
/** Kun til laboratoriet: noget at hugge i. Målene passer til klippenes sving. */
const props = (() => {
  const mat = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true });
  const tree = new THREE.Group(), rock = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 2.6, 14), mat("#5d4a38"));
  trunk.position.set(0.34, 1.3, 1.02);
  tree.add(trunk);
  for (const [x, y, z, r] of [[0, 0.2, 1.28, 0.42], [0.4, 0.13, 1.35, 0.27], [-0.38, 0.1, 1.42, 0.24]] as const) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat("#77736c")); m.position.set(x, y, z); m.rotation.set(x * 5, z * 3, y * 7); m.scale.y = 0.85; rock.add(m); }
  for (const g of [tree, rock]) { g.visible = false; g.traverse((o) => { o.castShadow = o.receiveShadow = true; }); scene.add(g); }
  return { tree, rock };
})();
let intro = false;
function play(fade = 0.18, skip = false) {
  const m = MOVES.find((x) => x.id === move)!, { mixer, clips } = actor();
  let name = m.clip;
  if (m.id === "stance" && recipe.gear.mainHand) name = "Sword_Idle";
  if (m.id === "block" && recipe.gear.offHand && /shield/.test(recipe.gear.offHand.style)) name = "Shield_OneShot";
  else if (m.id === "block" && recipe.gear.mainHand) name = "Sword_Block";
  intro = !!m.intro && !skip;
  if (intro) name = m.intro!;
  const next = mixer.clipAction(clips.get(name)!);
  next.reset().setLoop(m.once || intro ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
  next.clampWhenFinished = true;
  next.setEffectiveWeight(1);
  if (current && current !== next) next.crossFadeFrom(current, fade, false);
  next.play();
  current = next;
}

/** Lys i hænderne under formularer. */
const glowTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d")!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "#fff"); r.addColorStop(0.25, "#fffa"); r.addColorStop(1, "#fff0"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const glows = [0, 1].map(() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); s.visible = false; scene.add(s); return s; });

// ---------------------------------------------------------------- betjening
const esc = (s: string) => s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
const GROUPS: Record<string, string[]> = { krop: ["krop"], ansigt: ["hoved", "øjne", "næse", "mund", "kæbe", "ører"] };
const TITLES: Record<string, string> = { krop: "Krop", hoved: "Hoved", øjne: "Øjne og bryn", næse: "Næse", mund: "Mund", kæbe: "Kæbe og hage", ører: "Ører" };
const slider = (id: string, label: string, min: number, max: number, v: number) => `<label class="s" for="${id}">${label}<output id="${id}-o">${fmt(v)}</output></label><input type="range" id="${id}" data-s="${id}" min="${min}" max="${max}" step="0.01" value="${v}">`;
const fmt = (v: number) => v.toLocaleString("da-DK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const swatches = (key: string, colors: readonly string[], now: string) => `<div class="row">${colors.map((c) => `<button class="sw" style="background:${c}" data-c="${key}" data-v="${c}" aria-label="${c}" aria-pressed="${c === now}"></button>`).join("")}<input type="color" data-ci="${key}" value="${now}" aria-label="Egen farve"></div>`;
const choices = (key: string, list: Record<string, string>, now: string) => `<div class="row">${Object.entries(list).map(([k, l]) => `<button data-p="${key}" data-v="${k}" aria-pressed="${k === now}">${l}</button>`).join("")}</div>`;

function panel() {
  const shape = fullShape(recipe);
  let h = "";
  if (GROUPS[tab]) h = GROUPS[tab]!.map((g) => `<h2>${TITLES[g]}</h2>${SHAPES.filter((d) => d.group === g && (d.id !== "bust" || recipe.sex === "female")).map((d) => slider(d.id, d.label, d.min, d.max, shape[d.id]!)).join("")}`).join("") + `<div class="row" style="margin-top:14px"><button id="reset">Nulstil skyderne</button></div>`;
  if (tab === "haar") h = `<h2>Hår</h2>${choices("hair", HAIRS, recipe.hair)}${/langt|hestehale|hanekam/.test(recipe.hair) ? slider("hairLength", "Hårets længde", -1, 1, recipe.hairLength) : ""}
<h2>Skæg</h2>${choices("beard", BEARDS, recipe.beard)}<h2>Hårfarve</h2>${swatches("hairColor", HAIR_COLORS, recipe.hairColor)}<h2>Hud</h2>${swatches("skin", SKINS, recipe.skin)}<h2>Øjne</h2>${swatches("eyes", EYE_COLORS, recipe.eyes)}
<h2>Detaljer</h2>${slider("lips2", "Læbernes farve", 0, 1, recipe.lips)}${slider("freckles", "Fregner", 0, 1, recipe.freckles)}${slider("age", "Alder", 0, 1, recipe.age)}<h2>Lændeklædets farve</h2>${swatches("cloth", ["#a58a62", "#8a6f4d", "#6e4b34", "#9b8f7a", "#7d2f2a", "#4d5540"], recipe.cloth)}`;
  if (tab === "udstyr") h = `<h2>Hele sæt</h2><div class="row">${Object.entries(OUTFITS).map(([k, o]) => `<button data-o="${k}">${o.label}</button>`).join("")}</div><h2>Felt for felt</h2>${SLOTS.map((s) => {
    const w = recipe.gear[s], hand = s === "mainHand" || s === "offHand";
    const list = hand ? Object.entries(WEAPONS[s]) : Object.entries(GEAR[s as GearSlot]).map(([k, x]) => [k, x.label] as const);
    const st = w && !hand ? GEAR[s as GearSlot][w.style] : undefined;
    return `<div class="slot"><label for="g-${s}">${SLOT_LABEL[s]}</label><select id="g-${s}" data-g="${s}"><option value="">Intet</option>${list.map(([k, l]) => `<option value="${k}"${w?.style === k ? " selected" : ""}>${l}</option>`).join("")}</select>${hand ? "" : `<input type="color" data-gc="${s}" value="${w?.color ?? st?.color ?? "#555555"}" aria-label="${SLOT_LABEL[s]}, farve"${st ? "" : " disabled"}><input type="color" data-gt="${s}" value="${w?.trim ?? st?.trim ?? "#555555"}" aria-label="${SLOT_LABEL[s]}, kantfarve"${st ? "" : " disabled"}>`}</div>`;
  }).join("")}<h2>Gem en person, du kan lide</h2><p>Kopiér opskriften, eller sæt en ind og indlæs den.</p><textarea id="recipe" aria-label="Opskrift" spellcheck="false"></textarea><div class="row"><button id="copy">Kopiér opskrift</button><button id="load">Indlæs opskrift</button></div><p id="msg" role="status"></p>`;
  if (tab === "anim") h = `<h2>Bevægelser</h2><div class="row">${MOVES.map((m) => `<button data-m="${m.id}" aria-pressed="${m.id === move}">${m.label}</button>`).join("")}</div><h2>Afspilning</h2>${slider("pace", "Hastighed", 0.1, 1.5, pace)}<label style="display:flex;gap:10px;align-items:center;min-height:42px"><input type="checkbox" id="again"${loopOnce ? " checked" : ""} style="width:20px;height:20px;accent-color:var(--key)">Gentag bevægelsen</label>`;
  $("panels").innerHTML = h;
  if (tab === "udstyr") writeRecipe();
  sync();
}
function writeRecipe() { const t = $("recipe") as HTMLTextAreaElement | null; if (t) t.value = JSON.stringify(recipe); }
function sync() {
  for (const b of document.querySelectorAll<HTMLElement>("[data-tab]")) b.setAttribute("aria-selected", String(b.dataset.tab === tab));
  for (const b of document.querySelectorAll<HTMLElement>("[data-sex]")) b.setAttribute("aria-pressed", String(b.dataset.sex === recipe.sex));
  for (const b of document.querySelectorAll<HTMLElement>("[data-view]")) b.setAttribute("aria-pressed", String(b.dataset.view === view));
  ($("seed") as HTMLInputElement).value = String(recipe.seed);
}
let pending = 0;
const later = () => { cancelAnimationFrame(pending); pending = requestAnimationFrame(rebuild); };
function frame() {
  const h = fullShape(recipe).height!, narrow = camera.aspect < 0.75 ? 0.75 / camera.aspect : 1;
  if (view === "ansigt") { orbit.target.set(0, h * 0.925, 0); camera.position.set(0.22, h * 0.94, 1.05 * narrow); }
  else { const z = (view === "bag" ? -1 : 1) * 4.1 * narrow; orbit.target.set(0, h * 0.5, 0); camera.position.set(z * 0.2, h * 0.62, z); }
  orbit.update();
}
function setSex(sex: Sex) {
  if (sex === recipe.sex) return;
  const from = actor();
  from.mixer.stopAllAction();
  current = null;
  recipe = { ...defaultRecipe(sex), gear: recipe.gear, skin: recipe.skin, seed: recipe.seed };
  rebuild(); play(0); panel(); frame();
}
document.addEventListener("click", async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("button");
  if (!b) return;
  const d = b.dataset;
  if (d.tab) { tab = d.tab; if (tab === "ansigt" || tab === "haar") view = "ansigt"; else if (view === "ansigt") view = "hel"; panel(); frame(); }
  else if (d.sex) setSex(d.sex as Sex);
  else if (d.view) { view = d.view; frame(); sync(); }
  else if (d.c) { Object.assign(recipe, { [d.c]: d.v }); rebuild(); panel(); }
  else if (d.p) { Object.assign(recipe, { [d.p]: d.v }); rebuild(); panel(); }
  else if (d.o) { recipe.gear = structuredClone(OUTFITS[d.o]!.gear); rebuild(); panel(); if (move === "stance" || move === "block") play(); }
  else if (d.m) { move = d.m; play(); void arm(); for (const x of document.querySelectorAll<HTMLElement>("[data-m]")) x.setAttribute("aria-pressed", String(x.dataset.m === move)); }
  else if (b.id === "next") newPerson(1 + Math.floor(Math.random() * 99999));
  else if (b.id === "reset") { const ids = new Set(SHAPES.filter((s) => GROUPS[tab]!.includes(s.group)).map((s) => s.id)); recipe.shape = Object.fromEntries(Object.entries(recipe.shape).filter(([k]) => !ids.has(k))); rebuild(); panel(); }
  else if (b.id === "copy") {
    const t = $("recipe") as HTMLTextAreaElement;
    t.value = JSON.stringify(recipe);
    try { await navigator.clipboard.writeText(t.value); $("msg").textContent = "Opskriften er kopieret."; } catch { t.select(); $("msg").textContent = "Teksten er markeret. Tryk Ctrl+C."; }
  } else if (b.id === "load") {
    try { useRecipe(parseRecipe(($("recipe") as HTMLTextAreaElement).value)); $("msg").textContent = "Personen er indlæst."; }
    catch (err) { $("msg").textContent = err instanceof SyntaxError ? "Teksten er ikke gyldig JSON. Kopiér hele opskriften, og prøv igen." : (err as Error).message; }
  }
});
function useRecipe(r: Recipe) { const other = r.sex !== recipe.sex; if (other) { actor().mixer.stopAllAction(); current = null; } recipe = r; rebuild(); if (other) play(0); panel(); frame(); }
const newPerson = (seed: number) => useRecipe(randomRecipe(recipe.sex, seed, recipe.gear));
document.addEventListener("input", (e) => {
  const t = e.target as HTMLInputElement, d = t.dataset;
  if (d.s) {
    const v = +t.value;
    $(`${d.s}-o`).textContent = fmt(v);
    if (d.s === "pace") { pace = v; return; }
    if (d.s === "lips2") recipe.lips = v;
    else if (d.s === "freckles" || d.s === "age" || d.s === "hairLength") recipe[d.s] = v;
    else recipe.shape[d.s] = v;
    later();
  } else if (d.ci) { Object.assign(recipe, { [d.ci]: t.value }); later(); }
  else if (d.gc) { recipe.gear[d.gc as Slot]!.color = t.value; later(); }
  else if (d.gt) { recipe.gear[d.gt as Slot]!.trim = t.value; later(); }
});
document.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.dataset.g) {
    const s = t.dataset.g as Slot;
    if (t.value) recipe.gear[s] = { style: t.value }; else delete recipe.gear[s];
    // Et tohåndsvåben kræver begge hænder.
    if (s === "mainHand" && TWO_HANDED.test(t.value)) delete recipe.gear.offHand;
    if (s === "offHand" && t.value && TWO_HANDED.test(recipe.gear.mainHand?.style ?? "")) delete recipe.gear.mainHand;
    rebuild(); panel(); $(`g-${s}`).focus();
    if (move === "stance" || move === "block") play();
  } else if (t.id === "seed") newPerson(Math.max(1, Math.round(+t.value) || 1));
  else if (t.id === "again") loopOnce = t.checked;
});

const size = () => {
  const { clientWidth: w, clientHeight: h } = stage;
  if (!w || !h) return;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
};
new ResizeObserver(() => { size(); }).observe(stage);

// ---------------------------------------------------------------- start
const clock = { last: 0, rest: 0 };
const tmp = new THREE.Vector3();
function tick(dt: number) {
  const a = actor(), m = MOVES.find((x) => x.id === move)!;
  guard?.release();
  a.mixer.update(dt * pace);
  a.human.update(dt * pace, m.speed ?? 0);
  guard?.update(dt);
  if (intro && current && !current.isRunning()) play(0.3, true);
  if (m.once && current && !current.isRunning()) { clock.rest += dt; if (loopOnce && clock.rest > 0.9) { clock.rest = 0; play(0.25); } } else clock.rest = 0;
  glows.forEach((g, i) => {
    g.visible = !!m.glow;
    if (!m.glow || !current) return;
    a.human.root.updateMatrixWorld(true);
    a.human.bone(i ? "middle_01_l" : "middle_01_r").getWorldPosition(g.position);
    a.human.bone(i ? "hand_l" : "hand_r").getWorldPosition(tmp);
    const k = current.time / current.getClip().duration, s = m.once ? Math.sin(Math.min(1, k * 1.1) * Math.PI) : 0.7 + 0.3 * Math.sin(current.time * 9 + i * 2);
    (g.material as THREE.SpriteMaterial).color.set(m.glow).multiplyScalar(0.9);
    g.scale.setScalar(0.05 + 0.26 * s);
  });
}
async function start() {
  const [male, female, lib] = await Promise.all([loader.loadAsync(`${MODELS}humans/male.glb`), loader.loadAsync(`${MODELS}humans/female.glb`), loader.loadAsync(`${MODELS}animations.glb`)]);
  const clips = new Map(lib.animations.map((c) => [c.name, c]));
  const maleBase = new HumanBase(male, "male");
  const fist = new Map(clips.get("Punch_Jab")!.tracks.filter((t) => t.name.endsWith(".quaternion")).map((t) => [t.name.replace(".quaternion", ""), new THREE.Quaternion().fromArray(t.values)]));
  for (const c of makeClips(maleBase, fist)) clips.set(c.name, c);
  clips.set("Human_Jump", chain("Human_Jump", [[clips.get("Jump_Start")!, 0, 1.3], [clips.get("Jump_Loop")!, 0, 0.12], [clips.get("Jump_Land")!, 0, 1.2]]));
  clips.set("Human_Knockdown", chain("Human_Knockdown", [[clips.get("Human_Knockback")!, 0, 1.5], [clips.get("Human_GetUp")!, 0, 1.65]]));
  for (const [sex, base] of [["male", maleBase], ["female", new HumanBase(female, "female")]] as const) {
    const human = new Human(base);
    scene.add(human.root);
    actors[sex] = { human, mixer: new THREE.AnimationMixer(human.rig), clips };
  }
  try { const saved = localStorage.getItem(KEY); if (saved) recipe = parseRecipe(saved); } catch { /* begynd forfra */ }
  size(); rebuild(); play(0); panel(); frame();
  $("wait").remove();
  renderer.setAnimationLoop((t) => {
    const dt = Math.min(0.05, (t - clock.last) / 1000);
    clock.last = t;
    if (!lab.freeze) tick(dt);
    orbit.update();
    renderer.render(scene, camera);
  });
}
/** Til afprøvning i konsollen. */
const lab = {
  freeze: false, actors, camera, orbit, scene, renderer, OUTFITS, MOVES,
  get recipe() { return recipe; }, set: useRecipe, tick,
  start(id: string) { move = id; play(); return arm(); },
  /** Et stillbillede: bevægelse, tidspunkt og synsvinkel. */
  still(id: string, time: number, cam?: number[]) {
    lab.freeze = true; move = id; current?.stop(); current = null; play(0, time >= 0); time = Math.abs(time); current!.time = time; tick(1e-6);
    if (cam) { orbit.target.set(cam[3]!, cam[4]!, cam[5]!); camera.position.set(cam[0]!, cam[1]!, cam[2]!); orbit.update(); }
    renderer.render(scene, camera);
  },
  /** Kontaktark: mange stillbilleder side om side oven på siden. r = ændring af opskriften, m/t = bevægelse og tid, c = kamera og mål. */
  async sheet(cells: Array<{ n?: string; r?: Partial<Recipe>; m?: string; t?: number; c?: number[] }>, cols = 5, w = 290, h = 430) {
    document.getElementById("ark")?.remove();
    const c = document.createElement("canvas"), g = c.getContext("2d")!;
    c.id = "ark"; c.width = cols * w; c.height = Math.ceil(cells.length / cols) * h;
    c.style.cssText = "position:fixed;left:0;top:0;z-index:9";
    g.font = "15px sans-serif"; g.fillStyle = "#fff";
    for (const [i, x] of cells.entries()) {
      if (x.r) { useRecipe({ ...recipe, ...structuredClone(x.r) }); await new Promise((r) => setTimeout(r, 250)); }
      renderer.setPixelRatio(1); renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
      if (x.m && x.m !== move) { move = x.m; await arm(); }
      lab.still(x.m ?? "idle", x.t ?? 0, x.c ?? [1.1, 1.15, 4.6, 0, 0.93, 0]);
      g.drawImage(renderer.domElement, (i % cols) * w, Math.floor(i / cols) * h, w, h);
      g.fillText(x.n ?? "", (i % cols) * w + 6, Math.floor(i / cols) * h + 18);
    }
    document.body.append(c);
  },
};
(window as unknown as { lab: typeof lab }).lab = lab;
start().catch((e: unknown) => { $("wait").textContent = "Figurerne kunne ikke hentes. Genindlæs siden."; console.error(e); });
