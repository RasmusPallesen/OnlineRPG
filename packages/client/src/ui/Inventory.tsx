import { useEffect, useState, type DragEvent, type MouseEvent } from "react";
import {
  EQUIP_SLOTS,
  MAX_EXTRA_BAGS,
  ITEMS,
  MAX_TORCH_BURN,
  CAMPFIRE_LOGS,
  CAMPFIRE_MAX,
  CAMPFIRE_PER_LOG,
  CAMPFIRE_START,
  POTION_COOLDOWN,
  RARITY_NAMES,
  ITEM_SLOT_NAMES,
  SLOT_NAMES,
  ARMOR_TYPE_NAMES,
  armorReduction,
  fitsSlot,
  equipProblem,
  equipTarget,
  slotsFor,
  CLASSES,
  ATTRIBUTE_IDS,
  ATTRIBUTE_INFO,
  characterStats,
  NO_ATTRIBUTES,
  sellPrice,
  coinText,
  gearStats,
  statsOf,
  itemTitle,
  madeText,
  STUFF,
  RARE,
  runeText,
  wildName,
  baseInfo,
  tonicStats,
  withTonics,
  QUALITY_NAMES,
  TONIC_QUALITY,
  type ItemStats,
  type Made,
  type CharacterModel,
  type EquipSlot,
  type ItemDef,
  type ItemStack,
  type WeaponInfo,
  weaponOfDef,
  MIN_RANGED_DISTANCE,
  MELEE_REACH,
  offhandChance,
  offhandRank,
  noRanks,
  wieldOf,
} from "@onlinerpg/shared";
import { activeLines } from "./lineInfo";
import { itemIcon } from "../engine/itemIcons";
import { Coins } from "./Coins";
import type { Game } from "../game";
import { useCharm } from "./Character";
import { GameWindow } from "./GameWindow";
import { statLine } from "./statLine";
import { getUiState, useUiState } from "./store";

export type DragSource = { from: "bag"; i: number } | { from: "bank"; i: number; inner?: number } | { from: "equip"; slot: EquipSlot };
export const DRAG_TYPE = "application/x-onlinerpg-item";

/** Ikonet for en genstand (tegnes første gang det skal bruges). */
export function useItemIcon(id: string | undefined, size?: number): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    setUrl(null);
    if (!id) return;
    let alive = true;
    void itemIcon(id, size).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [id, size]);
  return url;
}

interface Hover {
  id: string;
  x: number;
  y: number;
  burn?: number;
  made?: Made;
  hint: string;
  /** Falsk for udstyr, man allerede har på. */
  compare: boolean;
}

/** Udstyr til venstre, tasken til højre. Åbnes med B eller I. */
export function InventoryWindow({ game }: { game: Game }) {
  const open = useUiState((s) => s.inventoryOpen);
  const inventory = useUiState((s) => s.inventory);
  const self = useUiState((s) => s.self);
  const dialog = useUiState((s) => s.dialog);
  const banking = useUiState((s) => s.bank !== null);
  const spent = useUiState((s) => s.attributes);
  const ranks = useUiState((s) => activeLines(s)?.ranks);
  const charm = useCharm();
  const [hover, setHover] = useState<Hover | null>(null);
  const tonics = useUiState((s) => s.skills?.tonics);
  if (!open || !inventory || !self) return null;
  // Står man i en butik, sælger et klik i tasken.
  const shop = dialog?.page === "shop" ? dialog.npc : null;
  const clickBag = (i: number, stack: ItemStack | null, one: boolean) => {
    if (!stack) return;
    // Er bankboksen åben, sætter et klik tingen ind.
    if (banking) return game.bankAction({ op: "put", i, ...(one ? { n: 1 } : {}) });
    if (!shop) return game.inventoryAction({ op: "use", i });
    const def = ITEMS[stack.id];
    const precious = def?.kind === "equipment" && (def.rarity !== "common" || !!stack.made);
    if (!precious || window.confirm(`Sælg ${itemTitle(stack.id, stack.made)} for ${coinText(sellPrice(def.value * stack.n, charm))}?`)) {
      game.shopAction({ op: "sell", npc: shop, i });
    }
  };

  const stats = withTonics(gearStats(inventory.equipment, inventory.made), tonics, Date.now());
  const character = characterStats(self.model, self.level, spent ?? NO_ATTRIBUTES, stats, wieldOf(inventory.equipment), null, ranks && { ranks, found: [] });
  const hoverAt = (id: string | undefined, hint: string, burn?: number, compare = true, made?: Made) => (e: MouseEvent) =>
    setHover(id ? { id, x: e.clientX, y: e.clientY, hint, burn, compare, made } : null);
  const torchLeft = () => (getUiState().torchOutAt - performance.now()) / 1000;

  const dropOnBag = (i: number) => (src: DragSource) => {
    if (src.from === "bag") game.inventoryAction({ op: "move", from: src.i, to: i });
    else if (src.from === "bank") game.bankAction({ op: "take", i: src.i, to: i, ...(src.inner === undefined ? {} : { inner: src.inner }) });
    else game.inventoryAction({ op: "unequip", slot: src.slot, to: i });
  };
  const dropOnEquip = (slot: EquipSlot) => (src: DragSource) => {
    if (src.from !== "bag") return;
    const stack = inventory.bag[src.i];
    if (stack && fitsSlot(ITEMS[stack.id], slot)) game.inventoryAction({ op: "equip", i: src.i, slot });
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
          <div className="equip-grid">
          {EQUIP_SLOTS.map((slot) => {
            const id = inventory.equipment[slot];
            return (
              <ItemSlot
                key={slot}
                stack={id ? { id, n: 1, made: inventory.made?.[slot] } : null}
                placeholder={SLOT_NAMES[slot]}
                drag={{ from: "equip", slot }}
                onDrop={dropOnEquip(slot)}
                onClick={() => id && game.inventoryAction({ op: "unequip", slot })}
                onHover={(e) => hoverAt(id, "Klik for at tage af", slot === "offHand" && ITEMS[id ?? ""]?.burn ? torchLeft() : undefined, false, inventory.made?.[slot])(e)}
              />
            );
          })}
          </div>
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
                onClick={(e) => clickBag(i, stack, e.shiftKey)}
                onContextMenu={() => {
                  if (stack && window.confirm(`Smid ${itemTitle(stack.id, stack.made)} væk?`)) {
                    game.inventoryAction({ op: "destroy", i });
                  }
                }}
                onHover={hoverAt(stack?.id, banking ? "Klik for at sætte i banken (Shift: kun én)" : shop ? sellHint(stack, charm) : bagHint(stack), stack?.burn, true, stack?.made)}
                disabled={!!stack && !usable(ITEMS[stack.id], self.model, self.level)}
              />
            ))}
          </div>
          <div className="gold">
            <Coins copper={inventory.copper} />
            <button type="button" className="craft-button" data-tip="Materialer og håndlavede ting, samlet ét sted" onClick={() => game.toggleCraftBag()}>
              Fagtaske (V)
            </button>
          </div>
          <div className="muted">
            {banking ? "Klik: sæt i banken" : shop ? "Klik: sælg" : "Klik: brug/tag på"} · Træk: flyt (drikke og mad også til handlingslinjen) · Højreklik: smid væk
          </div>
        </div>
      </div>
      {hover && <ItemTooltip id={hover.id} x={hover.x} y={hover.y} hint={hover.hint} burn={hover.burn} made={hover.made} compare={hover.compare} />}
    </GameWindow>
  );
}

function sellHint(stack: ItemStack | null, charm: number): string {
  const def = stack ? ITEMS[stack.id] : undefined;
  if (!stack || !def) return "";
  const price = sellPrice(def.value * stack.n, charm);
  return price > 0 ? `Klik for at sælge for ${coinText(price)}` : "Kan ikke sælges";
}

const capital = (s: string) => s.charAt(0).toLocaleUpperCase("da") + s.slice(1);

function bagHint(stack: ItemStack | null): string {
  const def = stack ? ITEMS[stack.id] : undefined;
  if (!def) return "";
  if (def.kind === "equipment") return "Klik for at tage på";
  if (def.tonic) return def.tonic.slot === "food" ? "Klik for at spise (ikke midt i en kamp)" : "Klik for at drikke";
  if (def.kind === "consumable" && !def.heal) return "Klik for at bruge";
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
  onClick: (e: MouseEvent) => void;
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
        onClick(e);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onContextMenu?.();
      }}
      onMouseEnter={onHover}
      onMouseMove={onHover}
    >
      {icon && <img src={icon} alt={def?.name ?? ""} draggable={false} />}
      {!stack && placeholder && <span className="slot-label">{placeholder}</span>}
      {stack?.made && <span className={`quality-mark quality-${stack.made.q}`} />}
      {stack && stack.n > 1 && <span className="item-count">{stack.n}</span>}
    </button>
  );
}

const fmt = (n: number) => String(n).replace(".", ",");

/** Våbnets type og hastighed, fx "Nærkamp · 2,4 s mellem slag". */
export function weaponLine(w: WeaponInfo, offHand = false, left = 0): string {
  // Venstre hånd slår kun med hos den, der har trænet Klinger (6.177); hos andre giver våbnet kun sine tal.
  if (offHand && w.kind === "melee") return left > 0 ? `Venstre hånd · slår med ${Math.round(offhandChance(left) * 100)} % af gangene, halv skade` : "Venstre hånd · slår ikke selv, men giver sin kraft";
  if (w.kind === "focus") return "Trylleredskab · intet auto-angreb";
  if (w.kind === "ranged") return `Skydevåben · ${fmt(w.speed)} s mellem skud · virker ${MIN_RANGED_DISTANCE}–${w.reach} m`;
  return `Nærkamp · ${fmt(w.speed)} s mellem slag${w.reach > MELEE_REACH ? ` · rækker ${fmt(w.reach)} m` : ""}`;
}

/** Udstyrets tal, som sammenligningen viser forskellen på. */
export const COMPARED_STATS = [
  { key: "power", label: "% kraft" },
  { key: "armor", label: "rustning" },
  { key: "health", label: "liv" },
  ...ATTRIBUTE_IDS.map((a) => ({ key: a, label: ATTRIBUTE_INFO[a].name.toLowerCase() })),
] as const;

/**
 * Beskrivelse af en genstand, når musen holdes over den. Er det udstyr, man ikke
 * har på, vises det, der sidder i samme plads (og evt. den anden hånd), ved siden
 * af, og tallene viser, hvad der ændres ved at tage det på (`compare`).
 */
export function ItemTooltip({ id, x, y, hint, burn, made, compare = true }: { id: string; x: number; y: number; hint?: string; burn?: number; made?: Made; compare?: boolean }) {
  const self = useUiState((s) => s.self);
  const equipment = useUiState((s) => s.inventory?.equipment);
  const worn = useUiState((s) => s.inventory?.made);
  const def = ITEMS[id];
  if (!def || !self) return null;
  const placed = compare && def.kind === "equipment" && equipment ? equipTarget(id, equipment) : null;
  // Alle pladser genstanden kan sidde i (begge ringe), plus den anden hånd ved tohåndsvåben.
  const shown = placed ? [...new Set([...slotsFor(def.slot!), ...placed.off])].filter((s) => equipment![s]) : [];
  const delta = placed ? statDelta(statsOf(id, made), placed.off.map((s) => statsOf(equipment![s]!, worn?.[s]))) : null;
  const n = 1 + shown.length;
  // Hold tooltipperne inde på skærmen; er der ikke plads til højre, kommer de til venstre for musen.
  const width = n * 262 + (n - 1) * 6; // 240 px + polstring og kant
  const left = x + 16 + width <= window.innerWidth ? x + 16 : Math.max(4, x - 16 - width);
  const top = Math.min(y + 16, window.innerHeight - 260);
  return (
    <div className="item-tooltips" style={{ left, top }}>
      <ItemTooltipBody id={id} hint={hint} burn={burn} made={made} delta={delta} />
      {shown.map((slot) => (
        <ItemTooltipBody key={slot} id={equipment![slot]!} made={worn?.[slot]} label={`Har på nu · ${SLOT_NAMES[slot]}`} />
      ))}
    </div>
  );
}

/** Hvad tallene ændres med, når genstanden tages på i stedet for det, den erstatter. */
export function statDelta(gain: Partial<ItemStats>, replaced: Partial<ItemStats>[]) {
  return COMPARED_STATS.map((s) => ({ ...s, d: (gain[s.key] ?? 0) - replaced.reduce((n, r) => n + (r[s.key] ?? 0), 0) })).filter((s) => s.d !== 0);
}

export function ItemTooltipBody({
  id,
  hint,
  burn,
  made,
  label,
  delta,
}: {
  id: string;
  hint?: string;
  burn?: number;
  made?: Made;
  label?: string;
  delta?: ReturnType<typeof statDelta> | null;
}) {
  const left = useUiState((s) => offhandRank(activeLines(s)?.ranks ?? noRanks()));
  const self = useUiState((s) => s.self);
  const def = ITEMS[id];
  if (!def || !self) return null;
  const problem = def.kind === "equipment" ? equipProblem(def, self.model, self.level) : null;
  const stats = statsOf(id, made);
  const weapon = weaponOfDef(def);
  return (
    <div className={`item-tooltip${label ? " item-tooltip-equipped" : ""}`}>
      {label && <div className="tooltip-label">{label}</div>}
      <div className={`tooltip-name rarity-${def.rarity}`}>{itemTitle(id, made)}</div>
      {made && <div className={`quality-text quality-${made.q}`}>{madeText(id, made)}</div>}
      <div className="muted">
        {def.slot ? `${ITEM_SLOT_NAMES[def.slot]}${def.armorType ? ` · ${ARMOR_TYPE_NAMES[def.armorType].toLocaleLowerCase("da")}` : ""}` : def.torchFuel || def.firewood ? "Brændstof" : def.tonic?.slot === "food" ? "Måltid" : def.kind === "consumable" ? "Drik" : def.kind === "bag" ? `Rygsæk · +${def.bagSlots} pladser` : "Skrammel"}
        {def.twoHanded ? " · tohånds" : ""} · {RARITY_NAMES[def.rarity]}
      </div>
      {weapon && <div>{weaponLine(weapon, def.slot === "offHand", left)}</div>}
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
      {made?.metal && <div className="muted">{STUFF[made.metal].trait}</div>}
      {made?.rare && <div className="rare-text">{RARE[made.rare].trait}</div>}
      {made?.gem && (
        <div className="gem-text">
          {capital(baseInfo(made.gem.id).name)}, {QUALITY_NAMES[made.gem.q].toLocaleLowerCase("da")} slebet
        </div>
      )}
      {made?.rune && (
        <div className="rune-text">
          {capital(runeText(made.rune))} <span className="muted">({wildName(made.rune.wild)})</span>
        </div>
      )}
      {def.tonic && (
        <div className="stat-line">
          {statLine(tonicStats(id, made?.q ?? 1))} i {def.tonic.minutes} min.
        </div>
      )}
      {def.restore && <div className="stat-line">Giver {Math.round(def.restore * TONIC_QUALITY[made?.q ?? 1] * 100)} % mana eller energi</div>}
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
      {def.firewood ? (
        <div className="stat-line">
          {CAMPFIRE_LOGS} stykker tænder et lejrbål ({CAMPFIRE_START / 60} min.). Ét stykke på et bål giver {CAMPFIRE_PER_LOG / 60} min. mere (højst {CAMPFIRE_MAX / 60} min.)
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
      {delta && delta.length > 0 && (
        <div className="tooltip-compare">
          <div className="muted">Hvis du tager den på:</div>
          {delta.map((s) => (
            <div key={s.key} className={s.d > 0 ? "stat-up" : "stat-down"}>
              {s.d > 0 ? "+" : "−"}
              {Math.abs(s.d)} {s.label}
            </div>
          ))}
        </div>
      )}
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
