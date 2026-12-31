import { useState, type MouseEvent } from "react";
import { ITEMS, MONSTERS } from "@onlinerpg/shared";
import type { Game } from "../game";
import { GameWindow } from "./GameWindow";
import { ItemSlot, ItemTooltip } from "./Inventory";
import { useUiState } from "./store";

/** Efter den første sejr over en boss vælger man én af tre sjældne ting (6.165). Valget venter, til man har taget det. */
export function BossGiftWindow({ game }: { game: Game }) {
  const bosses = useUiState((s) => s.skills?.bosses);
  const [closed, setClosed] = useState<string | null>(null);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const found = Object.entries(bosses ?? {}).find(([kind, b]) => b.choice?.length && kind !== closed);
  if (!found) return null;
  const [kind, { choice = [] }] = found;
  const pick = (i: number) => {
    setHover(null);
    game.chooseBossGear({ boss: kind, i });
  };
  return (
    <GameWindow id="bossGift" title="Din første sejr" className="boss-gift" width={320} initial={(w, h) => ({ x: Math.round(w / 2 - 160), y: Math.round(h * 0.28) })} onClose={() => setClosed(kind)} onMouseLeave={() => setHover(null)}>
      <p>{MONSTERS[kind]?.name ?? "Bossen"} er besejret for første gang. Vælg én ting; de andre bliver tilbage.</p>
      <div className="boss-gift-items">
        {choice.map((id, i) => (
          <div key={id} className="boss-gift-item">
            <ItemSlot stack={{ id, n: 1 }} drag={{ from: "bag", i: -1 }} onDrop={() => {}} onClick={() => pick(i)} onHover={(e: MouseEvent) => setHover({ id, x: e.clientX, y: e.clientY })} />
            <button type="button" onClick={() => pick(i)}>
              Tag {ITEMS[id]?.name ?? id}
            </button>
          </div>
        ))}
      </div>
      <p className="muted">Lukker du vinduet, venter valget til næste gang, du går ind i en zone.</p>
      {hover && <ItemTooltip id={hover.id} x={hover.x} y={hover.y} />}
    </GameWindow>
  );
}
