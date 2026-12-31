import { useState, type MouseEvent } from "react";
import { ITEMS, COINS, MAX_COPPER, coinParts, sameStack, type Made, type ItemStack, type TradeSide } from "@onlinerpg/shared";
import { Coins } from "./Coins";
import type { Game } from "../game";
import { ItemSlot, ItemTooltip } from "./Inventory";
import { useUiState } from "./store";

interface Hover {
  id: string;
  x: number;
  y: number;
  made?: Made;
}

/** Handelsvinduet: invitation, og når den er taget imod, to tilbud der skal accepteres af begge. */
export function TradeWindow({ game }: { game: Game }) {
  const trade = useUiState((s) => s.trade);
  const inventory = useUiState((s) => s.inventory);
  const [hover, setHover] = useState<Hover | null>(null);
  if (!trade) return null;

  if (trade.phase !== "open") {
    const incoming = trade.phase === "incoming";
    return (
      <div className="panel trade-invite">
        {incoming ? (
          <>
            <div>
              <strong>{trade.withName}</strong> vil bytte udstyr og penge med dig.
            </div>
            <div className="trade-buttons">
              <button type="button" onClick={() => game.tradeAction({ op: "accept" })}>
                Accepter
              </button>
              <button type="button" onClick={() => game.tradeAction({ op: "cancel" })}>
                Afvis
              </button>
            </div>
          </>
        ) : (
          <>
            <div>Venter på, at {trade.withName} svarer…</div>
            <div className="trade-buttons">
              <button type="button" onClick={() => game.tradeAction({ op: "cancel" })}>
                Træk tilbage
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  const hoverAt = (stack: ItemStack | null) => (e: MouseEvent) =>
    setHover(stack ? { id: stack.id, made: stack.made, x: e.clientX, y: e.clientY } : null);
  const mine = trade.mine;
  const send = (items: ItemStack[], copper: number) => game.tradeAction({ op: "offer", items, copper });
  const offered = (stack: ItemStack) => mine.items.find((x) => sameStack(x, stack))?.n ?? 0;

  /** Læg en stak (eller ét stk. med Shift) fra tasken i tilbuddet. */
  const add = (stack: ItemStack | null, one: boolean) => {
    if (!stack) return;
    const have = (inventory?.bag ?? []).reduce((n, s) => n + (s && sameStack(s, stack) ? s.n : 0), 0);
    const already = offered(stack);
    const more = Math.min(one ? 1 : stack.n, have - already);
    if (more <= 0) return;
    const items = mine.items.some((x) => sameStack(x, stack))
      ? mine.items.map((x) => (sameStack(x, stack) ? { ...x, n: x.n + more } : x))
      : [...mine.items, { ...stack, n: more }];
    send(items, mine.copper);
  };
  const remove = (stack: ItemStack) => send(mine.items.filter((x) => !sameStack(x, stack)), mine.copper);
  /** Sætter antallet af én slags mønt i tilbuddet; resten er uændret. */
  const setCoin = (worth: number, had: number, raw: string) => {
    const count = Math.max(0, Math.floor(Number(raw) || 0));
    const n = Math.min(MAX_COPPER, inventory?.copper ?? 0, mine.copper + (count - had) * worth);
    if (n !== mine.copper) send(mine.items, n);
  };

  const noop = () => {};
  const side = (s: TradeSide, own: boolean) => (
    <div className={`trade-side ${s.accepted ? "accepted" : ""}`}>
      <div className="trade-offer">
        {s.items.map((stack, i) => (
          <ItemSlot
            key={i}
            stack={stack}
            drag={{ from: "bag", i: -1 }}
            onDrop={noop}
            onClick={() => own && remove(stack)}
            onHover={hoverAt(stack)}
          />
        ))}
        {s.items.length === 0 && <span className="muted">Intet lagt ud endnu</span>}
      </div>
      <div className="gold">
        {own ? (
          coinParts(s.copper).map(({ id, name, n }) => (
            <label key={id} className="trade-coin" data-tip={name}>
              <input className="trade-gold" type="number" min={0} aria-label={name} value={n} onChange={(e) => setCoin(COINS.find((c) => c.id === id)!.worth, n, e.target.value)} />
              <span className={`coin coin-${id}`} />
            </label>
          ))
        ) : (
          <Coins copper={s.copper} />
        )}
      </div>
      {s.accepted && <div className="trade-ok">✔ Accepteret</div>}
    </div>
  );

  return (
    <div className="panel trade-window" onMouseLeave={() => setHover(null)}>
      <div className="inventory-header">
        <strong>Handel med {trade.withName}</strong>
        <button type="button" className="close" aria-label="Annuller handlen" onClick={() => game.tradeAction({ op: "cancel" })}>
          ×
        </button>
      </div>
      <div className="trade-columns">
        <div>
          <div className="muted">Dit tilbud (klik for at tage tilbage)</div>
          {side(mine, true)}
        </div>
        <div>
          <div className="muted">{trade.withName}s tilbud</div>
          {side(trade.theirs, false)}
        </div>
      </div>
      <div className="muted">Din taske (klik: læg stakken ud · Shift+klik: ét stk.)</div>
      <div className="bag-grid">
        {(inventory?.bag ?? []).map((stack, i) => {
          // Det, der ligger i tilbuddet, vises ikke i tasken, så man ikke lægger det ud to gange.
          const before = (inventory?.bag ?? []).slice(0, i).reduce((n, x) => n + (x && stack && sameStack(x, stack) ? x.n : 0), 0);
          const hidden = stack ? Math.max(0, Math.min(stack.n, offered(stack) - before)) : 0;
          const left = stack && stack.n - hidden > 0 ? { ...stack, n: stack.n - hidden } : null;
          return (
            <div key={i} onClick={(e) => add(left, e.shiftKey)}>
              <ItemSlot stack={left} drag={{ from: "bag", i }} onDrop={noop} onClick={noop} onHover={hoverAt(left)} />
            </div>
          );
        })}
      </div>
      <div className="trade-buttons">
        <button type="button" className={mine.accepted ? "on" : ""} onClick={() => game.tradeAction({ op: "confirm", on: !mine.accepted })}>
          {mine.accepted ? "Træk accept tilbage" : "Accepter handel"}
        </button>
        <button type="button" onClick={() => game.tradeAction({ op: "cancel" })}>
          Annuller
        </button>
      </div>
      {hover && ITEMS[hover.id] && <ItemTooltip id={hover.id} x={hover.x} y={hover.y} made={hover.made} />}
    </div>
  );
}
