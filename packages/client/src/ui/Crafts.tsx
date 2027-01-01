import { useEffect, useState, type CSSProperties } from "react";
import {
  CRAFTS, CRAFT_GRIPS, CRAFT_IDS, ITEMS, MATERIALS, MATERIAL_IDS, MAX_GRIP, MAX_MADE_NAME, METAL, METALS, MINE_ACTS, MINE_EFFORT, ORE_LEVEL, QUALITY_NAMES, ROUTINE_AFTER, ROUTINE_MAX, SMITH_ACTS, SMITH_AHEAD,
  SMITH_FORM, SMITH_MARKS, SMITH_MOODS, SMITH_RECIPES, SMITH_STEPS, canRoutine, craftFraction, craftLevel, craftNeed, craftRank, emptyCraft, equipProblem, gripFraction, gripLevel, lessonXp, materialCrafts, materialText,
  WOODS, workshopOf, metalNote, missingMaterial, moodNote, recipeKey, smithCost, smithName, smithTask, statsOf,
  type BenchCraft, type RareId, type CraftId, type CraftProgress, type MaterialId, type Metal, type MineAct, type Pouch, type SmithAct, type SmithMood, type SmithRecipe, type WorkSnapshot,
} from "@onlinerpg/shared";
import type { Game } from "../game";
import { GameWindow } from "./GameWindow";
import { Bench, BenchBook, RarePicker, Shop, Workshop, canRepeat } from "./Workshop";
import { ItemTooltip, useItemIcon } from "./Inventory";
import { statLine } from "./statLine";
import { useUiState, type WorkshopCraft } from "./store";

const NONE = emptyCraft();
export const lower = (s: string) => s.toLocaleLowerCase("da");

/** Står man ved et værksted, en klippe eller en urt, fortæller den, hvad F gør. */
export function WorkPrompt() {
  const spot = useUiState((s) => s.workSpot);
  const talk = useUiState((s) => s.workTalk);
  const hidden = useUiState((s) => !!(s.gate || s.door || s.homestone || s.campfire || s.work || s.workshop || s.dialog));
  const mining = useUiState((s) => s.skills?.crafts?.mining);
  if (!spot || hidden) return null;
  const [kind, what] = spot.split(":") as [string, string | undefined];
  // Ved en klippe eller en urt går samtalen forud, og så skal der ikke stå noget andet.
  if (talk && kind !== "shop") return null;
  // Den, der har fundet sin første åre, ved, hvad klipper er til.
  if (kind === "rock")
    return (
      <div className="panel gate-prompt work-prompt">
        Tryk <kbd>F</kbd> for at banke på klippen og lytte
        {!mining?.xp && <div className="muted">En klar klang betyder, at der løber en åre i den</div>}
      </div>
    );
  if (kind === "plant") {
    const m = MATERIALS[what as MaterialId];
    return (
      <div className="panel gate-prompt work-prompt">
        {m.name}: tryk <kbd>F</kbd> for at {(WOODS as readonly string[]).includes(what!) ? "skære en gren" : "plukke"}
      </div>
    );
  }
  const shop = workshopOf(what as CraftId);
  if (!shop) return null;
  return (
    <div className="panel gate-prompt gate-open">
      <strong>{shop.name}</strong>
      <div>
        Tryk <kbd>F</kbd> for at {talk ? `tale med ${talk}` : shop.verb}
      </div>
      {talk && <div className="muted">Gå tættere på for at {shop.verb}</div>}
    </div>
  );
}

export function Materials({ pouch }: { pouch: Pouch }) {
  const own = MATERIAL_IDS.filter((id) => pouch[id]);
  return (
    <div className="materials">
      {own.map((id) => (
        <Material key={id} id={id} n={pouch[id]!} />
      ))}
    </div>
  );
}

/** Det i pungen, faget har brug for. Resten ses i fagtasken. */
export function CraftMaterials({ pouch, craft, game }: { pouch: Pouch; craft: CraftId; game: Game }) {
  const own = MATERIAL_IDS.filter((id) => pouch[id]);
  const mine = own.filter((id) => materialCrafts(id).has(craft));
  return (
    <>
      <h4 className="spell-section">Materialer til {lower(CRAFTS[craft].name)}</h4>
      {mine.length > 0 ? <Materials pouch={Object.fromEntries(mine.map((id) => [id, pouch[id]])) as Pouch} /> : <div className="muted">Du har ikke noget, faget kan bruge.</div>}
      <button type="button" className="craft-button" onClick={() => game.toggleCraftBag(true)}>
        Åbn fagtasken (V){own.length > mine.length ? `: ${own.length - mine.length} andre slags` : ""}
      </button>
    </>
  );
}

export function Material({ id, n, need }: { id: MaterialId; n: number; need?: number }) {
  const { name, color, text } = MATERIALS[id];
  return (
    <span className={`material ${need !== undefined && n < need ? "lacking" : ""}`} data-tip={`${name}\n${text}`}>
      <i style={{ background: color }} />
      {need !== undefined ? `${need} ${lower(name)}` : `${name} ${n}`}
    </span>
  );
}

export function LevelBar({ craft, p }: { craft: CraftId; p: CraftProgress }) {
  const level = craftLevel(p.xp);
  return (
    <div className="craft-level">
      <span>
        <strong>{CRAFTS[craft].name}</strong> <span className="muted">{craftRank(level)}</span>
      </span>
      <strong>{level}</strong>
      <div className="sheet-xp" data-tip={`${Math.round(craftFraction(p.xp) * craftNeed(level))} / ${craftNeed(level)} lære til næste niveau`}>
        <div className="sheet-xp-fill" style={{ width: `${craftFraction(p.xp) * 100}%` }} />
      </div>
    </div>
  );
}

/** Hvor meget en ting lærer fra sig lige nu, i ord. */
export function lessonHint(p: CraftProgress, key: string, task: number): { xp: number; text: string } {
  const xp = lessonXp(task, craftLevel(p.xp), p.done[key] ?? 0, 1);
  return { xp, text: !p.done[key] && xp > 0 ? "nyt" : xp === 0 ? "lærer intet" : `ca. ${xp} lære` };
}

/** Fagene (K): niveau, håndelag, værkbog og materialepung. */
export function CraftsWindow({ game }: { game: Game }) {
  const open = useUiState((s) => s.craftsOpen);
  const crafts = useUiState((s) => s.skills?.crafts);
  const pouch = useUiState((s) => s.inventory?.pouch);
  const [tab, setTab] = useState<CraftId>("mining");
  const here = useUiState((s) => s.workSpot === `shop:${tab}`);
  if (!open) return null;
  const p = crafts?.[tab] ?? NONE;
  return (
    <GameWindow id="crafts" fit className="crafts-window" title="Fag" initial={(w) => ({ x: Math.max(12, w / 2 - 230), y: 90 })} width={460} onClose={() => game.toggleCrafts(false)}>
      <div className="craft-tabs all-crafts">
        {CRAFT_IDS.map((id) => (
          <button key={id} type="button" className={id === tab ? "on" : ""} onClick={() => setTab(id)}>
            {CRAFTS[id].name} {craftLevel(crafts?.[id]?.xp ?? 0)}
          </button>
        ))}
      </div>
      <div className="window-body craft-body">
        <LevelBar craft={tab} p={p} />
        <div className="muted">{CRAFTS[tab].text}</div>
        {here && (
          <button type="button" className="craft-button" onClick={() => game.openWorkshop(tab as WorkshopCraft)}>
            Arbejd her ({lower(workshopOf(tab)!.name)})
          </button>
        )}
        <h4 className="spell-section" data-tip="Hvert greb øves for sig. Et øvet greb virker stærkere og svinger mindre.">
          Håndelag
        </h4>
        <div className="grips">
          {Object.entries(CRAFT_GRIPS[tab]).map(([id, name]) => (
            <div key={id} className="grip">
              <span>{name}</span>
              <span className="pips">
                {Array.from({ length: MAX_GRIP }, (_, i) => {
                  const level = gripLevel(p.grips[id]);
                  return <i key={i} style={{ "--fill": i < level ? "100%" : i === level ? `${gripFraction(p.grips[id]) * 100}%` : "0%" } as CSSProperties} />;
                })}
              </span>
            </div>
          ))}
        </div>
        <CraftMaterials pouch={pouch ?? {}} craft={tab} game={game} />
        <h4 className="spell-section">Værkbog</h4>
        {tab === "smithing" ? <SmithBook p={p} /> : tab === "mining" ? <MineBook p={p} /> : <BenchBook craft={tab} p={p} />}
      </div>
    </GameWindow>
  );
}

function SmithBook({ p }: { p: CraftProgress }) {
  const moods = Object.keys(SMITH_MOODS) as SmithMood[];
  const known = moods.filter((m) => p.notes.includes(moodNote(m)));
  const metals = METALS.filter((m) => p.notes.includes(metalNote(m)));
  const made = SMITH_RECIPES.flatMap((r) => METALS.filter((m) => p.done[recipeKey(r.id, m)]).map((m) => ({ r, m, key: recipeKey(r.id, m) })));
  return (
    <>
      {known.map((m) => (
        <div key={m} className="note">
          <em>{SMITH_MOODS[m].sign}</em>
          <div>{SMITH_MOODS[m].lesson}</div>
        </div>
      ))}
      {metals.map((m) => (
        <div key={m} className="note">
          Du kan se på gløden, hvornår {METAL[m].name} er villigt. {METAL[m].trait}.
        </div>
      ))}
      {known.length < moods.length && <div className="muted">{moods.length - known.length} slags emner forstår du ikke endnu. Få noget godt ud af dem, så står det her.</div>}
      {made.length > 0 && (
        <table className="craft-table">
          <tbody>
            {made.map(({ r, m, key }) => (
              <tr key={key}>
                <td>
                  {smithName(r)} af {METAL[m].name}
                </td>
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

function MineBook({ p }: { p: CraftProgress }) {
  const ores = (Object.keys(ORE_LEVEL) as MaterialId[]).map((ore) => ({ ore, depth: Object.keys(p.done).reduce((d, k) => (k.startsWith(`${ore}:`) ? Math.max(d, Number(k.split(":")[1])) : d), 0) }));
  const found = Object.values(p.veins).length;
  return (
    <>
      <table className="craft-table">
        <tbody>
          {ores.map(({ ore, depth }) => (
            <tr key={ore}>
              <td>
                <Material id={ore} n={0} need={undefined} />
              </td>
              <td className="muted">niveau {ORE_LEVEL[ore]}</td>
              <td>{depth ? `fulgt til lag ${depth}` : <span className="muted">ikke fundet endnu</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="muted">
        {found ? `${found} årer er mærket på dit kort (M). ` : ""}Kobber, myremalm og kul findes i hele Dalen. Jern og sølv ligger ved højlandets fod mod nordøst. En tømt åre er klar igen efter 40 minutter.
      </div>
    </>
  );
}

/** Arbejdsvinduet: opskrifterne ved ambolten, eller det stykke arbejde, man er i gang med. */
export function WorkWindow({ game }: { game: Game }) {
  const work = useUiState((s) => s.work);
  const shop = useUiState((s) => s.workshop);
  // Man kan løbe videre, så snart grenen er skåret; det kræver ikke et vindue.
  if (work?.gather) return <Gathering title={work.title} seconds={work.gather} />;
  if (!work && !shop) return null;
  const close = () => {
    if (work) game.stopWork();
    else game.openWorkshop(null);
  };
  // Mange greb (krydderier, urter) står i tre spalter i stedet for to.
  const many = (work?.bench?.acts.length ?? 0) > 6;
  return (
    <GameWindow id="work" fit className={`work-window${many ? " many-acts" : ""}`} title={work ? work.title : workshopOf(shop!)!.name} initial={(w, h) => ({ x: Math.max(12, w / 2 - 240), y: Math.max(12, h / 2 - 260) })} width={480} onClose={close}>
      <div className="window-body craft-body">{work ? <Working work={work} game={game} /> : shop === "smithing" ? <Smithy game={game} /> : <Workshop key={shop} craft={shop as BenchCraft} game={game} />}</div>
    </GameWindow>
  );
}

function Gathering({ title, seconds }: { title: string; seconds: number }) {
  return (
    <div className="panel gate-prompt gathering">
      {title}
      <div className="meter-track">
        <div className="gather-fill" style={{ animationDuration: `${seconds}s` }} />
      </div>
    </div>
  );
}

/** Er der gået nok tid til næste greb? */
export function useReady(): boolean {
  const at = useUiState((s) => s.workReadyAt);
  const [, tick] = useState(0);
  const left = at - performance.now();
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => tick((n) => n + 1), left + 10);
    return () => clearTimeout(t);
  }, [at, left]);
  return left <= 0;
}

export function Meter({ label, value, tip, children, tone }: { label: string; value: number; tip?: string; children?: React.ReactNode; tone?: string }) {
  return (
    <div className="meter" data-tip={tip}>
      <span>{label}</span>
      <div className="meter-track">
        <div className="meter-fill" style={{ width: `${Math.min(100, Math.max(0, value))}%`, background: tone }} />
        {children}
      </div>
    </div>
  );
}

export const Mark = ({ at, title }: { at: number; title?: string }) => <i className="meter-mark" style={{ left: `${at}%` }} title={title} />;

/** Glødens farve: fra sort over kirsebærrødt og orange til hvidt. */
export function glow(heat: number): string {
  const stops: [number, [number, number, number]][] = [[0, [52, 50, 52]], [25, [74, 40, 38]], [45, [168, 40, 20]], [62, [232, 96, 24]], [80, [255, 184, 70]], [100, [255, 246, 220]]];
  const i = Math.max(1, stops.findIndex(([at]) => heat <= at));
  const [a, b] = [stops[i - 1]!, stops[i]!];
  const k = Math.min(1, Math.max(0, (heat - a[0]) / (b[0] - a[0])));
  return `rgb(${a[1].map((c, j) => Math.round(c + (b[1][j]! - c) * k)).join(", ")})`;
}

function Working({ work, game }: { work: WorkSnapshot; game: Game }) {
  const ready = useReady();
  const { smith, mine, routine, result, log } = work;
  if (work.bench)
    return (
      <>
        <Bench work={work} game={game} />
        {result && <Result work={work} game={game} />}
      </>
    );
  return (
    <>
      {smith && <SmithBench smith={smith} />}
      {mine && (
        <>
          <Meter label="Loft" value={mine.roof} tip="Når loftet er brugt op, styrter det ned, og du mister det halve." tone={mine.roof < 30 ? "#c0503c" : "#a39c90"}>
            {mine.strain !== null && <div className="meter-strain" style={{ left: `${Math.max(0, mine.roof - mine.strain)}%`, width: `${Math.min(mine.roof, mine.strain)}%` }} />}
          </Meter>
          <Meter label="Kræfter" value={(mine.effort / MINE_EFFORT) * 100} tip="Hvert greb koster ét." tone="#c9a24a" />
          <div className="muted">
            Lag {mine.layer} · {Object.keys(mine.haul).length ? materialText(mine.haul) : "intet endnu"}
          </div>
        </>
      )}
      {routine && <Meter label={`${routine.done} af ${routine.of}`} value={(routine.done / routine.of) * 100} tone="#c9a24a" />}
      <div className="work-log">
        {log.map((line, i) => (
          <div key={i} className={i === log.length - 1 ? "" : "muted"}>
            {line}
          </div>
        ))}
        {mine && !result && <div className="work-sign">{mine.sign}</div>}
        {smith?.mood && !result && <div className="work-sign">{SMITH_MOODS[smith.mood].lesson}</div>}
      </div>
      {result ? (
        <Result work={work} game={game} />
      ) : smith ? (
        <Acts acts={SMITH_ACTS} ready={ready} onAct={(act) => game.craftAction({ op: "smith", act: act as SmithAct })} />
      ) : mine ? (
        <>
          <Acts acts={MINE_ACTS} ready={ready} onAct={(act) => game.craftAction({ op: "mine", act: act as MineAct })} />
          <button type="button" className="craft-button" onClick={() => game.stopWork()}>
            Kom ud med det, du har
          </button>
        </>
      ) : null}
    </>
  );
}

function SmithBench({ smith }: { smith: NonNullable<WorkSnapshot["smith"]> }) {
  const [lo, hi] = METAL[smith.metal].heat;
  const form = smith.form / 100;
  const color = glow(smith.heat);
  return (
    <>
      <div className="anvil">
        <div
          className="workpiece"
          style={{ background: color, width: `${26 + 44 * form}%`, height: `${30 - 16 * form}px`, borderRadius: `${4 + 3 * form}px ${4 + 30 * form}px ${4 + 30 * form}px ${4 + 3 * form}px`, boxShadow: `0 0 ${Math.max(0, smith.heat - 25) / 2}px ${color}` }}
        />
      </div>
      <Meter label="Varme" value={smith.heat} tone={color} tip={smith.known ? `Metallet er villigt i det lyse felt.` : "Værkbogen kender ikke metallets varme endnu. Se på gløden."}>
        {smith.known && <div className="meter-window" style={{ left: `${lo}%`, width: `${hi - lo}%` }} />}
      </Meter>
      <Meter label="Form" value={smith.form} tone="#7d8790" tip="Når den ikke stregen, bliver det skrot.">
        <Mark at={SMITH_FORM} />
      </Meter>
      <Meter label="Kvalitet" value={smith.score} tone="#c9a24a" tip={`Stregerne er god, fin og mesterlig.${smith.quenched ? " Emnet er hærdet." : ""}`}>
        {SMITH_MARKS.map((m) => (
          <Mark key={m} at={m} />
        ))}
      </Meter>
      <div className="muted">
        Greb {Math.min(smith.step + 1, SMITH_STEPS)} af {SMITH_STEPS}
        {smith.quenched ? " · hærdet" : ""}
      </div>
    </>
  );
}

function Acts({ acts, ready, onAct }: { acts: Readonly<Record<string, { name: string; text: string }>>; ready: boolean; onAct: (act: string) => void }) {
  return (
    <div className="acts">
      {Object.entries(acts).map(([id, a]) => (
        <button
          key={id}
          type="button"
          disabled={!ready}
          onClick={(e) => {
            // Ellers ville mellemrum (hop) "klikke" på knappen igen.
            e.currentTarget.blur();
            onAct(id);
          }}
        >
          <strong>{a.name}</strong>
          <span className="muted">{a.text}</span>
        </button>
      ))}
    </div>
  );
}

function Result({ work, game }: { work: WorkSnapshot; game: Game }) {
  const { smith, routine } = work;
  const result = work.result!;
  const [name, setName] = useState("");
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const icon = useItemIcon(result.item);
  const shop = useUiState((s) => s.workshop);
  const again = canRepeat(work);
  return (
    <div className="work-result">
      {result.item && result.quality !== undefined && (
        <div className="work-item" onMouseMove={(e) => setHover({ x: e.clientX, y: e.clientY })} onMouseLeave={() => setHover(null)}>
          {icon && <img src={icon} alt="" />}
          <div>
            <strong className={`quality-text quality-${result.quality}`}>{QUALITY_NAMES[result.quality]}</strong>
            <div>{routine ? `${routine.done} × ${lower(work.title)}` : (result.n ?? 1) > 1 ? `${result.n} × ${lower(work.title)}` : work.title}</div>
          </div>
        </div>
      )}
      {result.text && <div className="stat-line">{result.text}</div>}
      {result.haul && <Materials pouch={result.haul} />}
      <div className="muted">+{result.xp} lære</div>
      {result.nameable && (
        <form
          className="name-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) game.craftAction({ op: "name", name });
          }}
        >
          <input value={name} maxLength={MAX_MADE_NAME} placeholder="Giv mesterværket et navn" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          <button type="submit" className="craft-button">
            Præg navnet
          </button>
        </form>
      )}
      <div className="craft-buttons">
        {smith && (
          <button type="button" className="craft-button" onClick={() => game.craftAction({ op: "forge", recipe: smith.recipe, metal: smith.metal })}>
            Smed en til
          </button>
        )}
        {again && (
          <button type="button" className="craft-button" onClick={() => game.craftAction(again)}>
            Lav en til
          </button>
        )}
        <button type="button" className="craft-button" onClick={() => game.stopWork()}>
          {shop ? "Til opskrifterne" : "Luk"}
        </button>
      </div>
      {hover && result.item && <ItemTooltip id={result.item} made={result.made} x={hover.x} y={hover.y} />}
    </div>
  );
}


/** Opskrifterne ved ambolten: vælg ting og metal. */
function Smithy({ game }: { game: Game }) {
  const p = useUiState((s) => s.skills?.crafts?.smithing) ?? NONE;
  const inventory = useUiState((s) => s.inventory);
  const self = useUiState((s) => s.self);
  const [chosen, setChosen] = useState<string>("buckle");
  const [metal, setMetal] = useState<Metal>("copper");
  const [count, setCount] = useState(5);
  const pouch = inventory?.pouch ?? {};
  const level = craftLevel(p.xp);
  const recipe: SmithRecipe = SMITH_RECIPES.find((r) => r.id === chosen) ?? SMITH_RECIPES[0]!;
  const def = ITEMS[recipe.item]!;
  const task = smithTask(recipe, metal);
  const key = recipeKey(recipe.id, metal);
  const [rare, setRare] = useState<RareId | null>(null);
  const held = rare && pouch[rare] ? rare : null;
  const cost: Pouch = { ...smithCost(recipe, metal), ...(held ? { [held]: 1 } : {}) };
  const needs = task - SMITH_AHEAD;
  const missing = missingMaterial(pouch, cost);
  const routine = canRoutine(p, key);
  const wearable = self ? equipProblem(def, self.model, self.level) : null;
  return (
    <>
      <LevelBar craft="smithing" p={p} />
      <div className="smithy">
        <div className="recipes">
          {SMITH_RECIPES.map((r) => {
            const t = smithTask(r, metal);
            const hint = lessonHint(p, recipeKey(r.id, metal), t);
            const locked = t > level + SMITH_AHEAD;
            const others = self && equipProblem(ITEMS[r.item]!, self.model, 99) === "class";
            return (
              <button key={r.id} type="button" className={`${r.id === recipe.id ? "on" : ""} ${locked ? "locked" : ""}`} onClick={() => setChosen(r.id)}>
                <span>
                  {smithName(r)}
                  {others && <span className="muted"> (anden klasse)</span>}
                </span>
                <span className={hint.text === "nyt" ? "lesson-new" : "muted"}>{locked ? `kræver ${t - SMITH_AHEAD}` : hint.text}</span>
              </button>
            );
          })}
        </div>
        <div className="recipe">
          <div className="craft-tabs">
            {METALS.map((m) => (
              <button key={m} type="button" className={m === metal ? "on" : ""} data-tip={METAL[m].trait} onClick={() => setMetal(m)}>
                {METAL[m].name}
              </button>
            ))}
          </div>
          <strong>
            {def.name} af {METAL[metal].name}
          </strong>
          <div className="stat-line">
            {statLine(statsOf(recipe.item, { q: 1, by: "", metal, ...(held ? { rare: held } : {}) }))}
          </div>
          <div className="muted">Tallene er for god kvalitet. {METAL[metal].trait}.</div>
          <RarePicker pouch={pouch} rare={held} onPick={setRare} />
          <div className={wearable ? "requirement-bad" : "muted"}>Kan bruges fra niveau {def.level}</div>
          <div className="materials">
            {MATERIAL_IDS.filter((id) => cost[id]).map((id) => (
              <Material key={id} id={id} n={pouch[id] ?? 0} need={cost[id]} />
            ))}
          </div>
          <div className="craft-buttons">
            <button type="button" className="craft-button" disabled={needs > level || !!missing} onClick={() => game.craftAction({ op: "forge", recipe: recipe.id, metal, ...(held ? { rare: held } : {}) })}>
              {needs > level ? `Kræver smedning ${needs}` : missing ? `Mangler ${lower(MATERIALS[missing].name)}` : "Smed"}
            </button>
          </div>
          {routine ? (
            <div className="craft-buttons">
              <input type="number" min={1} max={ROUTINE_MAX} value={count} onChange={(e) => setCount(Math.min(ROUTINE_MAX, Math.max(1, Number(e.target.value) || 1)))} />
              <button type="button" className="craft-button" disabled={!!missing} data-tip="Laver flere i træk uden greb, et trin under din bedste kvalitet. Det lærer næsten intet." onClick={() => game.craftAction({ op: "routine", craft: "smithing", recipe: recipe.id, base: metal, n: count })}>
                Lav på rutinen
              </button>
            </div>
          ) : (
            <div className="muted">Efter {ROUTINE_AFTER} gange kan du lave den på rutinen.</div>
          )}
        </div>
      </div>
      <CraftMaterials pouch={pouch} craft="smithing" game={game} />
      <Shop craft="smithing" game={game} />
    </>
  );
}
