import { useState } from "react";
import {
  ATTRIBUTE_IDS,
  ATTRIBUTE_INFO,
  CLASSES,
  FACTIONS,
  FACTION_IDS,
  HOUSES,
  HOUSE_IDS,
  WAR_PHASE_NAMES,
  relationKey,
  MAX_STANDING,
  MIN_STANDING,
  standingName,
  NO_ATTRIBUTES,
  NO_STATS,
  RESOURCE_NAMES,
  armorReduction,
  attributePoints,
  characterStats,
  classAttributes,
  spentPoints,
  sumStats,
  type AttributeId,
  type Attributes,
} from "@onlinerpg/shared";
import type { Game } from "../game";
import { useUiState } from "./store";

const pct = (v: number) => `${Math.round(v * 100)} %`;
/** Fx "+12 %" eller "−6 %" i forhold til normal (1). */
const relative = (v: number) => {
  const d = Math.round((v - 1) * 100);
  return d >= 0 ? `+${d} %` : `−${-d} %`;
};

/** Hvor mange frie point figuren har tilbage. */
export function useFreePoints(): number {
  const level = useUiState((s) => s.self?.level ?? 1);
  const spent = useUiState((s) => s.attributes);
  return spent ? attributePoints(level) - spentPoints(spent) : 0;
}

/** Egen charme (inkl. frie point og udstyr), som bestemmer priserne hos handelsmænd. */
export function useCharm(): number {
  const self = useUiState((s) => s.self);
  const spent = useUiState((s) => s.attributes);
  const equipment = useUiState((s) => s.inventory?.equipment);
  if (!self) return 0;
  const gear = equipment ? sumStats(Object.values(equipment)) : NO_STATS;
  return characterStats(self.model, self.level, spent ?? NO_ATTRIBUTES, gear, false).attributes.cha;
}

/**
 * Karaktervinduet (C): attributterne og hvad de giver. Frie point fordeles
 * med +/− og gemmes først, når man bekræfter (serveren tjekker reglerne).
 */
export function CharacterWindow({ game }: { game: Game }) {
  const open = useUiState((s) => s.characterOpen);
  const self = useUiState((s) => s.self);
  const spent = useUiState((s) => s.attributes);
  const inventory = useUiState((s) => s.inventory);
  const [pending, setPending] = useState<Attributes>(NO_ATTRIBUTES);
  if (!open || !self || !spent) return null;

  const cls = CLASSES[self.model];
  const gear = inventory ? sumStats(Object.values(inventory.equipment)) : NO_STATS;
  const armed = !!inventory?.equipment.mainHand;
  const base = classAttributes(self.model, self.level);
  const pendingTotal = spentPoints(pending);
  const free = attributePoints(self.level) - spentPoints(spent) - pendingTotal;
  const withPending = Object.fromEntries(ATTRIBUTE_IDS.map((a) => [a, spent[a] + pending[a]])) as Attributes;
  const stats = characterStats(self.model, self.level, withPending, gear, armed);
  const now = characterStats(self.model, self.level, spent, gear, armed);

  const change = (a: AttributeId, d: number) => setPending({ ...pending, [a]: Math.max(0, pending[a] + d) });
  const confirm = () => {
    const add = Object.fromEntries(ATTRIBUTE_IDS.filter((a) => pending[a] > 0).map((a) => [a, pending[a]]));
    game.spendPoints(add);
    setPending(NO_ATTRIBUTES);
  };
  const close = () => {
    setPending(NO_ATTRIBUTES);
    game.toggleCharacter(false);
  };
  /** Viser en ændring, før den er bekræftet. */
  const diff = (after: number, before: number, format: (v: number) => string = String) =>
    after !== before ? <span className="stat-up"> → {format(after)}</span> : null;

  return (
    <div className="panel character-window">
      <div className="inventory-header">
        <strong>
          {self.name} · niveau {self.level} {cls.name.toLowerCase()}
        </strong>
        <button type="button" className="close" aria-label="Luk" onClick={close}>
          ×
        </button>
      </div>
      <div className="muted">{cls.description}</div>

      <table className="attributes">
        <tbody>
          {ATTRIBUTE_IDS.map((a) => {
            const info = ATTRIBUTE_INFO[a];
            const total = stats.attributes[a];
            const breakdown = `Klasse ${base[a]} · point ${spent[a] + pending[a]} · udstyr ${gear[a]}`;
            const main = (cls.growth[a] ?? 0) > 0 || cls.spellStat === a;
            return (
              <tr key={a} data-tip={`${info.description}\n${breakdown}`}>
                <td className={main ? "attr-name attr-main" : "attr-name"}>{info.name}</td>
                <td className="attr-value">
                  {total}
                  {gear[a] > 0 && <span className="muted"> (+{gear[a]})</span>}
                </td>
                <td className="attr-buttons">
                  {pending[a] > 0 && (
                    <button type="button" className="attr-button" aria-label={`Færre point i ${info.name}`} onClick={() => change(a, -1)}>
                      −
                    </button>
                  )}
                  {free > 0 && (
                    <button type="button" className="attr-button" aria-label={`Ét point i ${info.name}`} onClick={() => change(a, 1)}>
                      +
                    </button>
                  )}
                </td>
                <td className="attr-desc muted">{info.description}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="points-row">
        <span>
          Frie point: <strong className={free > 0 ? "points-free" : ""}>{free}</strong>
          {self.level > 1 || free > 0 ? null : <span className="muted"> (3 pr. niveau)</span>}
        </span>
        {pendingTotal > 0 && (
          <span className="dialog-buttons">
            <button type="button" className="secondary" onClick={() => setPending(NO_ATTRIBUTES)}>
              Fortryd
            </button>
            <button type="button" onClick={confirm}>
              Gem
            </button>
          </span>
        )}
      </div>

      <div className="stats derived">
        <div>
          Liv <strong>{now.maxHp}</strong>
          {diff(stats.maxHp, now.maxHp)}
        </div>
        <div>
          {RESOURCE_NAMES[stats.resource]} <strong>{now.maxResource}</strong>
          {diff(stats.maxResource, now.maxResource)}
        </div>
        <div>
          Våbenskade <strong>{relative(now.weaponPower)}</strong>
          {diff(stats.weaponPower, now.weaponPower, relative)}
        </div>
        {cls.spellStat && (
          <div>
            Magisk kraft <strong>{relative(now.spellPower)}</strong>
            {diff(stats.spellPower, now.spellPower, relative)}
          </div>
        )}
        <div>
          Undvigelse <strong>{pct(now.dodge)}</strong>
          {diff(stats.dodge, now.dodge, pct)}
        </div>
        <div data-tip="Kræver et våben i hånden">
          Parering <strong>{pct(now.parry)}</strong>
          {diff(stats.parry, now.parry, pct)}
          {!armed && <span className="muted"> (intet våben)</span>}
        </div>
        <div>
          Rustning <strong>{now.armor}</strong>
          <span className="muted"> (−{Math.round(armorReduction(now.armor) * 100)} % skade)</span>
        </div>
        <div>
          Handelsrabat <strong>{pct(now.discount)}</strong>
          {diff(stats.discount, now.discount, pct)}
        </div>
      </div>
      <FactionList />
      <HouseList />
    </div>
  );
}

/** Anseelsen hos fraktionerne, som i EverQuest: et navn på niveauet og en bjælke fra fjendtlig til allieret. */
function FactionList() {
  const factions = useUiState((s) => s.factions);
  if (!factions) return null;
  return (
    <div className="factions">
      <strong>Anseelse</strong>
      {FACTION_IDS.map((id) => {
        const value = factions[id] ?? FACTIONS[id].base;
        const pos = ((value - MIN_STANDING) / (MAX_STANDING - MIN_STANDING)) * 100;
        return (
          <div key={id} className="faction-row" data-tip={FACTIONS[id].description}>
            <span>{FACTIONS[id].name}</span>
            <span className={value < -100 ? "faction-bad" : value > 100 ? "faction-good" : "muted"}>
              {standingName(value)} ({value})
            </span>
            <div className="faction-bar">
              <div className="faction-mark" style={{ left: `${pos}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Huset man tilhører, omdømmet hos de fire huse og krigens gang i verden. */
function HouseList() {
  const houses = useUiState((s) => s.houses);
  if (!houses) return null;
  const { world } = houses;
  return (
    <div className="factions houses">
      <strong>Husene</strong>
      <div className="muted house-war">
        {houses.house ? `Du tilhører ${HOUSES[houses.house].name}. ` : "Du tilhører intet hus (tal med en udsending i Lindevang). "}
        Krigen: {WAR_PHASE_NAMES[world.phase]} · {world.label}
      </div>
      {world.log.length > 0 && (
        <div className="muted house-log">
          {world.log.slice(-4).map((e, i) => (
            <div key={i}>📜 {e.text}</div>
          ))}
        </div>
      )}
      {HOUSE_IDS.map((id) => {
        const value = houses.rep[id] ?? 0;
        const pos = ((value - MIN_STANDING) / (MAX_STANDING - MIN_STANDING)) * 100;
        const strength = world.strength[id];
        return (
          <div key={id} className="faction-row" data-tip={HOUSES[id].description}>
            <span style={{ color: HOUSES[id].color }}>
              {houses.house === id ? "⚑ " : ""}
              {HOUSES[id].name}
            </span>
            <span className={value < -100 ? "faction-bad" : value > 100 ? "faction-good" : "muted"}>
              {standingName(value)} ({value})
            </span>
            <div className="faction-bar">
              <div className="faction-mark" style={{ left: `${pos}%` }} />
            </div>
            <div className="muted house-strength">
              Styrke {strength}
              {HOUSE_IDS.filter((o) => o !== id)
                .map((o) => ` · ${HOUSES[o].name.split(" ")[0]} ${world.relations[relationKey(id, o)] ?? 0}`)
                .join("")}
            </div>
          </div>
        );
      })}
    </div>
  );
}
