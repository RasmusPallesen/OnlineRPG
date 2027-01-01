import { useState, type MouseEvent, type ReactNode } from "react";
import {
  CRAFTS, CRAFT_IDS, EQUIP_SLOTS, GEM, ITEMS, ITEM_SLOT_NAMES, MATERIALS, MATERIAL_GROUPS, MATERIAL_IDS, QUALITY_NAMES, RARE, SALVAGE, craftPlans, emptyCraft, equipProblem, isCraftItem, isStuff, itemTitle, madeText, materialCrafts, materialSources,
  materialText, materialUses, questMaterials, runeText, statsOf, tonicStats,
  type CraftId, type ItemId, type Made, type MaterialId, type Option, type Plan, type Pouch, type Source,
} from "@onlinerpg/shared";
import type { Game } from "../game";
import { LevelBar, lower } from "./Crafts";
import { GameWindow } from "./GameWindow";
import { ItemTooltip, useItemIcon } from "./Inventory";
import { MaterialIcon } from "./MaterialIcon";
import { statLine } from "./statLine";
import { useUiState } from "./store";

type Tab = "materials" | "made" | "plans";
const TABS: Record<Tab, string> = { materials: "Materialer", made: "Håndlavet", plans: "Hvad kan jeg lave?" };
const SOURCE_NAMES: Record<Source["kind"], string> = { mine: "Minedrift", gather: "Sankes", monster: "Bytte", craft: "Laves", buy: "Købes", salvage: "Skrammel" };
const hit = (text: string, find: string) => text.toLocaleLowerCase("da").includes(find);

/** Fagtasken (V): alt, hvad der hører til fagene, samlet ét sted (6.186). */
export function CraftBagWindow({ game }: { game: Game }) {
  const open = useUiState((s) => s.craftBagOpen);
  const inventory = useUiState((s) => s.inventory);
  const [tab, setTab] = useState<Tab>("materials");
  const [craft, setCraft] = useState<CraftId | null>(null);
  const [find, setFind] = useState("");
  if (!open || !inventory) return null;
  const query = find.trim().toLocaleLowerCase("da");
  const pouch = inventory.pouch ?? {};
  return (
    <GameWindow id="craft-bag" className="craft-bag" title="Fagtaske" initial={(w) => ({ x: Math.max(12, w / 2 - 340), y: 70 })} width={680} resizable={[470, 300]} onClose={() => game.toggleCraftBag(false)}>
      <div className="craft-tabs">
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <button key={t} type="button" className={t === tab ? "on" : ""} onClick={() => setTab(t)}>
            {TABS[t]}
          </button>
        ))}
      </div>
      <div className="stock-filter">
        <input type="search" placeholder="Søg" value={find} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setFind(e.target.value)} />
        {tab !== "made" && (
          <select value={craft ?? ""} aria-label="Fag" onChange={(e) => { setCraft((e.target.value || null) as CraftId | null); e.target.blur(); }}>
            <option value="">Alle fag</option>
            {CRAFT_IDS.filter((id) => tab === "materials" || id !== "mining").map((id) => (
              <option key={id} value={id}>
                {CRAFTS[id].name}
              </option>
            ))}
          </select>
        )}
      </div>
      {tab === "materials" && <MaterialTab pouch={pouch} craft={craft} find={query} game={game} />}
      {tab === "made" && <MadeTab find={query} game={game} />}
      {tab === "plans" && <PlanTab pouch={pouch} craft={craft} find={query} />}
    </GameWindow>
  );
}

function MaterialTab({ pouch, craft, find, game }: { pouch: Pouch; craft: CraftId | null; find: string; game: Game }) {
  const active = useUiState((s) => s.quests?.active);
  const bag = useUiState((s) => s.inventory?.bag);
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState<MaterialId | null>(null);
  const wanted = questMaterials(Object.keys(active ?? {}));
  const fits = (id: MaterialId) => (!craft || materialCrafts(id).has(craft)) && (!find || hit(MATERIALS[id].name, find));
  const shown = (id: MaterialId) => fits(id) && (all || !!find || !!pouch[id] || !!wanted[id]);
  const groups = MATERIAL_GROUPS.map((g) => ({ ...g, ids: g.ids.filter(shown) })).filter((g) => g.ids.length > 0);
  const scrap = (bag ?? []).flatMap((s, i) => {
    const gives = s && SALVAGE[s.id];
    if (!s || !gives) return [];
    const ids = MATERIAL_IDS.filter((id) => gives[id]);
    return ids.some(fits) || (find && hit(ITEMS[s.id]!.name, find)) ? [{ s, i, haul: Object.fromEntries(ids.map((id) => [id, gives[id]! * s.n])) as Pouch }] : [];
  });
  const first = groups[0]?.ids[0] ?? null;
  const chosen = picked && groups.some((g) => g.ids.includes(picked)) ? picked : first;
  const kinds = MATERIAL_IDS.filter((id) => pouch[id]).length;
  return (
    <div className="stock">
      <div className="stock-list">
        <label className="muted">
          <input type="checkbox" checked={all} onChange={(e) => { setAll(e.target.checked); e.target.blur(); }} /> Vis også det, du mangler (du har {kinds} af {MATERIAL_IDS.length} slags)
        </label>
        {groups.length === 0 && <div className="muted">{kinds === 0 ? "Materialepungen er tom. Sæt flueben ovenfor for at se, hvad der findes, og hvor du finder det." : "Du har ikke noget, der passer."}</div>}
        {groups.map((g) => (
          <section key={g.id}>
            <h4 className="spell-section">{g.name}</h4>
            <div className="stock-grid">
              {g.ids.map((id) => {
                const n = pouch[id] ?? 0;
                return (
                  <button key={id} type="button" className={`stock-tile ${id === chosen ? "on" : ""} ${n ? "" : "none"}`} onClick={() => setPicked(id)}>
                    <MaterialIcon id={id} />
                    <span className="stock-count">{n}</span>
                    {wanted[id] && <span className={`stock-quest ${n >= wanted[id] ? "ready" : ""}`}>!</span>}
                    <span className="stock-name">{MATERIALS[id].name}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
        {scrap.length > 0 && (
          <section>
            <h4 className="spell-section">Skrammel i tasken, der kan skilles ad</h4>
            {scrap.map(({ s, i, haul }) => (
              <div key={i} className="stock-row">
                <ItemIcon id={s.id} n={s.n} />
                <div>
                  <div>{ITEMS[s.id]!.name}</div>
                  <div className="muted">Giver {materialText(haul)}{game.questWants(s.id) ? ". En quest skal bruge det" : ""}</div>
                </div>
                <button type="button" className="craft-button" onClick={() => (!game.questWants(s.id) || window.confirm(`Du har en quest, der skal bruge ${lower(ITEMS[s.id]!.name)}. Skil dem ad alligevel?`)) && game.craftAction({ op: "salvage", i })}>
                  Skil ad
                </button>
              </div>
            ))}
          </section>
        )}
      </div>
      {chosen && <Details id={chosen} n={pouch[chosen] ?? 0} wanted={wanted[chosen]} pouch={pouch} />}
    </div>
  );
}

/** Hvor det findes, og hvad det bruges til. */
function Details({ id, n, wanted, pouch }: { id: MaterialId; n: number; wanted?: number; pouch: Pouch }) {
  const crafts = useUiState((s) => s.skills?.crafts);
  // Siger flere fag det samme, står de på én linje.
  const uses = new Map<string, string[]>();
  for (const u of materialUses(id)) uses.set(u.text, [...(uses.get(u.text) ?? []), CRAFTS[u.craft].name]);
  const ready = craftPlans(pouch, crafts).filter((p) => p.options.some((o) => o.times > 0 && o.cost[id]));
  return (
    <div className="stock-details">
      <div className="stock-head">
        <MaterialIcon id={id} size={44} />
        <div>
          <strong>{MATERIALS[id].name}</strong>
          <div className="muted">{n ? `Du har ${n}` : "Du har ikke noget"}</div>
        </div>
      </div>
      <div className="muted">{MATERIALS[id].text}</div>
      {Object.hasOwn(RARE, id) && <div className="rare-text">{RARE[id as keyof typeof RARE].trait}</div>}
      {wanted && <div className="lesson-new">En quest skal bruge {wanted}. Du har {Math.min(n, wanted)}.</div>}
      <h4 className="spell-section">Her finder du det</h4>
      <dl>
        {materialSources(id).map((s) => (
          <div key={s.text}>
            <dt>{SOURCE_NAMES[s.kind]}</dt>
            <dd>{s.text}</dd>
          </div>
        ))}
      </dl>
      <h4 className="spell-section">Det bruges til</h4>
      <dl>
        {[...uses].map(([text, names]) => (
          <div key={text}>
            <dt>{names.map((n, i) => (i ? lower(n) : n)).join(", ")}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      {uses.size === 0 && <div className="muted">Ingen opskrift bruger det endnu.</div>}
      {ready.length > 0 && <div className="stat-line">Du har nok til: {ready.slice(0, 8).map((p) => lower(p.name)).join(", ")}{ready.length > 8 ? ` og ${ready.length - 8} til` : ""}</div>}
    </div>
  );
}

function ItemIcon({ id, n = 1, made }: { id: ItemId; n?: number; made?: Made }) {
  const icon = useItemIcon(id);
  return (
    <span className={`item-slot rarity-${ITEMS[id]?.rarity ?? "common"}`}>
      {icon && <img src={icon} alt="" />}
      {made && <span className={`quality-mark quality-${made.q}`} />}
      {n > 1 && <span className="item-count">{n}</span>}
    </span>
  );
}

interface Piece {
  key: string;
  id: ItemId;
  n: number;
  made?: Made;
  /** Pladsen i tasken; mangler, når man har den på. */
  i?: number;
}

/** Det, der er lavet i hånden: udstyret med alt, hvad der er lagt i det, og måltider og brygge. */
function MadeTab({ find, game }: { find: string; game: Game }) {
  const inventory = useUiState((s) => s.inventory)!;
  const self = useUiState((s) => s.self);
  const [hover, setHover] = useState<(Piece & { x: number; y: number }) | null>(null);
  const worn = EQUIP_SLOTS.flatMap((slot): Piece[] => {
    const id = inventory.equipment[slot];
    return id ? [{ key: slot, id, n: 1, made: inventory.made?.[slot] }] : [];
  });
  const bags = (inventory.bags ?? []).map((id, i): Piece => ({ key: `bag${i}`, id, n: 1 }));
  const carried = inventory.bag.flatMap((s, i): Piece[] => (s ? [{ key: `${i}`, id: s.id, n: s.n, made: s.made, i }] : []));
  const pieces = [...worn, ...bags, ...carried]
    .filter((p) => isCraftItem(p.id, p.made) && (!find || hit(`${itemTitle(p.id, p.made)} ${p.made ? `${QUALITY_NAMES[p.made.q]} ${p.made.by}` : ""}`, find)))
    .sort((a, b) => Number(a.i !== undefined) - Number(b.i !== undefined) || (b.made?.q ?? -1) - (a.made?.q ?? -1) || ITEMS[b.id]!.level - ITEMS[a.id]!.level);
  const kind = (p: Piece) => (ITEMS[p.id]!.kind === "equipment" ? "gear" : ITEMS[p.id]!.tonic?.slot === "food" ? "food" : p.id.startsWith("brew_") ? "brew" : "other");
  const section = (name: string, want: ReturnType<typeof kind>): ReactNode => {
    const own = pieces.filter((p) => kind(p) === want);
    if (own.length === 0) return null;
    return (
      <section>
        <h4 className="spell-section">{name}</h4>
        {own.map((p) => {
          const def = ITEMS[p.id]!;
          const { made } = p;
          const stats = def.tonic ? tonicStats(p.id, made?.q ?? 1) : statsOf(p.id, made);
          const over = (e: MouseEvent) => setHover({ ...p, x: e.clientX, y: e.clientY });
          const verb = want === "gear" ? (self && !equipProblem(def, self.model, self.level) ? "Tag på" : null) : want === "food" ? "Spis" : want === "brew" ? "Drik" : null;
          return (
            <div key={p.key} className="stock-row">
              <span onMouseMove={over} onMouseLeave={() => setHover(null)}>
                <ItemIcon id={p.id} n={p.n} made={made} />
              </span>
              <div>
                <div>
                  <strong onMouseMove={over} onMouseLeave={() => setHover(null)} className={made?.by ? `quality-text quality-${made.q}` : ""}>{itemTitle(p.id, made)}</strong> {p.i === undefined && <span className="stock-worn">på dig</span>}
                </div>
                {made?.by && <div className="muted">{madeText(p.id, made)}</div>}
                {Object.keys(stats).length > 0 ? <div className="stat-line">{statLine(stats)}</div> : <div className="muted">{def.description}</div>}
                {made?.rare && <div className="rare-text">{MATERIALS[made.rare].name}: {lower(RARE[made.rare].trait)}</div>}
                {made?.gem && <div className="gem-text">Indfattet {GEM[made.gem.id].name}, {lower(QUALITY_NAMES[made.gem.q])} slebet</div>}
                {made?.rune && <div className="rune-text">{runeText(made.rune)}</div>}
              </div>
              {p.i !== undefined && verb && (
                <button type="button" className="craft-button" onClick={() => { setHover(null); game.inventoryAction({ op: "use", i: p.i! }); }}>
                  {verb}
                </button>
              )}
            </div>
          );
        })}
      </section>
    );
  };
  return (
    <div className="stock-list made-list">
      {pieces.length === 0 && <div className="muted">{find ? "Du har ikke noget, der passer." : "Du har ikke noget håndlavet på dig. Det, du laver ved et værksted, kommer til at stå her."}</div>}
      {section("Udstyr", "gear")}
      {section("Mad", "food")}
      {section("Bryg", "brew")}
      {section("Andet", "other")}
      {hover && <ItemTooltip id={hover.id} made={hover.made} x={hover.x} y={hover.y} compare={hover.i !== undefined} />}
    </div>
  );
}

/** Opskrifterne, holdt op mod pungen: det, der rækker, og det, der kun mangler én ting. */
function PlanTab({ pouch, craft, find }: { pouch: Pouch; craft: CraftId | null; find: string }) {
  const crafts = useUiState((s) => s.skills?.crafts);
  const plans = craftPlans(pouch, crafts).filter((p) => (!craft || p.craft === craft) && (!find || hit(p.name, find)));
  const can = plans.filter((p) => p.options.some((o) => o.times > 0));
  const [hover, setHover] = useState<PlanHover | null>(null);
  const over = (plan: Plan, one?: Option) => ({
    onMouseMove: (e: MouseEvent) => setHover({ plan, one, x: e.clientX, y: e.clientY }),
    onMouseLeave: () => setHover(null),
  });
  const near = plans.filter((p) => !can.includes(p) && p.options.some((o) => Object.keys(o.lacks).length === 1));
  const byCraft = (list: Plan[], row: (p: Plan) => ReactNode) =>
    CRAFT_IDS.filter((id) => list.some((p) => p.craft === id)).map((id) => (
      <section key={id}>
        <h4 className="spell-section">{CRAFTS[id].name}</h4>
        {list.filter((p) => p.craft === id).map(row)}
      </section>
    ));
  return (
    <div className="stock-list made-list">
      {craft && <LevelBar craft={craft} p={crafts?.[craft] ?? emptyCraft()} />}
      <div className="muted">Her står de opskrifter, du er dygtig nok til. Selve arbejdet foregår ved fagets værksted{craft === "cooking" || !craft ? ", og mad kan også laves ved et lejrbål" : ""}.</div>
      {can.length === 0 && <div className="muted">Lige nu rækker dine materialer ikke til noget.</div>}
      {byCraft(can, (p) => (
        <div key={p.key} className="plan">
          <span className="plan-name" {...over(p)}>{p.name}</span>
          <span className="plan-options">
            {p.options.filter((o) => o.times > 0).map((o) => (
              <span key={o.base ?? ""} className="plan-name" {...over(p, o)}>
                {o.base && `${o.base} `}
                <strong>{o.times}×</strong>
              </span>
            ))}
          </span>
        </div>
      ))}
      {near.length > 0 && <h3 className="plan-near">Mangler kun én ting</h3>}
      {byCraft(near, (p) => {
        const o = p.options.filter((q) => Object.keys(q.lacks).length === 1).sort((a, b) => Object.values(a.lacks)[0]! - Object.values(b.lacks)[0]!)[0]!;
        return (
          <div key={p.key} className="plan">
            <span className="plan-name" {...over(p, o)}>{p.name}{o.base ? ` af ${o.base}` : ""}</span>
            <span className="lacking">mangler {materialText(o.lacks)}</span>
          </div>
        );
      })}
      {hover && <PlanTooltip {...hover} />}
    </div>
  );
}

interface PlanHover {
  plan: Plan;
  /** Det råstof, musen er over; ellers vises alle dem, man kan vælge. */
  one?: Option;
  x: number;
  y: number;
}

/** Det, man får ud af opskriften. Tallene er for god kvalitet. */
function PlanTooltip({ plan, one, x, y }: PlanHover) {
  const def = plan.item ? ITEMS[plan.item] : undefined;
  const only = one ?? (plan.options.length === 1 ? plan.options[0] : undefined);
  const madeOf = (o: Option): Made => ({ q: 1, by: "", ...(isStuff(o.stuff) ? { metal: o.stuff } : {}) });
  const cost = only && `Koster ${materialText(only.cost)}`;
  if (def && only) {
    const good = def.kind === "equipment" || def.tonic;
    return <ItemTooltip id={def.id} made={good ? madeOf(only) : undefined} x={x} y={y} hint={good ? `${cost}. Tallene er for god kvalitet.` : cost} />;
  }
  const left = x + 320 > window.innerWidth ? Math.max(4, x - 316) : x + 16;
  return (
    <div className="item-tooltips" style={{ left, top: Math.min(y + 16, window.innerHeight - 260) }}>
      <div className="item-tooltip plan-tooltip">
        <div className={`tooltip-name rarity-${def?.rarity ?? "common"}`}>{plan.name}</div>
        {def?.kind === "equipment" && (
          <div className="muted">
            {def.slot && ITEM_SLOT_NAMES[def.slot]}
            {def.twoHanded ? " · tohånds" : ""} · fra niveau {def.level}
          </div>
        )}
        {def?.kind === "equipment"
          ? plan.options.map((o) => (
              <div key={o.base}>
                {def.name} af {o.base}
                <div className="stat-line">{statLine(statsOf(def.id, madeOf(o)))}</div>
              </div>
            ))
          : <div>{plan.text ?? def?.description}</div>}
        <div className="muted">{def?.kind === "equipment" ? "Tallene er for god kvalitet. Hold musen over et råstof for at sammenligne med det, du har på." : cost}</div>
      </div>
    </div>
  );
}
