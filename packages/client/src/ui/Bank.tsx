import { useState, type MouseEvent } from "react";
import { COINS, ITEMS, itemTitle, type BankSnapshot, type ItemStack, type Made } from "@onlinerpg/shared";
import type { Game } from "../game";
import { Coins } from "./Coins";
import { GameWindow } from "./GameWindow";
import { ItemSlot, ItemTooltip, useItemIcon, type DragSource } from "./Inventory";
import { useUiState } from "./store";

interface Hover {
  id: string;
  x: number;
  y: number;
  hint: string;
  burn?: number;
  made?: Made;
}
type HoverAt = (stack: ItemStack | null, hint: string) => (e: MouseEvent) => void;

/** Bankboksen (6.167): fælles for alle kontoens figurer. Åbnes hos en bankør, og tasken åbnes ved siden af. */
export function BankWindow({ game }: { game: Game }) {
  const bank = useUiState((s) => s.bank);
  return bank ? <OpenBank game={game} bank={bank} /> : null;
}

function OpenBank({ game, bank }: { game: Game; bank: BankSnapshot }) {
  const inventory = useUiState((s) => s.inventory);
  const [hover, setHover] = useState<Hover | null>(null);
  /** Pladsen med den fyldte taske, man kigger i. */
  const [peek, setPeek] = useState<number | null>(null);
  const hoverAt: HoverAt = (stack, hint) => (e) => setHover(stack ? { id: stack.id, made: stack.made, burn: stack.burn, hint, x: e.clientX, y: e.clientY } : null);

  const dropOn = (to: number) => (src: DragSource) => {
    if (src.from === "bag") game.bankAction({ op: "put", i: src.i, to });
    else if (src.from === "bank" && src.inner === undefined) game.bankAction({ op: "move", from: src.i, to });
  };
  const opened = peek === null ? null : bank.slots[peek];
  const used = bank.slots.filter(Boolean).length;
  const bags = inventory?.bags ?? [];

  return (
    <GameWindow
      id="bank"
      className="inventory bank"
      title="Bankboks"
      initial={(w) => ({ x: Math.max(12, w - 560 - 36 - 668), y: 60 })}
      width={668}
      onClose={() => game.closeBank()}
      onMouseLeave={() => setHover(null)}
    >
      <div className="bank-body">
        <div className="muted">
          Alle figurer på din konto deler boksen. {used}/{bank.slots.length} pladser brugt.
        </div>
        <div className="bag-grid bank-grid">
          {bank.slots.map((slot, i) => (
            <div key={i} className={`bank-slot${slot?.contents ? " packed" : ""}${peek === i ? " open" : ""}`}>
              <ItemSlot
                stack={slot}
                drag={{ from: "bank", i }}
                onDrop={dropOn(i)}
                onClick={(e) => {
                  if (slot?.contents) setPeek(peek === i ? null : i);
                  else if (slot) game.bankAction({ op: "take", i, ...(e.shiftKey ? { n: 1 } : {}) });
                }}
                onHover={hoverAt(slot, slot?.contents ? `Klik for at se de ${slot.contents.filter(Boolean).length} ting i tasken` : takeHint(slot))}
              />
              {slot?.contents && <span className="packed-mark">{slot.contents.filter(Boolean).length}</span>}
            </div>
          ))}
        </div>

        {opened?.contents && (
          <div className="bank-section">
            <div className="bank-row">
              <strong>I tasken: {itemTitle(opened.id)}</strong>
              <button
                type="button"
                onClick={() => {
                  game.bankAction({ op: "takeBag", i: peek! });
                  setPeek(null);
                }}
              >
                Tag hele tasken på ryggen
              </button>
            </div>
            <div className="bag-grid bank-grid">
              {opened.contents.map((stack, inner) => (
                <ItemSlot
                  key={inner}
                  stack={stack}
                  drag={{ from: "bank", i: peek!, inner }}
                  onDrop={() => {}}
                  onClick={(e) => stack && game.bankAction({ op: "take", i: peek!, inner, ...(e.shiftKey ? { n: 1 } : {}) })}
                  onHover={hoverAt(stack, takeHint(stack))}
                />
              ))}
            </div>
          </div>
        )}

        <div className="bank-section">
          <strong>Sæt en rygsæk ind med alt, hvad der er i den</strong>
          <div className="bank-row">
            {bags.length === 0 && <span className="muted">Du har ingen rygsække på.</span>}
            {bags.map((id, n) => (
              <BagButton key={n} id={id} onClick={() => game.bankAction({ op: "putBag", bag: n })} onHover={hoverAt({ id, n: 1 }, "Klik for at sætte rygsækken i banken med indhold")} />
            ))}
          </div>
        </div>

        <Money game={game} saved={bank.copper} purse={inventory?.copper ?? 0} />
        <div className="muted">Klik: flyt mellem boks og taske · Shift+klik: kun én · Træk: vælg plads</div>
      </div>
      {hover && <ItemTooltip id={hover.id} x={hover.x} y={hover.y} hint={hover.hint} burn={hover.burn} made={hover.made} />}
    </GameWindow>
  );
}

const takeHint = (stack: ItemStack | null) => (stack && ITEMS[stack.id]?.stack !== 1 && stack.n > 1 ? "Klik for at tage stakken (Shift: kun én)" : "Klik for at tage den med");

function BagButton({ id, onClick, onHover }: { id: string; onClick: () => void; onHover: (e: MouseEvent) => void }) {
  const icon = useItemIcon(id);
  return (
    <button type="button" className={`item-slot rarity-${ITEMS[id]?.rarity ?? "common"}`} aria-label={`Sæt ${ITEMS[id]?.name ?? "rygsækken"} ind`} onClick={onClick} onMouseEnter={onHover} onMouseMove={onHover}>
      {icon && <img src={icon} alt="" draggable={false} />}
    </button>
  );
}

/** Mønterne: skriv et beløb i de fire slags mønter, og sæt det ind eller hæv det. */
function Money({ game, saved, purse }: { game: Game; saved: number; purse: number }) {
  const [coins, setCoins] = useState<Record<string, string>>({});
  const copper = COINS.reduce((sum, c) => sum + Math.max(0, Math.floor(Number(coins[c.id]) || 0)) * c.worth, 0);
  const move = (op: "deposit" | "withdraw", amount: number) => {
    game.bankAction({ op, copper: amount });
    setCoins({});
  };
  return (
    <div className="bank-section">
      <div className="bank-row">
        <span>I banken</span>
        <span className="gold">
          <Coins copper={saved} />
        </span>
        <span className="bank-gap">På dig</span>
        <span className="gold">
          <Coins copper={purse} />
        </span>
      </div>
      <div className="bank-row">
        {COINS.map((c) => (
          <label key={c.id} className="trade-coin" data-tip={c.name}>
            <input
              className="trade-gold"
              type="number"
              min={0}
              placeholder="0"
              aria-label={c.name}
              value={coins[c.id] ?? ""}
              onChange={(e) => setCoins({ ...coins, [c.id]: e.target.value })}
              onKeyDown={(e) => e.stopPropagation()}
            />
            <span className={`coin coin-${c.id}`} />
          </label>
        ))}
      </div>
      <div className="bank-row">
        <button type="button" disabled={copper < 1 || copper > purse} onClick={() => move("deposit", copper)}>
          Sæt ind
        </button>
        <button type="button" disabled={copper < 1 || copper > saved} onClick={() => move("withdraw", copper)}>
          Hæv
        </button>
        <button type="button" className="bank-gap" disabled={purse < 1} onClick={() => move("deposit", purse)}>
          Sæt alt ind
        </button>
        <button type="button" disabled={saved < 1} onClick={() => move("withdraw", saved)}>
          Hæv alt
        </button>
      </div>
    </div>
  );
}
