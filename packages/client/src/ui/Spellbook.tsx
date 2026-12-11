import {
  ABILITIES,
  CLASSES,
  CLASS_ABILITIES,
  RESOURCE_NAMES,
  SPECS,
  SPEC_ABILITIES,
  isSpecId,
  specsFor,
  abilityCost,
  type AbilityDef,
  type AbilityId,
} from "@onlinerpg/shared";
import type { Game } from "../game";
import { useUiState } from "./store";

function Entry({ id, level, locked }: { id: AbilityId; level: number; locked: boolean }) {
  const a: AbilityDef = ABILITIES[id];
  const model = useUiState((s) => s.self?.model);
  const resource = model ? RESOURCE_NAMES[CLASSES[model].resource].toLowerCase() : "";
  const playerLevel = useUiState((s) => s.self?.level ?? 1);
  const cost = model ? abilityCost(a, model, playerLevel) : a.cost;
  const facts = [
    cost > 0 ? `${cost} ${resource}` : null,
    a.cast ? `cast ${a.cast} s` : "øjeblikkelig",
    a.range > 0 ? `${a.range} m` : null,
    a.radius ? `område ${a.radius} m` : null,
    a.cooldown > 0 ? `nedkøling ${a.cooldown} s` : null,
    a.power[1] > 0 ? `${a.power[0]}–${a.power[1]} ${a.kind === "heal" ? "helbred" : "skade"}` : null,
  ].filter(Boolean);
  return (
    <li
      className={`spell${locked ? " spell-locked" : ""}`}
      draggable={!locked}
      data-tip={locked ? undefined : "Træk til handlingslinjen"}
      onDragStart={(e) => e.dataTransfer.setData("text/ability", JSON.stringify({ id, from: null }))}
    >
      <div>
        <strong>{a.name}</strong> <span className="muted">niv. {level}</span>
      </div>
      <div className="muted">{a.description}</div>
      <div className="spell-facts">{facts.join(" · ")}</div>
    </li>
  );
}

/** Evnebogen (P): alle klassens evner, også dem man endnu ikke har lært. */
export function Spellbook({ game }: { game: Game }) {
  const open = useUiState((s) => s.spellbookOpen);
  const self = useUiState((s) => s.self);
  if (!open || !self) return null;
  const mine = isSpecId(self.spec) ? self.spec : null;
  return (
    <div className="panel character-window spellbook">
      <div className="inventory-header">
        <strong>Evnebog · {CLASSES[self.model].name}</strong>
        <button type="button" className="close" aria-label="Luk" onClick={() => game.toggleSpellbook(false)}>
          ×
        </button>
      </div>
      <ul className="spell-list">
        {CLASS_ABILITIES[self.model].map((id) => (
          <Entry key={id} id={id} level={ABILITIES[id].level} locked={ABILITIES[id].level > self.level} />
        ))}
      </ul>
      {specsFor(self.model).map((spec) => (
        <div key={spec.id}>
          <h4 className="spell-spec">
            {SPECS[spec.id].name} {mine === spec.id && <span className="muted">(din vej)</span>}
          </h4>
          <div className="muted">{spec.passiveText}</div>
          <ul className="spell-list">
            {SPEC_ABILITIES[spec.id].map((id) => (
              <Entry key={id} id={id} level={ABILITIES[id].level} locked={mine !== spec.id || ABILITIES[id].level > self.level} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
