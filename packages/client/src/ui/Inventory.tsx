import { useEffect, useState, type DragEvent, type MouseEvent } from "react";
import {
  EQUIP_SLOTS,
  MAX_EXTRA_BAGS,
  ITEMS,
  MAX_TORCH_BURN,
  POTION_COOLDOWN,
  RARITY_NAMES,
  SLOT_NAMES,
  armorReduction,
  equipProblem,
  CLASSES,
  ATTRIBUTE_IDS,
  ATTRIBUTE_INFO,
  characterStats,
  NO_ATTRIBUTES,
  sellPrice,
  sumStats,
  type CharacterModel,
  type EquipSlot,
  type ItemDef,
  type ItemStack,
  type WeaponInfo,
  weaponOfDef,
  MIN_RANGED_DISTANCE,
  MELEE_REACH,
} from "@onlinerpg/shared";
import { itemIcon } from "../engine/itemIcons";
import type { Game } from "../game";
import { useCharm } from "./Character";
import { GameWindow } from "./GameWindow";
import { getUiState, useUiState } from "./store";

type DragSource = { from: "bag"; i: number } | { from: "equip"; slot: EquipSlot };
const DRAG_TYPE = "application/x-onlinerpg-item";

/** Ikonet for en genstand (tegnes første gang det skal bruges). */
export function useItemIcon(id: string | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    setUrl(null);
    if (!id) return;
    let alive = true;
    void itemIcon(id).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [id]);
  return url;
}

interface Hover {
  id: string;
  x: number;
  y: number;
  burn?: number;
  hint: string;
}

/** Udstyr til venstre, tasken til højre. Åbnes med B eller I. */
export function InventoryWindow({ game }: { game: Game }) {
  const open = useUiState((s) => s.inventoryOpen);
  const inventory = useUiState((s) => s.inventory);
  const self = useUiState((s) => s.self);
  const dialog = useUiState((s) => s.dialog);
  const spent = useUiState((s) => s.attributes);
  const charm = useCharm();
  const [hover, setHover] = useState<Hover | null>(null);
  if (!open || !inventory || !self) return null;
  // Står man i en butik, sælger et klik i tasken.
  const shop = dialog?.page === "shop" ? dialog.npc : null;
  const clickBag = (i: number, stack: ItemStack | null) => {
    if (!stack) return;
    if (!shop) return game.inventoryAction({ op: "use", i });
    const def = ITEMS[stack.id];
    const precious = def?.kind === "equipment" && def.rarity !== "common";
    if (!precious || window.confirm(`Sælg ${def.name} for ${sellPrice(def.value * stack.n, charm)} guld?`)) {
      game.shopAction({ op: "sell", npc: shop, i });
    }
  };

  const stats = sumStats(Object.values(inventory.equipment));
  const character = characterStats(self.model, self.level, spent ?? NO_ATTRIBUTES, stats, !!inventory.equipment.mainHand);
  const hoverAt = (id: string | undefined, hint: string, burn?: number) => (e: MouseEvent) =>
    setHover(id ? { id, x: e.clientX, y: e.clientY, hint, burn } : null);
  const torchLeft = () => (getUiState().torchOutAt - performance.now()) / 1000;

  const dropOnBag = (i: number) => (src: DragSource) => {
    if (src.from === "bag") game.inventoryAction({ op: "move", from: src.i, to: i });
    else game.inventoryAction({ op: "unequip", slot: src.slot, to: i });
  };
  const dropOnEquip = (slot: EquipSlot) => (src: DragSource) => {
    if (src.from !== "bag") return;
    const stack = inventory.bag[src.i];
    if (stack && ITEMS[stack.id]?.slot === slot) game.inventoryAction({ op: "equip", i: src.i });
  };

  return (
    <GameWindow
      id="inventory"
      className="inventory"
      title={`Taske · ${self.name}`}
      initial={(w, h) => ({ x: w - 560 - 12, y: Math.max(12, h - 160 - 420) })}
      width={560}
      onClose={() => game.toggleInventory(false)}
      onMouseLeave={() => setHover(null)}
    >
      <div className="inventory-body">
        <div className="equipment">
          {EQUIP_SLOTS.map((slot) => {
            const id = inventory.equipment[slot];
            return (
              <div key={slot} className="equip-row">
                <ItemSlot
                  stack={id ? { id, n: 1 } : null}
                  placeholder={SLOT_NAMES[slot]}
                  drag={{ from: "equip", slot }}
                  onDrop={dropOnEquip(slot)}
                  onClick={() => id && game.inventoryAction({ op: "unequip", slot })}
                  onHover={(e) => hoverAt(id, "Klik for at tage af", slot === "offHand" && ITEMS[id ?? ""]?.burn ? torchLeft() : undefined)(e)}
                />
                <span className={`equip-name ${id ? `rarity-${ITEMS[id]?.rarity}` : "muted"}`}>
                  {id ? ITEMS[id]?.name : SLOT_NAMES[slot]}
                </span>
              </div>
            );
          })}
          <div className="stats">
            <div>
              Liv <strong>{character.maxHp}</strong>
              {stats.health > 0 && <span className="muted"> (+{stats.health} fra udstyr)</span>}
            </div>
            <div>
              Kraft <strong>+{stats.power} %</strong>
            </div>
            <div>
              Rustning <strong>{stats.armor}</strong>
              <span className="muted"> (−{Math.round(armorReduction(stats.armor) * 100)} % skade)</span>
            </div>
          </div>
        </div>
        <div className="bag">
          <Keyring keys={inventory.keys ?? []} onHover={hoverAt} />
          <BagBar bags={inventory.bags ?? []} game={game} onHover={hoverAt} />
          <div className="bag-grid">
            {inventory.bag.map((stack, i) => (
              <ItemSlot
                key={i}
                stack={stack}
                drag={{ from: "bag", i }}
                onDrop={dropOnBag(i)}
                onClick={() => clickBag(i, stack)}
                onContextMenu={() => {
                  if (stack && window.confirm(`Smid ${ITEMS[stack.id]?.name ?? "den"} væk?`)) {
                    game.inventoryAction({ op: "destroy", i });
                  }
                }}
                onHover={hoverAt(stack?.id, shop ? sellHint(stack, charm) : bagHint(stack), stack?.burn)}
                disabled={!!stack && !usable(ITEMS[stack.id], self.model, self.level)}
              />
            ))}
          </div>
          <div className="gold">
            <span className="coin" /> {inventory.gold} guld
          </div>
          <div className="muted">
            {shop ? "Klik: sælg" : "Klik: brug/tag på"} · Træk: flyt · Højreklik: smid væk
          </div>
        </div>
      </div>
      {hover && <ItemTooltip id={hover.id} x={hover.x} y={hover.y} hint={hover.hint} burn={hover.burn} />}
    </GameWindow>
  );
}

function sellHint(stack: ItemStack | null, charm: number): string {
  const def = stack ? ITEMS[stack.id] : undefined;
  if (!stack || !def) return "";
  const price = sellPrice(def.value * stack.n, charm);
  return price > 0 ? `Klik for at sælge for ${price} guld` : "Kan ikke sælges";
}

function bagHint(stack: ItemStack | null): string {
  const def = stack ? ITEMS[stack.id] : undefined;
  if (!def) return "";
  if (def.kind === "equipment") return "Klik for at tage på";
  if (def.kind === "consumable") return "Klik for at drikke (eller tryk Q)";
  if (def.kind === "bag") return "Klik for at montere rygsækken";
  return "";
}

function usable(def: ItemDef | undefined, model: CharacterModel, level: number): boolean {
  if (!def || def.kind !== "equipment") return true;
  return equipProblem(def, model, level) === null;
}

export function ItemSlot({
  stack,
  placeholder,
  drag,
  onDrop,
  onClick,
  onContextMenu,
  onHover,
  disabled,
}: {
  stack: ItemStack | null;
  placeholder?: string;
  drag: DragSource;
  onDrop: (src: DragSource) => void;
  onClick: () => void;
  onContextMenu?: () => void;
  onHover: (e: MouseEvent) => void;
  disabled?: boolean;
}) {
  const icon = useItemIcon(stack?.id);
  const [over, setOver] = useState(false);
  const def = stack ? ITEMS[stack.id] : undefined;
  return (
    <button
      type="button"
      className={`item-slot ${def ? `rarity-${def.rarity}` : "empty"} ${over ? "drop-over" : ""} ${disabled ? "unusable" : ""}`}
      data-tip={stack ? undefined : placeholder}
      draggable={!!stack}
      onDragStart={(e: DragEvent) => {
        e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(drag));
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const raw = e.dataTransfer.getData(DRAG_TYPE);
        if (raw) onDrop(JSON.parse(raw) as DragSource);
      }}
      onClick={(e) => {
        // Ellers ville mellemrum (hop) "klikke" på knappen igen.
        e.currentTarget.blur();
        onClick();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onContextMenu?.();
      }}
      onMouseEnter={onHover}
      onMouseMove={onHover}
    >
      {icon && <img src={icon} alt={def?.name ?? ""} draggable={false} />}
      {stack && stack.n > 1 && <span className="item-count">{stack.n}</span>}
    </button>
  );
}

const fmt = (n: number) => String(n).replace(".", ",");

/** Våbnets type og hastighed, fx "Nærkamp · 2,4 s mellem slag". */
export function weaponLine(w: WeaponInfo): string {
  if (w.kind === "focus") return "Trylleredskab · intet auto-angreb";
  if (w.kind === "ranged") return `Skydevåben · ${fmt(w.speed)} s mellem skud · virker ${MIN_RANGED_DISTANCE}–${w.reach} m`;
  return `Nærkamp · ${fmt(w.speed)} s mellem slag${w.reach > MELEE_REACH ? ` · rækker ${fmt(w.reach)} m` : ""}`;
}

/** Beskrivelse af en genstand, når musen holdes over den. */
export function ItemTooltip({ id, x, y, hint, burn }: { id: string; x: number; y: number; hint?: string; burn?: number }) {
  const self = useUiState((s) => s.self);
  const def = ITEMS[id];
  if (!def || !self) return null;
  const problem = def.kind === "equipment" ? equipProblem(def, self.model, self.level) : null;
  const stats = def.stats ?? {};
  const weapon = weaponOfDef(def);
  // Hold tooltippen inde på skærmen.
  const left = Math.min(x + 16, window.innerWidth - 260);
  const top = Math.min(y + 16, window.innerHeight - 220);
  return (
    <div className="item-tooltip" style={{ left, top }}>
      <div className={`tooltip-name rarity-${def.rarity}`}>{def.name}</div>
      <div className="muted">
        {def.slot ? SLOT_NAMES[def.slot] : def.torchFuel ? "Brændstof" : def.kind === "consumable" ? "Drik" : def.kind === "bag" ? `Rygsæk · +${def.bagSlots} pladser` : "Skrammel"}
        {def.twoHanded ? " · tohånds" : ""} · {RARITY_NAMES[def.rarity]}
      </div>
      {weapon && <div>{weaponLine(weapon)}</div>}
      {stats.power ? <div className="stat-line">+{stats.power} % kraft</div> : null}
      {stats.armor ? <div className="stat-line">+{stats.armor} rustning</div> : null}
      {stats.health ? <div className="stat-line">+{stats.health} liv</div> : null}
      {ATTRIBUTE_IDS.map((a) =>
        stats[a] ? (
          <div key={a} className="stat-line">
            +{stats[a]} {ATTRIBUTE_INFO[a].name.toLowerCase()}
          </div>
        ) : null,
      )}
      {def.burn ? (
        <div className="stat-line">
          {burn !== undefined ? `Brænder ${Math.max(1, Math.ceil(burn / 60))} min. endnu` : `Brænder ${Math.round(def.burn / 60)} min.`}
          {def.conjured ? " · forsvinder ved log ud" : ""}
        </div>
      ) : null}
      {def.torchFuel ? (
        <div className="stat-line">
          Faklen i hånden brænder {Math.round(def.torchFuel / 60)} min. længere (højst {MAX_TORCH_BURN / 60} min.)
        </div>
      ) : null}
      {def.heal ? (
        <div className="stat-line">
          Giver {def.heal} liv. Nedkøling {POTION_COOLDOWN} s.
        </div>
      ) : null}
      {def.classes && (
        <div className={problem === "class" ? "requirement-bad" : ""}>
          Kun for: {def.classes.map((c) => CLASSES[c].name).join(", ")}
        </div>
      )}
      {def.level > 1 && <div className={problem === "level" ? "requirement-bad" : ""}>Kræver niveau {def.level}</div>}
      {def.description && <div className="tooltip-description">{def.description}</div>}
      {hint && <div className="tooltip-hint">{hint}</div>}
    </div>
  );
}


/** De monterede rygsække: klik for at tage en af. */
function BagBar({
  bags,
  game,
  onHover,
}: {
  bags: readonly string[];
  game: Game;
  onHover: (id: string | undefined, hint: string) => (e: MouseEvent) => void;
}) {
  return (
    <div className="keyring">
      <span className="muted">
        Rygsække {bags.length}/{MAX_EXTRA_BAGS}
      </span>
      <div className="keyring-keys">
        {Array.from({ length: MAX_EXTRA_BAGS }, (_, n) => (
          <BagIcon key={n} id={bags[n]} onClick={() => bags[n] && game.inventoryAction({ op: "unbag", n })} onHover={onHover(bags[n], "Klik for at tage af")} />
        ))}
      </div>
    </div>
  );
}

function BagIcon({ id, onClick, onHover }: { id?: string; onClick: () => void; onHover: (e: MouseEvent) => void }) {
  const icon = useItemIcon(id);
  return (
    <button
      type="button"
      className={`item-slot small ${id ? `rarity-${ITEMS[id]?.rarity ?? "common"}` : "empty"}`}
      onClick={(e) => {
        e.currentTarget.blur();
        onClick();
      }}
      onMouseEnter={onHover}
      onMouseMove={onHover}
    >
      {icon && <img src={icon} alt={id ? ITEMS[id]?.name ?? "" : ""} draggable={false} />}
    </button>
  );
}

/** Nøgleringen: nøgler fylder intet i tasken, bruges ikke op og tabes ikke. */
function Keyring({ keys, onHover }: { keys: readonly string[]; onHover: (id: string | undefined, hint: string) => (e: MouseEvent) => void }) {
  return (
    <div className="keyring">
      <span className="muted">Nøglering</span>
      {keys.length === 0 && <span className="muted"> · ingen nøgler endnu</span>}
      <div className="keyring-keys">
        {keys.map((id) => (
          <KeyIcon key={id} id={id} onHover={onHover(id, "Nøgler bruges ikke op")} />
        ))}
      </div>
    </div>
  );
}

function KeyIcon({ id, onHover }: { id: string; onHover: (e: MouseEvent) => void }) {
  const icon = useItemIcon(id);
  return (
    <span className={`item-slot small rarity-${ITEMS[id]?.rarity ?? "common"}`} onMouseEnter={onHover} onMouseMove={onHover}>
      {icon && <img src={icon} alt={ITEMS[id]?.name ?? ""} />}
    </span>
  );
}
