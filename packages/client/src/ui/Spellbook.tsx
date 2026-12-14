import { useEffect, useRef, useState } from "react";
import {
  ABILITIES,
  CLASSES,
  RESOURCE_NAMES,
  SPECS,
  SPEC_LEVEL,
  STATUSES,
  abilityCost,
  isSpecId,
  knownAbilities,
  type AbilityDef,
  type AbilityId,
} from "@onlinerpg/shared";
import type { Game } from "../game";
import { KIND_NAMES, STATUS_TARGETS } from "./Hud";
import { useUiState } from "./store";
import { useDrag } from "./useDrag";
import { clampWindow, loadSpellbookWindow, saveSpellbookWindow, type SpellbookWindow } from "./spellbookWindow";
import { DEFAULT_SPELL_FILTER, filterSpells, type SpellFilter, type SpellKind, type SpellSort } from "./spellbookFilter";

/** Bogens bredde, før den er tegnet første gang (som i styles.css). */
const BOOK_WIDTH = 720;

/** Tal med dansk decimalkomma (1,5 s). */
const num = (n: number) => n.toLocaleString("da-DK");

/** Et lille tegn for evnens slags, vist i det farvede segl. */
const KIND_GLYPHS = { damage: "⚔", heal: "✚", buff: "✦" } as const;

function Sigil({ a, big = false }: { a: AbilityDef; big?: boolean }) {
  return (
    <span className={`spell-sigil sigil-${a.kind}${big ? " sigil-big" : ""}`} aria-hidden>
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
      draggable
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
      <span className="spell-level" data-tip="Lært på niveau">niv. {a.level}</span>
    </li>
  );
}

/** Højre side: alt om den valgte evne. */
function Details({ id }: { id: AbilityId }) {
  const self = useUiState((s) => s.self);
  if (!self) return null;
  const a = ABILITIES[id];
  const resource = RESOURCE_NAMES[CLASSES[self.model].resource].toLowerCase();
  const cost = abilityCost(a, self.model, self.level);
  const rows: Array<[string, string]> = [
    ["Pris", cost > 0 ? `${cost} ${resource}` : "gratis"],
    ["Casttid", a.cast ? `${num(a.cast)} s` : "øjeblikkelig"],
    ["Rækkevidde", a.range > 0 ? `${a.range} m` : "dig selv"],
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
            {KIND_NAMES[a.kind]}
            {a.spec ? ` · ${SPECS[a.spec].name}` : ""} · lært på niveau {a.level}
          </div>
        </div>
      </div>
      <div className="spell-description">{a.description}</div>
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
      <div className="tooltip-hint">Træk evnen til handlingslinjen for at bruge den.</div>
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
  const [picked, setPicked] = useState<AbilityId | null>(null);
  const [filter, setFilter] = useState<SpellFilter>(DEFAULT_SPELL_FILTER);
  const [win, setWin] = useState<SpellbookWindow>(loadSpellbookWindow);
  const start = useRef(win);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => saveSpellbookWindow(win), [win]);
  const width = panel.current?.offsetWidth ?? BOOK_WIDTH;
  const place = (w: SpellbookWindow) => setWin(clampWindow(w, width, window.innerWidth, window.innerHeight));
  const drag = useDrag(
    (dx, dy) => place({ ...start.current, x: start.current.x + dx, y: start.current.y + dy }),
    () => (start.current = win),
  );
  if (!open || !self) return null;
  const pos = clampWindow(win, width, window.innerWidth, window.innerHeight);
  const toggleMin = () => setWin((w) => ({ ...w, minimized: !w.minimized }));
  const spec = isSpecId(self.spec) ? self.spec : null;
  const known = filterSpells(knownAbilities(self.model, self.level, spec), filter);
  const classIds = known.filter((id) => !ABILITIES[id].spec);
  const specIds = known.filter((id) => ABILITIES[id].spec);
  const selected = picked && known.includes(picked) ? picked : known[0];
  const set = (patch: Partial<SpellFilter>) => setFilter((f) => ({ ...f, ...patch }));
  const section = (title: string, ids: AbilityId[]) =>
    ids.length > 0 && (
      <>
        <h4 className="spell-section">{title}</h4>
        <ul className="spell-rows">
          {ids.map((id) => (
            <Row key={id} id={id} selected={id === selected} onBar={bar.includes(id)} onSelect={() => setPicked(id)} />
          ))}
        </ul>
      </>
    );
  return (
    <div
      ref={panel}
      className={`panel spellbook${win.minimized ? " minimized" : ""}`}
      style={{ left: pos.x, top: pos.y, maxHeight: `calc(100vh - ${pos.y + 12}px)` }}
    >
      <div
        className="inventory-header spellbook-titlebar"
        onPointerDown={drag}
        onDoubleClick={toggleMin}
        data-tip="Træk for at flytte, dobbeltklik for at minimere"
      >
        <strong className="spellbook-title">Evnebog · {CLASSES[self.model].name}</strong>
        <span className="spellbook-buttons" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="close"
            aria-label={win.minimized ? "Fold ud" : "Minimér"}
            data-tip={win.minimized ? "Fold ud" : "Minimér"}
            onClick={toggleMin}
          >
            {win.minimized ? "▢" : "–"}
          </button>
          <button type="button" className="close" aria-label="Luk" onClick={() => game.toggleSpellbook(false)}>
            ×
          </button>
        </span>
      </div>
      {!win.minimized && (
        <>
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
              {known.length === 0 && <div className="muted">Ingen evner passer til søgningen.</div>}
            </div>
            <div className="spellbook-page">
              {selected && <Details id={selected} />}
              {spec ? (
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
        </>
      )}
    </div>
  );
}
