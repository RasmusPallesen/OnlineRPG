import { useEffect, useState } from "react";
import {
  ABILITIES, BENCH, BREW_MAP, CRAFTS, EFFECTS, FORMULA_MODS, GEM, HERB_WAY, ITEMS, MATERIALS, SILVER, MATERIAL_IDS, QUALITY_NAMES, RARE, RARE_IDS, ROUTINE_AFTER, ROUTINE_MAX, RUNE_POWERS, RUNE_WHATS, RUNE_WHENS, SALVAGE, SMITH_AHEAD,
  STUFF, baseInfo, benchCost, benchKey, benchRecipes, benchTask, canRoutine, craftLevel, emptyCraft, formulaEffect, formulaSlots, isGem, itemTitle, knownPath, missingMaterial, pathCost, placeNote, runeText,
  spiceNote, statsOf, tonicStats, workshopOf,
  type BenchBase, type BenchCraft, type BenchPicture, type BenchRecipe, type CraftAction, type CraftId, type CraftProgress, type FormulaMod, type Gem, type InventoryData, type MaterialId, type Pouch, type RareId, type RunePower, type RuneWhat, type RuneWhen, type Stuff, type WorkSnapshot,
} from "@onlinerpg/shared";
import { Coins } from "./Coins";
import type { Game } from "../game";
import { LevelBar, Mark, Material, Materials, Meter, lessonHint, lower, useReady } from "./Crafts";
import { statLine } from "./statLine";
import { useUiState } from "./store";
import { myAbilities } from "./lineInfo";

const NONE = emptyCraft();
const colorOf = (id: string): string => (MATERIALS as Record<string, { color: string }>)[id]?.color ?? "#8a7a60";

/** Fagets vindue: opskrifterne, det, man har valgt, og det, mesteren sælger. */
export function Workshop({ craft, game }: { craft: BenchCraft; game: Game }) {
  const p = useUiState((s) => s.skills?.crafts?.[craft]) ?? NONE;
  const inventory = useUiState((s) => s.inventory);
  const pouch = inventory?.pouch ?? {};
  return (
    <>
      <LevelBar craft={craft} p={p} />
      {craft === "alchemy" ? <Kettle p={p} pouch={pouch} game={game} /> : <Recipes craft={craft} p={p} pouch={pouch} inventory={inventory} game={game} />}
      <h4 className="spell-section">Materialepung</h4>
      <Materials pouch={pouch} />
      <Shop craft={craft} game={game} />
      <Salvage inventory={inventory} game={game} />
    </>
  );
}

/** Det, mesteren sælger. Resten finder man selv. */
export function Shop({ craft, game }: { craft: CraftId; game: Game }) {
  const copper = useUiState((s) => s.inventory?.copper ?? 0);
  const goods = MATERIAL_IDS.filter((id) => MATERIALS[id].price && MATERIALS[id].seller === craft);
  // Ved et lejrbål er der ingen at købe af.
  const fire = useUiState((s) => !!s.campfire);
  if (goods.length === 0 || fire) return null;
  return (
    <div className="craft-buttons buy">
      <span className="muted">Til salg:</span>
      {goods.map((id) => (
        <button key={id} type="button" className="craft-button" disabled={copper < MATERIALS[id].price! * SILVER} data-tip={`${MATERIALS[id].text}\nHold Shift for 5.`} onClick={(e) => game.craftAction({ op: "buy", material: id, n: e.shiftKey ? 5 : 1 })}>
          {MATERIALS[id].name} · <Coins copper={MATERIALS[id].price! * SILVER} />
        </button>
      ))}
      <span className="muted">Du har <Coins copper={copper} /></span>
    </div>
  );
}

/** Skind, horn og andet i tasken, som fagene kan bruge. */
function Salvage({ inventory, game }: { inventory: InventoryData | null; game: Game }) {
  const scrap = (inventory?.bag ?? []).flatMap((s, i) => (s && SALVAGE[s.id] ? [{ s, i }] : []));
  if (scrap.length === 0) return null;
  return (
    <>
      <h4 className="spell-section" data-tip="Bytte fra tasken bliver til materialer. Hele stakken skilles ad, og det kan ikke gøres om.">
        Skil ad
      </h4>
      <div className="craft-buttons">
        {scrap.map(({ s, i }) => (
          <button
            key={i}
            type="button"
            className="craft-button"
            data-tip={`Giver ${Object.entries(SALVAGE[s.id]!).map(([id, n]) => `${n! * s.n} ${lower(MATERIALS[id as MaterialId].name)}`).join(" og ")}.`}
            onClick={() => {
              const wanted = game.questWants(s.id);
              if (!wanted || window.confirm(`Du har en quest, der skal bruge ${lower(ITEMS[s.id]!.name)}. Skil dem ad alligevel?`)) game.craftAction({ op: "salvage", i });
            }}
          >
            {s.n > 1 ? `${s.n} × ` : ""}
            {ITEMS[s.id]!.name}
          </button>
        ))}
      </div>
    </>
  );
}

function Cost({ cost, pouch }: { cost: Pouch; pouch: Pouch }) {
  return (
    <div className="materials">
      {MATERIAL_IDS.filter((id) => cost[id]).map((id) => (
        <Material key={id} id={id} n={pouch[id] ?? 0} need={cost[id]} />
      ))}
    </div>
  );
}

/** Vælg et sjældent grundstof at lægge i. */
export function RarePicker({ pouch, rare, onPick, only }: { pouch: Pouch; rare: RareId | null; onPick: (r: RareId | null) => void; only?: RareId[] }) {
  const own = RARE_IDS.filter((id) => pouch[id] && (!only || only.includes(id)));
  if (own.length === 0) return null;
  return (
    <div className="craft-tabs rare-row">
      <button type="button" className={rare ? "" : "on"} onClick={() => onPick(null)}>
        Intet sjældent
      </button>
      {own.map((id) => (
        <button key={id} type="button" className={rare === id ? "on" : ""} data-tip={`${MATERIALS[id].text}\n${RARE[id].trait}. Går aldrig tabt, hvis arbejdet mislykkes.`} onClick={() => onPick(id)}>
          <i className="dot" style={{ background: MATERIALS[id].color }} /> {MATERIALS[id].name}
        </button>
      ))}
    </div>
  );
}

function RoutineRow({ p, k, missing, onGo }: { p: CraftProgress; k: string; missing: boolean; onGo: (n: number) => void }) {
  const [count, setCount] = useState(5);
  if (!canRoutine(p, k)) return <div className="muted">Efter {ROUTINE_AFTER} gange kan du gøre det på rutinen.</div>;
  return (
    <div className="craft-buttons">
      <input type="number" min={1} max={ROUTINE_MAX} value={count} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setCount(Math.min(ROUTINE_MAX, Math.max(1, Number(e.target.value) || 1)))} />
      <button type="button" className="craft-button" disabled={missing} data-tip="Laver flere i træk uden greb, et trin under din bedste kvalitet. Det lærer næsten intet." onClick={() => onGo(count)}>
        Lav på rutinen
      </button>
    </div>
  );
}

const TASK_NAME: Record<BenchCraft, string> = { tailoring: "Sy", woodworking: "Skær", jewelcrafting: "Begynd", alchemy: "Bryg", cooking: "Lav mad", runecraft: "Skriv" };

function Recipes({ craft, p, pouch, inventory, game }: { craft: BenchCraft; p: CraftProgress; pouch: Pouch; inventory: InventoryData | null; game: Game }) {
  const recipes = benchRecipes(craft);
  const [id, setId] = useState(recipes[0]!.id);
  const recipe: BenchRecipe = recipes.find((r) => r.id === id) ?? recipes[0]!;
  const [picked, setPicked] = useState<BenchBase | null>(null);
  const base: BenchBase | null = recipe.bases.length === 0 ? null : picked && (recipe.bases as readonly BenchBase[]).includes(picked) ? picked : recipe.bases[0]!;
  const [rare, setRare] = useState<RareId | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [when, setWhen] = useState<RuneWhen>("hit");
  const [what, setWhat] = useState<RuneWhat>("ember");
  const [power, setPower] = useState<RunePower>(1);
  const [ability, setAbility] = useState<string | null>(null);
  const [mod, setMod] = useState<FormulaMod>("light");
  const level = craftLevel(p.xp);
  const more = recipe.target === "rune" ? Math.max(RUNE_WHENS[when].level, RUNE_WHATS[what].level, [1, 5, 10][power - 1]!) : recipe.target === "formula" ? FORMULA_MODS[mod].level : 0;
  const task = benchTask(recipe, base, more);
  const takesRare = recipe.target === "rune" ? power === 3 : !recipe.target && craft !== "cooking" && !recipe.material && recipe.id !== "firewood";
  const held = takesRare && rare && pouch[rare] ? rare : null;
  const cost = benchCost(recipe, base, held);
  const missing = missingMaterial(pouch, cost);
  const needs = task - SMITH_AHEAD;
  const gear = (inventory?.bag ?? []).flatMap((s, i) => (s && ITEMS[s.id]?.kind === "equipment" && !ITEMS[s.id]!.burn && !(recipe.target === "gem" && s.made?.gem) ? [{ s, i }] : []));
  const onto = gear.find((g) => g.i === target)?.i ?? null;
  const lacksTarget = recipe.target === "formula" ? !ability : !!recipe.target && onto === null;
  const key = benchKey(recipe.id, base);
  const begin = () =>
    game.craftAction({
      op: "begin", craft, recipe: recipe.id, ...(base ? { base } : {}), ...(held ? { rare: held } : {}), ...(onto !== null && recipe.target ? { target: onto } : {}),
      ...(recipe.target === "rune" ? { rune: { when, what, power } } : {}), ...(recipe.target === "formula" ? { ability: ability!, mod } : {}),
    });
  const def = recipe.item ? ITEMS[recipe.item] : undefined;
  const plenty = recipe.count > 1 ? `${recipe.count} × ` : "";
  return (
    <div className="smithy">
      <div className="recipes">
        {recipes.map((r) => {
          const b = r.bases.length === 0 ? null : base && (r.bases as readonly BenchBase[]).includes(base) ? base : r.bases[0]!;
          const t = benchTask(r, b);
          const locked = t > level + SMITH_AHEAD;
          const hint = r.target ? null : lessonHint(p, benchKey(r.id, b), t);
          return (
            <button key={r.id} type="button" className={`${r.id === recipe.id ? "on" : ""} ${locked ? "locked" : ""}`} onClick={() => setId(r.id)}>
              <span>{r.name}</span>
              <span className={hint?.text === "nyt" ? "lesson-new" : "muted"}>{locked ? `kræver ${t - SMITH_AHEAD}` : hint?.text}</span>
            </button>
          );
        })}
      </div>
      <div className="recipe">
        {recipe.bases.length > 1 && (
          <div className="craft-tabs wrap">
            {(recipe.bases as readonly BenchBase[]).map((b) => (
              <button key={b} type="button" className={b === base ? "on" : ""} data-tip={`${baseInfo(b).trait}${isGem(b) ? "" : `\nDu har ${pouch[b] ?? 0}`}`} onClick={() => setPicked(b)}>
                {baseInfo(b).name}
              </button>
            ))}
          </div>
        )}
        <strong>
          {plenty}
          {recipe.name}
          {base && !recipe.target ? ` af ${baseInfo(base).name}` : ""}
        </strong>
        {def && <ItemFacts def={def.id} base={base} rare={held} />}
        {recipe.text && <div className="muted">{recipe.text}</div>}
        {craft === "cooking" && <SpiceHint p={p} dish={recipe.id} />}
        {recipe.target === "gem" && base && <div className="stat-line">{baseInfo(base).trait}. Tallene følger genstandens niveau og slibningen.</div>}
        {recipe.target === "rune" && (
          <>
            <Words label="Når" ids={Object.keys(RUNE_WHENS) as RuneWhen[]} on={when} pick={setWhen} name={(k) => RUNE_WHENS[k].name.replace(/^når /, "")} level={(k) => RUNE_WHENS[k].level} mine={level} />
            <Words label="Så" ids={Object.keys(RUNE_WHATS) as RuneWhat[]} on={what} pick={setWhat} name={(k) => RUNE_WHATS[k].name} tip={(k) => RUNE_WHATS[k].text} level={(k) => RUNE_WHATS[k].level} mine={level} />
            <Words label="Hvor" ids={["1", "2", "3"]} on={String(power)} pick={(k) => setPower(Number(k) as RunePower)} name={(k) => RUNE_POWERS[Number(k) - 1] || "stille"} tip={(k) => (k === "3" ? "Kræver et sjældent grundstof." : "")} level={(k) => [1, 5, 10][Number(k) - 1]!} mine={level} />
            <div className="stat-line">{runeText({ when, what, power })}</div>
          </>
        )}
        {recipe.target === "formula" && <FormulaPick p={p} ability={ability} setAbility={setAbility} mod={mod} setMod={setMod} level={level} game={game} />}
        {(recipe.target === "gem" || recipe.target === "rune") && (
          <div className="targets">
            {gear.length === 0 && <div className="requirement-bad">Læg det udstyr, du vil arbejde på, i tasken.</div>}
            {gear.map(({ s, i }) => (
              <button key={i} type="button" className={`craft-button ${onto === i ? "on" : ""}`} data-tip={s.made?.rune && recipe.target === "rune" ? `Den gamle rune forsvinder:\n${runeText(s.made.rune)}` : undefined} onClick={() => setTarget(i)}>
                {itemTitle(s.id, s.made)}
              </button>
            ))}
          </div>
        )}
        {takesRare && <RarePicker pouch={pouch} rare={held} onPick={setRare} />}
        {held && <div className="stat-line">{RARE[held].trait}</div>}
        <Cost cost={cost} pouch={pouch} />
        <div className="craft-buttons">
          <button type="button" className="craft-button" disabled={needs > level || !!missing || lacksTarget || (recipe.target === "rune" && power === 3 && !held)} onClick={begin}>
            {needs > level ? `Kræver ${lower(CRAFTS[craft].name)} ${needs}` : missing ? `Mangler ${lower(MATERIALS[missing].name)}` : lacksTarget ? (recipe.target === "formula" ? "Vælg en evne" : "Vælg et stykke udstyr") : TASK_NAME[craft]}
          </button>
        </div>
        {!recipe.target && <RoutineRow p={p} k={key} missing={!!missing} onGo={(n) => game.craftAction({ op: "routine", craft, recipe: recipe.id, ...(base ? { base } : {}), n })} />}
      </div>
    </div>
  );
}

function ItemFacts({ def: id, base, rare }: { def: string; base: BenchBase | null; rare: RareId | null }) {
  const def = ITEMS[id]!;
  if (def.tonic) return <TonicFacts id={id} />;
  if (def.kind === "bag") return <div className="stat-line">{def.bagSlots} pladser</div>;
  if (def.kind !== "equipment") return null;
  const metal = base && Object.hasOwn(STUFF, base) ? (base as Stuff) : undefined;
  return (
    <>
      <div className="stat-line">{statLine(statsOf(id, { q: 1, by: "", ...(metal ? { metal } : {}), ...(rare ? { rare } : {}) }))}</div>
      <div className="muted">
        Tallene er for god kvalitet.{metal ? ` ${STUFF[metal].trait}.` : ""} Kan bruges fra niveau {def.level}
      </div>
    </>
  );
}

function TonicFacts({ id }: { id: string }) {
  const { tonic } = ITEMS[id]!;
  if (!tonic) return null;
  return (
    <div className="stat-line">
      {statLine(tonicStats(id, 1))} i {tonic.minutes} min.{tonic.luck ? " Mere bytte til fagene." : ""}
    </div>
  );
}

function SpiceHint({ p, dish }: { p: CraftProgress; dish: string }) {
  const known = p.notes.find((n) => n.startsWith(`${spiceNote(dish)}:`))?.split(":").at(-1);
  return known ? <div className="stat-line">Smager bedst med {lower(MATERIALS[known as MaterialId].name)}.</div> : <div className="muted">Du ved endnu ikke, hvad den smager bedst med.</div>;
}

function Words<K extends string>({ label, ids, on, pick, name, tip, level, mine }: { label: string; ids: K[]; on: K; pick: (k: K) => void; name: (k: K) => string; tip?: (k: K) => string; level: (k: K) => number; mine: number }) {
  return (
    <div className="rune-words">
      <span className="muted">{label}</span>
      {ids.map((k) => (
        <button key={k} type="button" className={`craft-button ${k === on ? "on" : ""}`} disabled={level(k) > mine + SMITH_AHEAD} data-tip={`${tip?.(k) ? `${tip(k)}\n` : ""}Sværhed ${level(k)}`} onClick={() => pick(k)}>
          {name(k)}
        </button>
      ))}
    </div>
  );
}

function FormulaPick({ ability, setAbility, mod, setMod, level, game }: { p: CraftProgress; ability: string | null; setAbility: (a: string) => void; mod: FormulaMod; setMod: (m: FormulaMod) => void; level: number; game: Game }) {
  const self = useUiState((s) => s.self);
  const skills = useUiState((s) => s.skills);
  const formulas = skills?.formulas ?? {};
  if (!self) return null;
  const abilities = myAbilities({ self, skills, trial: null }).filter((a) => ABILITIES[a].kind !== "buff" || ABILITIES[a].cost > 0);
  const written = Object.entries(formulas);
  return (
    <>
      <div className="muted">
        Du kan holde styr på {formulaSlots(level)} omskrevne evner ({written.length} i brug).
      </div>
      {written.map(([id, f]) => (
        <div key={id} className="formula">
          <span>
            {ABILITIES[id as keyof typeof ABILITIES].name}: {lower(FORMULA_MODS[f.mod].name)} <span className={`quality-text quality-${f.q}`}>{lower(QUALITY_NAMES[f.q])}</span>
          </span>
          <button type="button" className="craft-button" onClick={() => window.confirm("Glem omskrivningen? Evnen bliver, som den var.") && game.craftAction({ op: "forget", ability: id })}>
            Glem
          </button>
        </div>
      ))}
      <div className="targets">
        {abilities.map((a) => (
          <button key={a} type="button" className={`craft-button ${a === ability ? "on" : ""}`} disabled={mod === "swift" && !ABILITIES[a].cast} onClick={() => setAbility(a)}>
            {ABILITIES[a].name}
          </button>
        ))}
      </div>
      <Words label="Gør den" ids={Object.keys(FORMULA_MODS) as FormulaMod[]} on={mod} pick={setMod} name={(k) => lower(FORMULA_MODS[k].name)} tip={(k) => FORMULA_MODS[k].text} level={(k) => FORMULA_MODS[k].level} mine={level} />
      <div className="stat-line">{FORMULA_MODS[mod].text}</div>
      <div className="muted">Jo bedre skrevet, jo mindre er ulempen. Pris i fin kvalitet: {Math.round(formulaEffect({ mod, q: 2, wild: 0 }).cost * 100)} %.</div>
    </>
  );
}

/** Kedlen har ingen opskrifter, kun de steder, man selv har fundet. */
function Kettle({ p, pouch, game }: { p: CraftProgress; pouch: Pouch; game: Game }) {
  const [rare, setRare] = useState(false);
  const known = EFFECTS.filter((e) => p.notes.includes(placeNote(e.id)));
  return (
    <>
      <div className="muted">Sæt kedlen over. Hver urt fører bryggen sin egen vej, og ude i tågen ligger virkningerne. Ingen kan sige dig hvor, og i en anden verden ligger de anderledes.</div>
      <div className="craft-buttons">
        <button type="button" className="craft-button" onClick={() => game.craftAction({ op: "begin", craft: "alchemy", recipe: "brew", ...(rare && pouch.elf_tear ? { rare: "elf_tear" } : {}) })}>
          Begynd på en bryg
        </button>
        {!!pouch.elf_tear && (
          <label data-tip="En alvetåre samler bryggen, så den rammer renere.">
            <input type="checkbox" checked={rare} onChange={(e) => setRare(e.target.checked)} /> med en alvetåre
          </label>
        )}
      </div>
      <h4 className="spell-section">Det, du har fundet</h4>
      {known.length === 0 && <div className="muted">Intet endnu. Den første bryg er altid et skud i tågen.</div>}
      {known.map((e) => {
        const path = knownPath(p, e.id);
        const cost = path ? pathCost(path) : {};
        return (
          <div key={e.id} className="note">
            <strong>{e.name}</strong> <span className={`quality-text quality-${p.best[e.id] ?? "none"}`}>{p.best[e.id] !== undefined ? lower(QUALITY_NAMES[p.best[e.id]!]) : ""}</span>
            {e.item && ITEMS[e.item]?.tonic && <TonicFacts id={e.item} />}
            {e.item && !ITEMS[e.item]?.tonic && <div className="muted">{ITEMS[e.item]!.description}</div>}
            {path && <Cost cost={cost} pouch={pouch} />}
            {path && <RoutineRow p={p} k={e.id} missing={!!missingMaterial(pouch, cost)} onGo={(n) => game.craftAction({ op: "routine", craft: "alchemy", recipe: e.id, n })} />}
          </div>
        );
      })}
    </>
  );
}

// --- Arbejdet, mens det står på ---

export function Bench({ work, game }: { work: WorkSnapshot; game: Game }) {
  const bench = work.bench!;
  const ready = useReady();
  const [tool, setTool] = useState<string | null>(null);
  const aimed = bench.acts.filter((a) => a.aim);
  const aim = aimed.find((a) => a.id === tool)?.id ?? aimed[0]?.id ?? null;
  const act = (id: string, at?: [number, number]) => {
    if (ready) game.craftAction({ op: "act", act: id, ...(at ? { aim: at } : {}) });
  };
  const pouch = useUiState((s) => s.inventory?.pouch) ?? {};
  return (
    <>
      <Picture picture={bench.picture} aim={aim} onAim={(at) => aim && act(aim, at)} />
      {bench.meters.map((m) => (
        <Meter key={m.label} label={m.label} value={m.value} tone={m.tone} tip={m.tip}>
          {m.window && <div className="meter-window" style={{ left: `${m.window[0]}%`, width: `${m.window[1] - m.window[0]}%` }} />}
          {m.marks?.map((at) => <Mark key={at} at={at} />)}
        </Meter>
      ))}
      <div className="work-log">
        {work.log.map((line, i) => (
          <div key={i} className={i === work.log.length - 1 ? "" : "muted"}>
            {line}
          </div>
        ))}
        {bench.sign && <div className="work-sign">{bench.sign}</div>}
        {bench.lesson && !work.result && <div className="work-sign">{bench.lesson}</div>}
      </div>
      {!work.result && (
        <div className="acts">
          {bench.acts.map((a) => {
            const lacking = a.cost ? missingMaterial(pouch, a.cost) : null;
            return (
              <button
                key={a.id}
                type="button"
                className={a.aim && a.id === aim ? "on" : ""}
                disabled={!ready || !!lacking}
                onClick={(e) => {
                  e.currentTarget.blur();
                  if (a.aim) setTool(a.id);
                  else act(a.id);
                }}
              >
                <strong>
                  {a.name}
                  {a.cost && <span className="muted"> ({Object.entries(a.cost).map(([id, n]) => `${n} ${lower(MATERIALS[id as MaterialId].name)}, har ${pouch[id as MaterialId] ?? 0}`).join(", ")})</span>}
                </strong>
                <span className="muted">{a.text}</span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

function Picture({ picture, aim, onAim }: { picture: BenchPicture; aim: string | null; onAim: (at: [number, number]) => void }) {
  switch (picture.kind) {
    case "hide":
      return <Hide picture={picture} aim={aim} onAim={onAim} />;
    case "wood":
      return <Wood picture={picture} />;
    case "gem":
      return <Stone picture={picture} />;
    case "map":
      return <BrewMap picture={picture} />;
    case "pot":
      return <Pot picture={picture} />;
    case "rune":
      return <RuneGlyph picture={picture} />;
  }
}
type Pic<K extends BenchPicture["kind"]> = Extract<BenchPicture, { kind: K }>;

const HIDE_TIP: Record<string, string> = { "#": "Et hul", ".": "Ikke undersøgt", o: "Jævnt", "*": "Fint", "-": "Tyndt", x: "Klippet ud" };
function Hide({ picture: { w, h, cells, piece, stuff }, aim, onAim }: { picture: Pic<"hide">; aim: string | null; onAim: (at: [number, number]) => void }) {
  const [over, setOver] = useState<[number, number] | null>(null);
  const shadow = new Set(over && piece && aim === "cut" ? piece.map(([x, y]) => `${x + over[0]},${y + over[1]}`) : over && aim ? [`${over[0]},${over[1]}`] : []);
  const outside = !!over && aim === "cut" && !!piece?.some(([x, y]) => x + over[0] >= w || y + over[1] >= h || "#x".includes(cells[(y + over[1]) * w + x + over[0]]!));
  return (
    <div className="hide" style={{ gridTemplateColumns: `repeat(${w}, 1fr)`, "--stuff": colorOf(stuff) } as React.CSSProperties} onMouseLeave={() => setOver(null)}>
      {[...cells].map((c, i) => {
        const at: [number, number] = [i % w, Math.floor(i / w)];
        return (
          <button
            key={i}
            type="button"
            title={HIDE_TIP[c]}
            className={`cell cell-${{ "#": "hole", ".": "unknown", o: "even", "*": "fine", "-": "thin", x: "cut" }[c]} ${shadow.has(`${at[0]},${at[1]}`) ? (outside ? "bad" : "aim") : ""}`}
            onMouseEnter={() => setOver(at)}
            onClick={(e) => {
              e.currentTarget.blur();
              onAim(at);
            }}
          />
        );
      })}
    </div>
  );
}

/** Emnet set fra siden: hvert stykke har årer, der løber op eller ned, eller en knast. Store bogstaver er set efter. */
function Wood({ picture: { grain, at, cuts, stuff } }: { picture: Pic<"wood"> }) {
  const [W, H] = [440, 96];
  const w = W / grain.length;
  return (
    <svg className="bench-art" viewBox={`0 0 ${W} ${H}`}>
      <rect x={0} y={14} width={W} height={68} rx={8} fill={colorOf(stuff)} />
      {[...grain].map((g, i) => {
        const kind = g.toLowerCase();
        const sure = g !== kind;
        const x = i * w;
        const done = i < at;
        return (
          <g key={i} opacity={sure || done ? 1 : 0.6}>
            {done && <rect x={x} y={14} width={w} height={cuts[i] === "D" ? 16 : 8} fill="#14100c" />}
            {kind === "k" ? (
              <>
                <ellipse cx={x + w / 2} cy={50} rx={w * 0.26} ry={15} fill="none" stroke="#3a2412" strokeWidth={3} />
                <ellipse cx={x + w / 2} cy={50} rx={w * 0.12} ry={7} fill="#3a2412" />
              </>
            ) : (
              [0, 1, 2, 3].map((k) => <line key={k} x1={x + 4} x2={x + w - 4} y1={32 + k * 13 + (kind === "u" ? 9 : -5)} y2={32 + k * 13 + (kind === "u" ? -5 : 9)} stroke="#3a2412" strokeWidth={2} strokeDasharray={sure || done ? undefined : "5 4"} opacity={0.75} />)
            )}
            {i === at && <rect x={x + 1} y={12} width={w - 2} height={72} rx={5} fill="none" stroke="#fff6d8" strokeWidth={2} />}
          </g>
        );
      })}
    </svg>
  );
}

function Stone({ picture: { facets, stone, strain } }: { picture: Pic<"gem"> }) {
  const color = isGem(stone) ? colorOf(stone as Gem) : "#cfd8e0";
  const n = 5 + facets;
  const point = (i: number, r: number) => `${100 + Math.cos((i / n) * 6.2832 - 1.57) * r},${60 + Math.sin((i / n) * 6.2832 - 1.57) * r}`;
  const ring = (r: number) => Array.from({ length: n }, (_, i) => point(i, r)).join(" ");
  return (
    <svg className="bench-art" viewBox="0 0 200 120" style={{ filter: `drop-shadow(0 0 ${4 + facets * 3}px ${color})` }}>
      <polygon points={ring(50)} fill={color} opacity={0.85} />
      <polygon points={ring(26)} fill="#ffffff" opacity={0.12 + facets * 0.05} />
      {Array.from({ length: n }, (_, i) => (
        <line key={i} x1={point(i, 26).split(",")[0]} y1={point(i, 26).split(",")[1]} x2={point(i, 50).split(",")[0]} y2={point(i, 50).split(",")[1]} stroke="#fff" opacity={0.45} />
      ))}
      {strain > 0.55 && <path d="M78 34 L92 52 L86 62 L102 84" fill="none" stroke="#1a0f0c" strokeWidth={1 + strain * 1.6} opacity={(strain - 0.5) * 1.8} />}
      <title>{isGem(stone) ? GEM[stone as Gem].name : "sten"}</title>
    </svg>
  );
}

function BrewMap({ picture: { x, y, trail, places, sight } }: { picture: Pic<"map"> }) {
  const S = 130 / BREW_MAP;
  const at = (px: number, py: number) => [150 + px * S, 140 - py * S] as const;
  const [cx, cy] = at(x, y);
  const path = trail.map(([a, b]) => at(a, b).join(",")).join(" ");
  return (
    <svg className="bench-art brew-map" viewBox="0 0 300 280">
      <defs>
        <radialGradient id="brew-sight">
          <stop offset="0.5" stopColor="#fff" />
          <stop offset="1" stopColor="#000" />
        </radialGradient>
        <mask id="brew-fog">
          <rect width="300" height="280" fill="#2c2c2c" />
          {[...trail, [x, y] as const].map(([a, b], i) => (
            <circle key={i} cx={at(a, b)[0]} cy={at(a, b)[1]} r={sight * S * 1.25} fill="url(#brew-sight)" style={{ mixBlendMode: "screen" }} />
          ))}
        </mask>
      </defs>
      <rect width="300" height="280" fill="#120f14" rx="6" />
      <g mask="url(#brew-fog)">
        <circle cx="150" cy="140" r="132" fill="#2a3b34" />
        {[3, 6, 9].map((r) => (
          <circle key={r} cx="150" cy="140" r={r * S} fill="none" stroke="#6d8a78" strokeDasharray="2 5" opacity="0.6" />
        ))}
      </g>
      {places.map((p) => {
        const [px, py] = at(p.x, p.y);
        return (
          <g key={p.name}>
            <circle cx={px} cy={py} r={p.known ? 7 : 5} fill={p.known ? "#e8c872" : "#8fd6ff"} opacity="0.85" />
            <text x={px} y={py - 10} textAnchor="middle" fontSize="10" fill="#fff6d8">
              {p.known ? p.name : "noget"}
            </text>
          </g>
        );
      })}
      <polyline points={path} fill="none" stroke="#e8c872" strokeWidth="1.6" strokeDasharray="4 3" />
      <circle cx="150" cy="140" r="3" fill="#a39c90" />
      <circle cx={cx} cy={cy} r="6" fill="#d86a4a" stroke="#fff6d8" strokeWidth="1.5" />
    </svg>
  );
}

function Pot({ picture: { heat, done, smoke } }: { picture: Pic<"pot"> }) {
  const flames = Math.round(1 + heat / 18);
  const stew = `rgb(${Math.round(150 - done * 0.5 - smoke * 60)}, ${Math.round(96 - done * 0.3 - smoke * 40)}, ${Math.round(52 - smoke * 20)})`;
  return (
    <svg className="bench-art" viewBox="0 0 240 130">
      {Array.from({ length: flames }, (_, i) => {
        const x = 120 + (i - (flames - 1) / 2) * 16;
        const h = 14 + heat * 0.24 + (i % 2) * 7;
        return <path key={i} className="flame" d={`M${x - 8} 124 Q${x - 7} ${124 - h * 0.6} ${x} ${124 - h} Q${x + 7} ${124 - h * 0.6} ${x + 8} 124Z`} fill={i % 2 ? "#ffb84a" : "#e8642a"} />;
      })}
      <path d="M72 44 H168 Q172 98 144 102 H96 Q68 98 72 44Z" fill="#26272a" stroke="#0d0d0e" strokeWidth="2" />
      <ellipse cx="120" cy="44" rx="48" ry="10" fill={stew} stroke="#0d0d0e" strokeWidth="2" />
      {heat > 35 && [0, 1, 2, 3].map((i) => <circle key={i} className="bubble" style={{ animationDelay: `${i * 0.3}s`, animationDuration: `${Math.max(0.5, 2 - heat / 60)}s` }} cx={92 + i * 18} cy={44} r={2.5} fill="#fff" opacity="0.4" />)}
      {[0, 1, 2].map((i) => (
        <path key={i} d={`M${100 + i * 20} 32 q-7 -9 0 -16 q7 -8 0 -15`} fill="none" stroke={smoke > 0.25 ? "#2a2522" : "#e8e4da"} strokeWidth={2 + smoke * 5} opacity={Math.min(0.8, 0.1 + heat / 160 + smoke)} />
      ))}
    </svg>
  );
}

function RuneGlyph({ picture: { depth, wild } }: { picture: Pic<"rune"> }) {
  const color = `hsl(${Math.round(205 - wild * 195)}, ${60 + wild * 35}%, 62%)`;
  return (
    <svg className="bench-art" viewBox="0 0 200 130">
      <g className={wild > 0.35 ? "wild" : ""} style={{ "--shake": `${wild * 2.4}px`, animationDuration: `${0.6 - wild * 0.4}s` } as React.CSSProperties}>
        <path d="M100 14 V116 M100 34 L136 14 M100 34 L64 14 M100 66 L140 46 M100 66 L60 86 M100 92 L132 112" fill="none" stroke="#000" strokeWidth="7" opacity="0.5" strokeLinecap="round" />
        <path d="M100 14 V116 M100 34 L136 14 M100 34 L64 14 M100 66 L140 46 M100 66 L60 86 M100 92 L132 112" pathLength={1} strokeDasharray={`${depth} 1`} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" style={{ filter: `drop-shadow(0 0 ${3 + wild * 9}px ${color})`, transition: "stroke-dasharray 0.5s" }} />
      </g>
    </svg>
  );
}

// --- Værkbogen ---

/** Det, man har lært om et af fagene med arbejdsbord. */
export function BenchBook({ craft, p }: { craft: BenchCraft; p: CraftProgress }) {
  const moods = Object.entries(BENCH[craft].moods);
  const known = moods.filter(([id]) => p.notes.includes(`mood:${id}`));
  const rows = craft === "alchemy" ? EFFECTS.map((e) => ({ key: e.id, name: e.name })) : benchRecipes(craft).flatMap((r) => (r.bases.length ? r.bases.map((b) => ({ key: benchKey(r.id, b), name: `${r.name} (${baseInfo(b).name})` })) : [{ key: benchKey(r.id, null), name: r.name }]));
  const made = rows.filter((r) => p.done[r.key]);
  return (
    <>
      {known.map(([id, m]) => (
        <div key={id} className="note">
          <em>{m.sign}</em>
          <div>{m.lesson}</div>
        </div>
      ))}
      {known.length < moods.length && <div className="muted">{moods.length - known.length} ting ved faget forstår du ikke endnu. Få noget godt ud af dem, så står det her.</div>}
      {craft === "alchemy" && (
        <div className="muted">
          Vejene, som du husker dem: {Object.entries(HERB_WAY).filter(([h]) => p.notes.some((n) => n.startsWith("path:") && n.split(":")[2]!.split(",").includes(h))).map(([h, [x, y]]) => `${lower(MATERIALS[h as MaterialId].name)} ${Math.abs(x) > Math.abs(y) ? (x > 0 ? "→" : "←") : y > 0 ? "↑" : "↓"}`).join(", ") || "ingen endnu"}.
        </div>
      )}
      {craft === "cooking" && benchRecipes(craft).filter((r) => p.notes.some((n) => n.startsWith(`${spiceNote(r.id)}:`))).map((r) => <SpiceNote key={r.id} p={p} r={r} />)}
      {made.length > 0 && (
        <table className="craft-table">
          <tbody>
            {made.map(({ key, name }) => (
              <tr key={key}>
                <td>{name}</td>
                <td className="muted">{p.done[key]} gange</td>
                <td className={`quality-text quality-${p.best[key] ?? "none"}`}>{p.best[key] === undefined ? "endnu ikke lykkedes" : QUALITY_NAMES[p.best[key]!]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
const SpiceNote = ({ p, r }: { p: CraftProgress; r: BenchRecipe }) => (
  <div className="note">
    {r.name}: <SpiceHint p={p} dish={r.id} />
  </div>
);

/** Kan man gentage arbejdet med ét tryk? Runer og sten kræver, at man vælger et nyt stykke udstyr. */
export const canRepeat = (work: WorkSnapshot): CraftAction | null => {
  const b = work.bench;
  if (!b || ["inset", "rune", "formula"].includes(b.recipe)) return null;
  return b.again;
};

/** Så længe mad og bryg virker endnu. */
export function Tonics() {
  const tonics = useUiState((s) => s.skills?.tonics);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!tonics) return;
    const t = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(t);
  }, [tonics]);
  const on = Object.values(tonics ?? {}).filter((t) => t.until > Date.now());
  if (on.length === 0) return null;
  return (
    <div className="tonics">
      {on.map((t) => (
        <span key={t.id} data-tip={`${ITEMS[t.id]!.name}\n${statLine(tonicStats(t.id, t.q))}`}>
          {ITEMS[t.id]!.name} {Math.ceil((t.until - Date.now()) / 60_000)} min.
        </span>
      ))}
    </div>
  );
}
export const workshopName = (craft: CraftId): string => workshopOf(craft)?.name ?? CRAFTS[craft].name;
