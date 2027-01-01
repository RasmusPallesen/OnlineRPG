import { useState } from "react";
import { ITEMS, ITEM_SLOT_NAMES, MONSTERS, RARITY_NAMES, equipProblem, equipTarget, itemTitle, statsOf, weaponOfDef } from "@onlinerpg/shared";
import { LARGE_ICON } from "../engine/itemIcons";
import type { Game } from "../game";
import { GameWindow } from "./GameWindow";
import { COMPARED_STATS, statDelta, useItemIcon, weaponLine } from "./Inventory";
import { useUiState } from "./store";

const WIDTH = 744;

/**
 * Efter den første sejr over en boss vælger man én af tre sjældne ting (6.165, 6.191). Et klik på et kort vælger det,
 * og knappen nederst tager tingen, for valget kan ikke gøres om. Valget venter, til man har taget det.
 */
export function BossGiftWindow({ game }: { game: Game }) {
  const bosses = useUiState((s) => s.skills?.bosses);
  const full = useUiState((s) => !!s.inventory && s.inventory.bag.every((stack) => stack !== null));
  const [closed, setClosed] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ kind: string; i: number } | null>(null);
  const found = Object.entries(bosses ?? {}).find(([kind, b]) => b.choice?.length && kind !== closed);
  if (!found) return null;
  const [kind, { choice = [] }] = found;
  const i = picked?.kind === kind ? picked.i : null;
  const id = i === null ? undefined : choice[i];
  return (
    // Kortene har brug for bredden, så pladsen huskes under sit eget navn og ikke under den gamle lille rude.
    <GameWindow
      id="bossReward"
      title="Din første sejr"
      className="boss-gift"
      width={WIDTH}
      initial={(w, h) => ({ x: Math.round((w - WIDTH) / 2), y: Math.max(12, Math.round(h * 0.16)) })}
      fit
      onClose={() => setClosed(kind)}
    >
      <div className="window-body">
        <header className="gift-head">
          <h2>{MONSTERS[kind]?.name ?? "Bossen"} er besejret</h2>
          <p>Vælg én ting. De andre bliver tilbage.</p>
        </header>
        <div className={`gift-cards${id ? " decided" : ""}`}>
          {choice.map((item, n) => (
            <GiftCard key={item} id={item} chosen={n === i} onPick={() => setPicked({ kind, i: n })} />
          ))}
        </div>
      </div>
      {/* Uden for det, der ruller, så knappen altid kan ses på en lav skærm. */}
      <footer className="gift-foot">
        <button type="button" className="gift-take" disabled={!id || full} onClick={() => i !== null && game.chooseBossGear({ boss: kind, i })}>
          {id ? `Tag ${itemTitle(id)}` : "Vælg en ting"}
        </button>
        <p>{full ? "Din taske er fuld. Gør plads til én ting først." : "Lukker du vinduet, venter valget til næste gang, du går ind i en zone."}</p>
      </footer>
    </GameWindow>
  );
}

/** Én ting med stort ikon, sine tal og forskellen til det, man har på. */
function GiftCard({ id, chosen, onPick }: { id: string; chosen: boolean; onPick: () => void }) {
  const icon = useItemIcon(id, LARGE_ICON);
  const self = useUiState((s) => s.self);
  const equipment = useUiState((s) => s.inventory?.equipment);
  const worn = useUiState((s) => s.inventory?.made);
  const def = ITEMS[id];
  if (!def) return null;
  const stats = statsOf(id);
  const off = (equipment && equipTarget(id, equipment)?.off) ?? [];
  // Er pladsen tom, er forskellen det samme som tingens egne tal og vises ikke.
  const delta = off.length > 0 ? statDelta(stats, off.map((s) => statsOf(equipment![s]!, worn?.[s]))) : [];
  const rows = COMPARED_STATS.map((s) => ({ ...s, n: stats[s.key] ?? 0, d: delta.find((x) => x.key === s.key)?.d ?? 0 })).filter((s) => s.n || s.d);
  const weapon = weaponOfDef(def);
  const tooLow = !!self && equipProblem(def, self.model, self.level) === "level";
  return (
    <button
      type="button"
      className={`gift-card rarity-${def.rarity}${chosen ? " chosen" : ""}`}
      aria-pressed={chosen}
      onClick={(e) => {
        // Ellers ville mellemrum (hop) "klikke" på kortet igen.
        e.currentTarget.blur();
        onPick();
      }}
    >
      <span className="gift-art">{icon && <img src={icon} alt="" draggable={false} />}</span>
      <span className="gift-name">{itemTitle(id)}</span>
      <span className="gift-kind">
        {RARITY_NAMES[def.rarity]} · {def.slot ? ITEM_SLOT_NAMES[def.slot].toLocaleLowerCase("da") : ""}
        {def.twoHanded ? " · tohånds" : ""}
      </span>
      {weapon && <span className="gift-kind">{weaponLine(weapon, def.slot === "offHand")}</span>}
      <span className="gift-stats">
        {rows.map((s) => (
          <span key={s.key}>
            <span>
              {s.n ? `+${s.n}` : "0"} {s.label}
            </span>
            {s.d !== 0 && (
              <span className={s.d > 0 ? "stat-up" : "stat-down"}>
                {s.d > 0 ? "▲" : "▼"} {Math.abs(s.d)}
              </span>
            )}
          </span>
        ))}
      </span>
      <span className="gift-note">{off.length > 0 ? `I stedet for ${off.map((s) => itemTitle(equipment![s]!, worn?.[s])).join(" og ")}` : "Du har intet på den plads"}</span>
      {tooLow && <span className="gift-note requirement-bad">Kræver niveau {def.level}</span>}
    </button>
  );
}
