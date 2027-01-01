import { Fragment, useState } from "react";
import {
  ABILITIES,
  CLASSES,
  RESOURCE_NAMES,
  SPECS,
  SPEC_LEVEL,
  STATUSES,
  castCost,
  isRangedAbility,
  MIN_RANGED_DISTANCE,
  FORMULA_MODS,
  QUALITY_NAMES,
  wildName,
  isSpecId,
  type AbilityDef,
  type AbilityId,
  hasLines,
  LINE_IDS,
  LINES,
  LINE_LEVEL,
  lineTitle,
  freePoints,
} from "@onlinerpg/shared";
import { TYPE_NAMES, abilityType } from "./abilityType";
import { CrossStyles } from "./Training";
import { activeLines, myAbilities, openingText, originText } from "./lineInfo";
import type { Game } from "../game";
import { KIND_NAMES, STATUS_TARGETS } from "./Hud";
import { useUiState } from "./store";
import { GameWindow } from "./GameWindow";
import { DEFAULT_SPELL_FILTER, filterSpells, type SpellFilter, type SpellKind, type SpellSort } from "./spellbookFilter";

/** Bogens bredde, før den er tegnet første gang (som i styles.css). */
const BOOK_WIDTH = 720;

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

/** Én linje i listen: segl, navn og de vigtigste tal. Kan trækkes til handlingslinjen. */
function Row({ id, selected, onBar, onSelect }: { id: AbilityId; selected: boolean; onBar: boolean; onSelect: () => void }) {
  const a = ABILITIES[id];
  const summary = [
    a.cast ? `${num(a.cast)} s cast` : "øjeblikkelig",
    a.range > 0 ? `${a.range} m` : "på dig selv",
    a.cooldown > 0 ? `${a.cooldown} s nedkøling` : null,
  ].filter(Boolean);
  return (
    <li
      className={`spell-row${selected ? " selected" : ""}`}
      draggable={!a.on}
      onClick={onSelect}
      onDragStart={(e) => e.dataTransfer.setData("text/ability", JSON.stringify({ id, from: null }))}
    >
      <Sigil a={a} />
      <span className="spell-row-text">
        <span className="spell-row-name">
          {a.name}
          {!onBar && <span className="spell-new" data-tip="Ikke på handlingslinjen endnu">ny</span>}
        </span>
        <span className="spell-row-summary">{summary.join(" · ")}</span>
      </span>
      <span className="spell-level" data-tip={a.line || a.cross ? "Trin i linjen" : "Lært på niveau"}>{a.line || a.cross ? "trin" : "niv."} {a.level}</span>
    </li>
  );
}

/** Højre side: alt om den valgte evne. */
function Details({ id }: { id: AbilityId }) {
  const formulas = useUiState((s) => s.skills?.formulas);
  const self = useUiState((s) => s.self);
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
      <div className="tooltip-hint">{a.on ? "Kæden har ingen egen knap." : "Træk evnen til handlingslinjen for at bruge den."}</div>
    </div>
  );
}

/**
 * Evnebogen (P): kun de evner, man har lært. Evner fra et højere niveau og fra
 * andre specialiseringer vises ikke, så bogen ikke røber, hvad der kommer.
 */
export function Spellbook({ game }: { game: Game }) {
  const open = useUiState((s) => s.spellbookOpen);
  const self = useUiState((s) => s.self);
  const bar = useUiState((s) => s.bar);
  const skills = useUiState((s) => s.skills);
  const trial = useUiState((s) => s.trial);
  const [picked, setPicked] = useState<AbilityId | null>(null);
  const [filter, setFilter] = useState<SpellFilter>(DEFAULT_SPELL_FILTER);
  if (!open || !self) return null;
  const spec = isSpecId(self.spec) ? self.spec : null;
  const known = filterSpells(myAbilities({ self, skills, trial }), filter);
  const lines = hasLines(self.model) ? activeLines({ skills, trial }) : undefined;
  const classIds = known.filter((id) => !ABILITIES[id].spec && !ABILITIES[id].line && !ABILITIES[id].cross);
  const specIds = known.filter((id) => ABILITIES[id].spec);
  const selected = picked && known.includes(picked) ? picked : known[0];
  const set = (patch: Partial<SpellFilter>) => setFilter((f) => ({ ...f, ...patch }));
  const section = (title: string, ids: AbilityId[]) =>
    ids.length > 0 && (
      <>
        <h4 className="spell-section">{title}</h4>
        <ul className="spell-rows">
          {ids.map((id) => (
            <Row key={id} id={id} selected={id === selected} onBar={bar.includes(ABILITIES[id].on ?? id)} onSelect={() => setPicked(id)} />
          ))}
        </ul>
      </>
    );
  return (
    <GameWindow
      id="spellbook"
      className="spellbook"
      title={`Evnebog · ${CLASSES[self.model].name}`}
      initial={() => ({ x: 12, y: 100 })}
      width={BOOK_WIDTH}
      onClose={() => game.toggleSpellbook(false)}
    >
      <div className="spellbook-toolbar">
        <input
          type="search"
          className="spell-search"
          placeholder="Søg efter evne…"
          value={filter.text}
          onChange={(e) => set({ text: e.target.value })}
        />
        <div className="spell-kinds" role="radiogroup" aria-label="Type">
          {([null, "damage", "heal", "buff"] as Array<SpellKind | null>).map((k) => (
            <button
              key={k ?? "all"}
              type="button"
              role="radio"
              aria-checked={filter.kind === k}
              className={`spell-kind${filter.kind === k ? " on" : ""}${k ? ` kind-${k}` : ""}`}
              onClick={() => set({ kind: k })}
            >
              {k ? KIND_NAMES[k] : "Alle"}
            </button>
          ))}
        </div>
        <label className="spell-sort">
          Sortér
          <select value={filter.sort} onChange={(e) => set({ sort: e.target.value as SpellSort })}>
            <option value="level">Niveau</option>
            <option value="name">Navn</option>
            <option value="kind">Type</option>
          </select>
        </label>
      </div>
      <div className="spellbook-pages">
        <div className="spellbook-page spellbook-list">
          {section(CLASSES[self.model].name, classIds)}
          {spec && section(SPECS[spec].name, specIds)}
          {lines && LINE_IDS.map((l) => <Fragment key={l}>{section(`${LINES[l].name} · trin ${lines.ranks[l]}`, known.filter((id) => ABILITIES[id].line === l))}</Fragment>)}
          {lines && section("Krydsstile", known.filter((id) => ABILITIES[id].cross))}
          {known.length === 0 && <div className="muted">Ingen evner passer til søgningen.</div>}
        </div>
        <div className="spellbook-page">
          {selected && <Details id={selected} />}
          {lines ? (
            <div className="spell-passive">
              <div className="spell-section">Linjer{lineTitle(lines.ranks) && ` · ${lineTitle(lines.ranks)}`}</div>
              {LINE_IDS.filter((l) => lines.ranks[l] > 0).map((l) => (
                <div key={l}>{LINES[l].name}: {LINES[l].passive(lines.ranks[l])}</div>
              ))}
              {self.level >= LINE_LEVEL && !trial && <div className="muted">{freePoints(lines.ranks, self.level)} point tilbage. Træn hos Torvald eller Thora.</div>}
              <div className="spell-section">Krydsstile</div>
              <CrossStyles ranks={lines.ranks} found={lines.found} />
            </div>
          ) : spec ? (
            <div className="spell-passive">
              <div className="spell-section">Passiv · {SPECS[spec].name}</div>
              <div>{SPECS[spec].passiveText}</div>
            </div>
          ) : (
            self.level >= SPEC_LEVEL && (
              <div className="spell-passive muted">Du kan vælge en vej hos din klasses træner.</div>
            )
          )}
        </div>
      </div>
    </GameWindow>
  );
}
