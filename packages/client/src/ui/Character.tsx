import { useState, type MouseEvent } from "react";
import {
  ATTRIBUTE_IDS,
  ATTRIBUTE_INFO,
  CLASSES,
  EQUIP_SLOTS,
  FACTIONS,
  ITEMS,
  SLOT_NAMES,
  STANDING_FACTIONS,
  HOUSES,
  HOUSE_IDS,
  WAR_PHASE_NAMES,
  relationKey,
  MAX_STANDING,
  MIN_STANDING,
  goblinMood,
  standingName,
  NO_ATTRIBUTES,
  NO_STATS,
  RESOURCE_NAMES,
  armorReduction,
  TRACKING_TIERS,
  canRead,
  skillCap,
  skillFraction,
  trackingRange,
  attributePoints,
  characterStats,
  classAttributes,
  spentPoints,
  gearStats,
  itemTitle,
  statsOf,
  type Made,
  type AttributeId,
  type Attributes,
  withTonics,
  wieldOf,
} from "@onlinerpg/shared";
import { activeLines, pathName } from "./lineInfo";
import type { Game } from "../game";
import { statSummary } from "./characterSheet";
import { GameWindow } from "./GameWindow";
import { ItemSlot, ItemTooltip } from "./Inventory";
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
  const made = useUiState((s) => s.inventory?.made);
  if (!self) return 0;
  // Linjerne ændrer ikke charmen, så de er ikke med her.
  const gear = equipment ? gearStats(equipment, made) : NO_STATS;
  return characterStats(self.model, self.level, spent ?? NO_ATTRIBUTES, gear, wieldOf(equipment ?? {})).attributes.cha;
}

/**
 * Karakterskemaet (C): figuren samlet ét sted. Til venstre det udstyr, man
 * bærer, og hvad det giver; til højre egenskaberne og kampværdierne. Frie
 * point fordeles med +/− og gemmes først, når man bekræfter (serveren tjekker
 * reglerne). Anseelse og husene står i fraktionsskemaet (O).
 */
export function CharacterWindow({ game }: { game: Game }) {
  const open = useUiState((s) => s.characterOpen);
  const self = useUiState((s) => s.self);
  const tonics = useUiState((s) => s.skills?.tonics);
  const spent = useUiState((s) => s.attributes);
  const inventory = useUiState((s) => s.inventory);
  const [pending, setPending] = useState<Attributes>(NO_ATTRIBUTES);
  const [hover, setHover] = useState<{ id: string; x: number; y: number; made?: Made } | null>(null);
  const ranks = useUiState((s) => activeLines(s)?.ranks);
  if (!open || !self || !spent) return null;

  const cls = CLASSES[self.model];
  const gear = inventory ? withTonics(gearStats(inventory.equipment, inventory.made), tonics, Date.now()) : NO_STATS;
  const wield = wieldOf(inventory?.equipment ?? {});
  const { armed } = wield;
  const lines = ranks && { ranks, found: [] };
  const base = classAttributes(self.model, self.level);
  const pendingTotal = spentPoints(pending);
  const free = attributePoints(self.level) - spentPoints(spent) - pendingTotal;
  const withPending = Object.fromEntries(ATTRIBUTE_IDS.map((a) => [a, spent[a] + pending[a]])) as Attributes;
  const stats = characterStats(self.model, self.level, withPending, gear, wield, null, lines);
  const now = characterStats(self.model, self.level, spent, gear, wield, null, lines);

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

  const path = pathName(ranks);
  const hoverAt = (id: string | undefined, made?: Made) => (e: MouseEvent) => setHover(id ? { id, x: e.clientX, y: e.clientY, made } : null);

  return (
    <GameWindow
      id="character"
      className="character-window"
      title={`Karakterskema · ${self.name}`}
      initial={() => ({ x: 12, y: 100 })}
      width={760}
      onClose={close}
      onMouseLeave={() => setHover(null)}
    >
      <div className="sheet-identity">
        <span>
          Niveau <strong>{self.level}</strong> {cls.name.toLowerCase()}
          {path && <span> · {path}</span>}
        </span>
        <span className="muted" data-tip="Erfaring til næste niveau">
          {self.xpToNext > 0 ? `${self.xp} / ${self.xpToNext} erfaring` : "Højeste niveau"}
        </span>
      </div>
      <div className="sheet-xp">
        <div className="sheet-xp-fill" style={{ width: `${self.xpToNext > 0 ? Math.min(100, (self.xp / self.xpToNext) * 100) : 100}%` }} />
      </div>
      <div className="window-body sheet-columns">
        <div className="sheet-column sheet-gear">
          <h4 className="spell-section">Udstyr</h4>
          <div className="sheet-gear-grid">
          {EQUIP_SLOTS.map((slot) => {
            const id = inventory?.equipment[slot];
            const made = inventory?.made?.[slot];
            const def = id ? ITEMS[id] : undefined;
            const lines = statSummary(id ? statsOf(id, made) : undefined);
            return (
              <div key={slot} className="sheet-gear-row" onMouseMove={hoverAt(id, made)} onMouseLeave={() => setHover(null)}>
                <ItemSlot
                  stack={id ? { id, n: 1, made } : null}
                  placeholder={SLOT_NAMES[slot]}
                  drag={{ from: "equip", slot }}
                  onDrop={() => {}}
                  onClick={() => {}}
                  onHover={hoverAt(id, made)}
                />
                <div className="sheet-gear-text">
                  <div className="muted sheet-slot-name">{SLOT_NAMES[slot]}</div>
                  <div className={def ? `rarity-${def.rarity}` : "muted"}>{id ? itemTitle(id, made) : "Intet"}</div>
                  {lines.length > 0 && <div className="stat-line sheet-gear-line">{lines.join(" · ")}</div>}
                </div>
              </div>
            );
          })}
          </div>
          <div className="sheet-gear-total">
            <span className="muted">Udstyret giver i alt</span>
            <div className="stat-line">{statSummary(gear).join(" · ") || <span className="muted">intet endnu</span>}</div>
          </div>
          <div className="tooltip-hint">Skift udstyr i tasken (B).</div>
        </div>
        <div className="sheet-column">
          <h4 className="spell-section">Egenskaber</h4>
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

          <h4 className="spell-section">Kampværdier</h4>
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
            {now.block > 0 && (
              <div data-tip="Skjoldet griber slaget helt">
                Blokering <strong>{pct(now.block)}</strong>
                {diff(stats.block, now.block, pct)}
              </div>
            )}
            <div>
              Rustning <strong>{now.armor}</strong>
              <span className="muted"> (−{Math.round(armorReduction(now.armor) * 100)} % skade)</span>
            </div>
            <div>
              Handelsrabat <strong>{pct(now.discount)}</strong>
              {diff(stats.discount, now.discount, pct)}
            </div>
          </div>
          <SkillList game={game} />
          <div className="muted cls-description">{cls.description}</div>
        </div>
      </div>
      {hover && <ItemTooltip id={hover.id} x={hover.x} y={hover.y} made={hover.made} compare={false} />}
    </GameWindow>
  );
}

/** Færdigheder, der trænes ved brug. Vises kun, når figuren har nogen. */
function SkillList({ game }: { game: Game }) {
  const skills = useUiState((s) => s.skills);
  const level = useUiState((s) => s.self?.level ?? 1);
  const tracking = game.tracking();
  if (!skills || !tracking) return null;
  const { value } = tracking;
  const cap = skillCap(level);
  const next = TRACKING_TIERS.find((t) => !canRead(value, t.id));
  const tip = [
    "Trænes med evnen Spor og ved at nedlægge bytte, du har læst sporene af. Loftet stiger med dit niveau.",
    ...TRACKING_TIERS.map((t) => `${canRead(value, t.id) ? "✓" : "–"} ${t.at}: ${t.name}. ${t.text}`),
  ].join("\n");
  return (
    <>
      <h4 className="spell-section">Færdigheder</h4>
      <div className="skill-row" data-tip={tip}>
        <span>Sporing</span>
        <span>
          <strong>{value}</strong>
          <span className="muted"> / {cap}</span>
        </span>
        <div className="sheet-xp">
          <div className="sheet-xp-fill" style={{ width: `${(value >= cap ? 1 : skillFraction(skills.tracking.xp)) * 100}%` }} />
        </div>
        <div className="muted">
          Rækkevidde {trackingRange(value)} m ({trackingRange(value, true)} m lige efter Spor), {skills.tracking.seen.length} kendte arter.
          {next && ` Næste trin ved ${next.at}: ${next.name}.`}
        </div>
      </div>
    </>
  );
}

/**
 * Fraktionsskemaet (O): anseelsen hos fraktionerne og husene, og hvordan
 * krigen mellem husene står. Var før nederst i karaktervinduet.
 */
export function FactionWindow({ game }: { game: Game }) {
  const open = useUiState((s) => s.factionsOpen);
  const self = useUiState((s) => s.self);
  if (!open || !self) return null;
  return (
    <GameWindow
      id="factions"
      className="faction-window"
      title="Fraktioner og huse"
      initial={(w) => ({ x: Math.max(12, w - 420 - 12), y: 100 })}
      width={420}
      onClose={() => game.toggleFactions(false)}
    >
      <div className="window-body">
        <FactionList />
        <GoblinThreat />
        <HouseList />
      </div>
    </GameWindow>
  );
}

/** Anseelsen hos fraktionerne, som i EverQuest: et navn på niveauet og en bjælke fra fjendtlig til allieret. */
function FactionList() {
  const factions = useUiState((s) => s.factions);
  if (!factions) return <div className="muted">Henter anseelse…</div>;
  return (
    <div className="factions">
      <h4 className="spell-section">Anseelse</h4>
      {STANDING_FACTIONS.map((id) => {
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

/** Goblinernes fælles trussel mod Floddal (6.160), eller pagtens styrke, når den er sluttet. */
function GoblinThreat() {
  const goblins = useUiState((s) => s.houses)?.world.goblins;
  if (!goblins) return null;
  const pact = goblins.pact !== null;
  const value = goblins.pact ?? goblins.threat;
  return (
    <div className="factions goblin-threat">
      <h4 className="spell-section">Goblinerne i Dalen</h4>
      <div className="faction-row" data-tip={pact ? "Pagtens styrke. Den slides af tiden og af hver goblin, der falder. Orker, der falder under våbenhvilen, styrker den." : "Fælles for alle på serveren. Drab på Barnas-gobliner holder truslen nede, drab på Humbai og tiden driver den op. Ved 100 slutter de pagt."}>
        <span>{pact ? "Goblinpagten" : "Truslen mod Floddal"}</span>
        <span className={pact || goblins.stage === 2 ? "faction-bad" : "muted"}>{value} af 100</span>
        <div className="threat-bar">
          <div className={pact ? "pact" : ""} style={{ width: `${value}%` }} />
        </div>
        <div className="muted house-strength">{goblinMood(goblins)}</div>
      </div>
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
      <h4 className="spell-section">Husene</h4>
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
