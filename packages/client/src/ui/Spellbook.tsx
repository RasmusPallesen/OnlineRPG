import { useState } from "react";
import {
  ABILITIES,
  CLASSES,
  CROSS_RANK,
  CROSS_RIDDLES,
  FORMULA_MODS,
  LINES,
  LINE_LEVEL,
  LINE_MAX_RANK,
  MIN_RANGED_DISTANCE,
  QUALITY_NAMES,
  RESOURCE_NAMES,
  STATUSES,
  castCost,
  crossReady,
  freePoints,
  isRangedAbility,
  lineTitle,
  noRanks,
  wildName,
  type AbilityDef,
  type AbilityId,
} from "@onlinerpg/shared";
import { TYPE_NAMES, abilityType, type AbilityType } from "./abilityType";
import { activeLines, myAbilities, openingText, originText } from "./lineInfo";
import type { Game } from "../game";
import { STATUS_TARGETS } from "./Hud";
import { useUiState } from "./store";
import { GameWindow } from "./GameWindow";
import { DEFAULT_SPELL_FILTER, chainsOf, matches, opensFor, parentOf, sectionsOf, type SpellFilter } from "./spellbookFilter";

/** Bogens bredde, før den er tegnet første gang (som i styles.css). */
const BOOK_WIDTH = 900;

/** Tal med dansk decimalkomma (1,5 s). */
const num = (n: number) => n.toLocaleString("da-DK");

/** Et lille tegn for evnens slags, vist i det farvede segl. */
const KIND_GLYPHS = { damage: "⚔", heal: "✚", buff: "✦" } as const;

function Sigil({ a, big = false }: { a: AbilityDef; big?: boolean }) {
  return (
    <span className={`spell-sigil type-${abilityType(a)}${big ? " sigil-big" : ""}`} aria-hidden>
      {KIND_GLYPHS[a.kind]}
    </span>
  );
}

/** En evne på siden: type (farve), navn og om den er klar til brug. Lærte evner kan trækkes til handlingslinjen. */
function Tile({ id, selected, learned, onBar, follows, onSelect }: { id: AbilityId; selected: boolean; learned: boolean; onBar: boolean; follows: boolean; onSelect: () => void }) {
  const ready = useUiState((s) => s.open.includes(id));
  const a = ABILITIES[id];
  const need = openingText(a);
  const tip = `${a.description}${need ? ` Kan bruges ${need}.` : ""}${learned ? "" : ` Kræver trin ${a.level}.`}`;
  return (
    <button
      type="button"
      className={`spell-tile type-${abilityType(a)}${selected ? " selected" : ""}${learned ? "" : " unlearned"}${ready ? " ready" : ""}`}
      aria-pressed={selected}
      data-tip={tip}
      draggable={learned && !a.on}
      onClick={onSelect}
      onDragStart={(e) => e.dataTransfer.setData("text/ability", JSON.stringify({ id, from: null }))}
    >
      {follows && <span className="tile-follows" aria-label="følger op på">›</span>}
      <span className="tile-glyph" aria-hidden>{KIND_GLYPHS[a.kind]}</span>
      <span className="tile-name">{a.name}</span>
      {!learned ? <small>{a.level}</small> : !onBar && <span className="tile-new" aria-label="Ikke på handlingslinjen" />}
    </button>
  );
}

/** En krydsstil, man endnu ikke har fundet. */
function Unknown({ id, ready, selected, onSelect }: { id: AbilityId; ready: boolean; selected: boolean; onSelect: () => void }) {
  return (
    <button type="button" className={`spell-tile unfound${selected ? " selected" : ""}${ready ? "" : " unlearned"}`} aria-pressed={selected} onClick={onSelect}>
      <span className="tile-glyph" aria-hidden>?</span>
      <span className="tile-name">{ABILITIES[id].cross!.map((l) => LINES[l].name).join(" + ")}</span>
    </button>
  );
}

/** Gåden om en krydsstil, man ikke har fundet. */
function Riddle({ id, ready }: { id: AbilityId; ready: boolean }) {
  const names = ABILITIES[id].cross!.map((l) => LINES[l].name);
  return (
    <div className="spell-details">
      <div className="spell-details-name">Ukendt krydsstil</div>
      <div className="muted">{names.join(" + ")}</div>
      {ready ? (
        <>
          <div className="riddle">»{CROSS_RIDDLES[id]}«</div>
          <div className="tooltip-hint">Gør det, gåden beskriver, i en kamp. Så kender du stilen for altid.</div>
        </>
      ) : (
        <div>Kræver trin {CROSS_RANK} i både {names.join(" og ")}.</div>
      )}
    </div>
  );
}

/** Højre side: alt om den valgte evne. */
function Details({ id, learned }: { id: AbilityId; learned: boolean }) {
  const formulas = useUiState((s) => s.skills?.formulas);
  const self = useUiState((s) => s.self);
  const found = useUiState((s) => s.skills?.lines?.found);
  if (!self) return null;
  const a = ABILITIES[id];
  const resource = RESOURCE_NAMES[CLASSES[self.model].resource].toLowerCase();
  const cost = castCost(a, self.model, self.level, formulas);
  const formula = formulas?.[id];
  const rows: Array<[string, string]> = [
    ...(formula ? ([["Omskrevet", `${FORMULA_MODS[formula.mod].name} (${QUALITY_NAMES[formula.q].toLocaleLowerCase("da")}, ${wildName(formula.wild)})`]] as Array<[string, string]>) : []),
    ["Pris", cost > 0 ? `${cost} ${resource}` : "gratis"],
    ["Casttid", a.cast ? `${num(a.cast)} s` : "øjeblikkelig"],
    ["Rækkevidde", a.range > 0 ? `${isRangedAbility(a) ? `${MIN_RANGED_DISTANCE}–` : ""}${a.range} m` : "dig selv"],
  ];
  if (a.radius) rows.push(["Område", `${a.radius} m`]);
  if (a.cooldown > 0) rows.push(["Nedkøling", `${a.cooldown} s`]);
  if (a.power[1] > 0) rows.push([a.kind === "heal" ? "Helbreder" : "Skade", `${a.power[0]}–${a.power[1]}`]);
  // Krydsstile, man ikke har fundet, skal ikke røbes her.
  const opens = opensFor(id, self.model).filter((o) => !ABILITIES[o].cross || found?.includes(o));
  return (
    <div className="spell-details">
      <div className="spell-details-head">
        <Sigil a={a} big />
        <div>
          <div className="spell-details-name">{a.name}</div>
          <div className="muted">
            <span className={`type-text type-${abilityType(a)}`}>{TYPE_NAMES[abilityType(a)]}</span> · {originText(a)}
          </div>
        </div>
      </div>
      <div className="spell-description">{a.description}</div>
      {a.opening && <div className="opening-text">Åbning: {openingText(a)}.{a.on ? ` Afløser ${ABILITIES[a.on].name} på knappen, når den er klar.` : ""}</div>}
      {opens.length > 0 && <div>Åbner for {opens.map((o) => ABILITIES[o].name).join(", ")}.</div>}
      <table className="spell-stats">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td>{k}</td>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {a.apply?.map((ap) => {
        const st = STATUSES[ap.status];
        return (
          <div key={`${ap.status}${ap.to}`} className="stat-line">
            {st.name} {STATUS_TARGETS[ap.to]} i {ap.duration ?? st.duration} s
          </div>
        );
      })}
      <div className="tooltip-hint">{!learned ? `Læres på trin ${a.level} i ${a.line ? LINES[a.line].name : "begge linjer"}.` : a.on ? `Har ingen egen knap: den kommer frem på ${ABILITIES[a.on].name}.` : "Træk evnen til handlingslinjen for at bruge den."}</div>
    </div>
  );
}

/** Typerne, farverne står for. Et klik viser kun den ene. */
function TypeFilter({ types, value, onChange }: { types: readonly AbilityType[]; value: AbilityType | null; onChange: (t: AbilityType | null) => void }) {
  return (
    <div className="spell-types" role="group" aria-label="Type">
      {types.map((t) => (
        <button key={t} type="button" aria-pressed={value === t} className={`spell-type type-${t}`} onClick={() => onChange(value === t ? null : t)}>
          {TYPE_NAMES[t]}
        </button>
      ))}
    </div>
  );
}

/**
 * Evnebogen (P, 6.187): alt på én side. Klassens egne evner øverst, så de fire linjer med deres kæder i rækkefølge, så
 * krydsstilene. Linjernes kommende evner står nedtonet med det trin, de kræver; klassens egne vises først, når de er lært.
 */
export function Spellbook({ game }: { game: Game }) {
  const open = useUiState((s) => s.spellbookOpen);
  const self = useUiState((s) => s.self);
  const bar = useUiState((s) => s.bar);
  const skills = useUiState((s) => s.skills);
  const trial = useUiState((s) => s.trial);
  const [picked, setPicked] = useState<AbilityId | null>(null);
  const [filter, setFilter] = useState<SpellFilter>(DEFAULT_SPELL_FILTER);
  const [coming, setComing] = useState(true);
  if (!open || !self) return null;
  const known = new Set(myAbilities({ self, skills, trial }));
  const lines = activeLines({ skills, trial }) ?? { ranks: noRanks(), found: [] };
  const found = (id: AbilityId) => lines.found.includes(id);
  const all = sectionsOf(self.model, [...known]);
  const types = (Object.keys(TYPE_NAMES) as AbilityType[]).filter((t) => all.some((s) => s.ids.some((id) => (s.key !== "cross" || found(id)) && abilityType(ABILITIES[id]) === t)));
  // En gåde har hverken navn eller type at søge på.
  const filtering = filter.type !== null || filter.text.trim() !== "";
  const sections = all
    .map((s) => ({ ...s, ids: s.ids.filter((id) => (s.key === "cross" && !found(id) ? !filtering : matches(id, filter)) && (coming || known.has(id))) }))
    .filter((s) => s.ids.length > 0);
  const shown = sections.flatMap((s) => s.ids);
  const selected = picked && shown.includes(picked) ? picked : shown.find((id) => known.has(id)) ?? shown[0];
  const secret = selected && ABILITIES[selected].cross && !found(selected);
  const left = freePoints(lines.ranks, self.level);
  const title = lineTitle(lines.ranks);
  const tile = (id: AbilityId, follows: boolean) =>
    ABILITIES[id].cross && !found(id) ? (
      <Unknown key={id} id={id} ready={crossReady(id, lines.ranks)} selected={id === selected} onSelect={() => setPicked(id)} />
    ) : (
      <Tile key={id} id={id} learned={known.has(id)} selected={id === selected} onBar={bar.includes(ABILITIES[id].on ?? id)} follows={follows} onSelect={() => setPicked(id)} />
    );
  return (
    <GameWindow
      id="spellbook"
      className="spellbook"
      title={`Evnebog · ${title || CLASSES[self.model].name}`}
      initial={() => ({ x: 12, y: 60 })}
      width={BOOK_WIDTH}
      onClose={() => game.toggleSpellbook(false)}
    >
      <div className="spellbook-toolbar">
        <input type="search" className="spell-search" placeholder="Søg efter evne…" value={filter.text} onChange={(e) => setFilter({ ...filter, text: e.target.value })} />
        <label className="spell-coming">
          <input type="checkbox" checked={coming} onChange={(e) => setComing(e.target.checked)} /> Vis kommende
        </label>
        {self.level >= LINE_LEVEL && left > 0 && !trial && <span className="spell-points" data-tip="Træn hos Torvald i Lindevang eller Thora i Floddal">{left} point tilbage</span>}
      </div>
      <TypeFilter types={types} value={filter.type} onChange={(type) => setFilter({ ...filter, type })} />
      <div className="spellbook-pages">
        <div className="spellbook-list">
          {sections.map(({ key, ids }) => {
            const line = key === "class" || key === "cross" ? null : key;
            return (
              <section key={key} className={`spell-band line-${key}`}>
                <header>
                  <h4>{line ? LINES[line].name : key === "class" ? CLASSES[self.model].name : "Krydsstile"}</h4>
                  {line && <span className="line-rank">{lines.ranks[line]}</span>}
                  {line && <div className="line-track"><div style={{ width: `${(lines.ranks[line] / LINE_MAX_RANK) * 100}%` }} /></div>}
                  <span className="muted">{line ? (lines.ranks[line] > 0 ? LINES[line].passive(lines.ranks[line]) : LINES[line].description) : key === "class" ? "Kan alle i din klasse" : `Trin ${CROSS_RANK} i to linjer, og gåden løst i kamp`}</span>
                </header>
                <div className="spell-chains">
                  {chainsOf(ids).map((chain) => (
                    <div key={chain[0]} className={`spell-chain${chain.length > 1 ? " linked" : ""}`}>
                      {chain.map((id) => tile(id, parentOf(ABILITIES[id]) !== null && key !== "cross"))}
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
          {sections.length === 0 && <div className="muted">Ingen evner passer til søgningen.</div>}
        </div>
        <div className="spellbook-page">
          {selected && (secret ? <Riddle id={selected} ready={crossReady(selected, lines.ranks)} /> : <Details id={selected} learned={known.has(selected)} />)}
        </div>
      </div>
    </GameWindow>
  );
}
