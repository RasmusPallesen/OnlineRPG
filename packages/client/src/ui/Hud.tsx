import { useEffect, useState, type ButtonHTMLAttributes, type CSSProperties, type DragEvent, type ReactNode, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import {
  ACTION_BAR_ROW,
  ABILITIES,
  castCost,
  GLOBAL_COOLDOWN,
  CLASSES,
  MAX_COMBO_POINTS,
  STATUSES,
  decodeStatuses,
  threatOf,
  ITEMS,
  POTION_COOLDOWN,
  RESOURCE_NAMES,
  RESPAWN_DELAY_SECONDS,
  type AbilityId,
  type BarSlot,
  type Made,
  itemOfBar,
  stackForBar,
  isRangedAbility,
  liveAbility,
  MIN_RANGED_DISTANCE,
  OPENING_WINDOW,
} from "@onlinerpg/shared";
import { TYPE_NAMES, abilityType } from "./abilityType";
import { activeLines, openingText, originText, pathName } from "./lineInfo";
import type { Game } from "../game";
import { useFreePoints } from "./Character";
import { DRAG_TYPE, ItemTooltipBody, useItemIcon, type DragSource } from "./Inventory";
import { useCombatLook } from "./combatSettings";
import { Tonics } from "./Workshop";
import { setUiState, useUiState, type Cooldowns, type TargetInfo } from "./store";

/** Under denne andel af livet bliver billedets kant rød. */
const LOW_HEALTH = 0.3;

/** Små ikoner for buffs og debuffs; tooltip viser navn, virkning og tid tilbage. */
function StatusIcons({ statuses }: { statuses: string }) {
  const list = decodeStatuses(statuses);
  if (list.length === 0) return null;
  return (
    <div className="status-icons">
      {list.map(({ id, left }) => {
        const def = STATUSES[id];
        return (
          <span key={id} className={`status-icon ${def.harmful ? "harmful" : "helpful"}`} data-tip={`${def.name}: ${def.description} (${left} s)`}>
            {def.name.slice(0, 2)}
            <span className="status-left">{left}</span>
          </span>
        );
      })}
    </div>
  );
}

/** Minutter og sekunder, fx 9:05. */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Faklen i venstre hånd: et lille ikon med den tid, den brænder endnu. */
function TorchTimer() {
  const outAt = useUiState((s) => s.torchOutAt);
  const id = useUiState((s) => s.inventory?.equipment.offHand);
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!outAt) return;
    const timer = setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(timer);
  }, [outAt]);
  const def = id ? ITEMS[id] : undefined;
  if (!outAt || !def?.burn) return null;
  const left = (outAt - now) / 1000;
  return (
    <div className={`torch-timer${def.conjured ? " conjured" : ""}${left < 60 ? " low" : ""}`} data-tip={`${def.name}: brænder ${clockText(left)} endnu.${def.conjured ? "" : " En begklud giver 5 minutter mere."}`}>
      <span className="torch-flame" /> {clockText(left)}
    </div>
  );
}

/** Kombinationspoint som små prikker (Skygge). */
function ComboPoints({ points }: { points: number }) {
  return (
    <div className="combo-points" data-tip="Kombinationspoint: bruges af afslutninger">
      {Array.from({ length: MAX_COMBO_POINTS }, (_, i) => (
        <span key={i} className={i < points ? "combo-pip on" : "combo-pip"} />
      ))}
    </div>
  );
}

/** Viser et cast i gang som en bjælke over handlingslinjen. */
export function CastBar() {
  const cast = useUiState((s) => s.cast);
  const now = useNow(!!cast);
  if (!cast) return null;
  const frac = Math.min(1, Math.max(0, (now - cast.start) / (cast.end - cast.start)));
  return (
    <div className="cast-bar">
      <div className="cast-fill" style={{ width: `${frac * 100}%` }} />
      <div className="cast-label">{ABILITIES[cast.a].name}</div>
    </div>
  );
}

/** Målets tunge angreb er på vej: flyt dig, eller afbryd det. */
function HeavyBar({ heavy }: { heavy: NonNullable<TargetInfo["heavy"]> }) {
  const now = useNow(true);
  const frac = Math.min(1, Math.max(0, (now - heavy.start) / (heavy.end - heavy.start)));
  if (heavy.spell) {
    return (
      <div className="heavy-bar spell-bar" data-tip="Fjenden kaster en formular for sin gruppe. Afbryd den med en evne, der bedøver, gør tavs eller afbryder.">
        <div className="cast-fill" style={{ width: `${frac * 100}%` }} />
        <div className="cast-label">{heavy.name}</div>
      </div>
    );
  }
  return (
    <div className="heavy-bar" data-tip="Et tungt angreb. Gå ud af feltet på jorden, eller afbryd det med en evne, der bedøver, gør tavs eller afbryder.">
      <div className="cast-fill" style={{ width: `${frac * 100}%` }} />
      <div className="cast-label">{heavy.name}</div>
    </div>
  );
}

/** Bossens liv, faser og knæk-bjælke øverst på skærmen, når kampen er i gang. */
export function BossBar() {
  const boss = useUiState((s) => s.boss);
  if (!boss) return null;
  const share = Math.max(0, Math.min(1, boss.hp / Math.max(1, boss.maxHp)));
  return (
    <div className="boss-bar">
      <div className="boss-name">{boss.name}</div>
      <div className="boss-life" data-tip={`${boss.hp} / ${boss.maxHp}`}>
        <div className="boss-fill" style={{ width: `${share * 100}%` }} />
        {boss.marks.map((at) => <i key={at} style={{ left: `${at * 100}%` }} />)}
        <span>{Math.ceil(share * 100)} %</span>
      </div>
      {boss.poise !== null && (
        <div className={`boss-poise${boss.broken ? " broken" : ""}`} data-tip="Knæk-bjælken. Skade, afbrydelser og tunge slag, der rammer forbi, slider på den. Når den er tom, er fjenden blottet et stykke tid.">
          <div className="boss-fill" style={{ width: `${boss.broken ? 100 : boss.poise}%` }} />
          {boss.broken && <span>Knækket!</span>}
        </div>
      )}
      {boss.heavy && <HeavyBar heavy={boss.heavy} />}
    </div>
  );
}

/** Rød kant om billedet, når man er ved at dø (følger skyderen "Rystelser"). */
export function LowHealthEdge() {
  const share = useUiState((s) => (s.self && !s.self.dead ? s.self.hp / Math.max(1, s.self.maxHp) : 1));
  const { shake } = useCombatLook();
  if (share >= LOW_HEALTH || shake === 0) return null;
  return <div className="low-health" style={{ opacity: (0.35 + 0.65 * (1 - share / LOW_HEALTH)) * Math.min(1, 0.3 + shake / 70) }} />;
}

/** Egen figur: navn, niveau, livspoint og erfaring. */
export function PlayerFrame() {
  const self = useUiState((s) => s.self);
  const ranks = useUiState((s) => activeLines(s)?.ranks);
  if (!self) return null;
  const path = pathName(self.spec, ranks);
  return (
    <div className="panel unit-frame player-frame">
      <div className="unit-title">
        <span className="unit-level">{self.level}</span> {self.name}
        {path && <span className="muted"> · {path}</span>}
      </div>
      <Bar value={self.hp} max={self.maxHp} kind="hp" />
      <Bar value={self.resource} max={self.maxResource} kind={CLASSES[self.model].resource} />
      {self.model === "rogue" && <ComboPoints points={self.combo} />}
      <StatusIcons statuses={self.statuses} />
      <TorchTimer />
      <Tonics />
      {self.xpToNext > 0 ? (
        <Bar value={self.xp} max={self.xpToNext} kind="xp" label={`${self.xp} / ${self.xpToNext} XP`} />
      ) : (
        <div className="muted">Max niveau</div>
      )}
    </div>
  );
}

/** Det valgte mål. */
export function TargetFrame({ game }: { game: Game }) {
  const target = useUiState((s) => s.target);
  const myLevel = useUiState((s) => s.self?.level ?? 1);
  const auto = useUiState((s) => s.self?.auto ?? "");
  const group = useUiState((s) => s.group);
  if (!target) return null;
  const hostile = target.type === "monster";
  return (
    <div className={`panel unit-frame target-frame ${hostile ? "hostile" : ""}`}>
      <div className="unit-title">
        <span className={`unit-level ${hostile ? levelClass(target.level - myLevel) : ""}`}>{target.level}</span>{" "}
        {target.name}
        {target.dead && <span className="muted"> (død)</span>}
        {auto === target.id && <span className="auto-badge" data-tip="Auto-angreb (R)"> ⚔</span>}
      </div>
      <Bar value={target.hp} max={target.maxHp} kind="hp" />
      {target.heavy && !target.dead && <HeavyBar heavy={target.heavy} />}
      <StatusIcons statuses={target.statuses} />
      {target.type === "player" && !target.dead && target.id !== game.selfId() && (
        <div className="target-actions">
          {!group?.members.some((m) => m.id === target.id) && (
            <button type="button" className="trade-button" onClick={() => game.inviteToGroup(target.id)}>
              Inviter til gruppe
            </button>
          )}
          <button type="button" className="trade-button" onClick={() => game.requestTrade(target.id)}>
            Handel
          </button>
        </div>
      )}
    </div>
  );
}

/** Farve efter hvor svært et monster er i forhold til en selv. */
const levelClass = (diff: number): string => `lvl-${threatOf(diff)}`;

function Bar({ value, max, kind, label }: { value: number; max: number; kind: "hp" | "xp" | "energy" | "mana" | "rage"; label?: string }) {
  const frac = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <div className={`bar bar-${kind}`}>
      <div className="bar-fill" style={{ width: `${frac * 100}%` }} />
      <div className="bar-label">{label ?? `${value} / ${max}`}</div>
    </div>
  );
}

/** Tasten til en plads på handlingslinjen: 1–9, 0, - og =. */
function slotKey(slot: number): string {
  const i = slot % ACTION_BAR_ROW;
  const key = i < 9 ? String(i + 1) : i === 9 ? "0" : i === 10 ? "-" : "=";
  return slot >= ACTION_BAR_ROW ? `Alt+${key}` : key;
}

/** Opdaterer en komponent hver frame, så længe `active` er sand (til nedtællinger). */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!active) return;
    let frame = requestAnimationFrame(function tick() {
      setNow(performance.now());
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);
  return active ? now : performance.now();
}

function remaining(cooldowns: Cooldowns, id: AbilityId, now: number): { left: number; total: number } {
  const own = cooldowns.ends[id];
  const ownLeft = own ? own.end - now : 0;
  const gcdLeft = cooldowns.gcdEnd - now;
  if (ownLeft >= gcdLeft && ownLeft > 0) return { left: ownLeft, total: own!.end - own!.start };
  if (gcdLeft > 0) return { left: gcdLeft, total: cooldowns.gcdEnd - cooldowns.gcdStart };
  return { left: 0, total: 1 };
}

type BarHover = { kind: "item"; id: string; made?: Made; x: number; y: number } | { kind: "ability"; id: AbilityId; x: number; y: number } | { kind: "text"; title: string; text: string; x: number; y: number };

export const KIND_NAMES = { damage: "Skade", heal: "Helbredelse", buff: "Støtte" } as const;
export const STATUS_TARGETS = { target: "på målet", self: "på dig", group: "på gruppen" } as const;

/** Tooltip i samme stil som genstandenes; placeres over musen, fordi handlingslinjen sidder nederst. */
function TooltipBox({ x, y, bare = false, children }: { x: number; y: number; /** Indholdet har selv ramme om sig. */ bare?: boolean; children: ReactNode }) {
  const left = Math.max(8, Math.min(x - 120, window.innerWidth - 260));
  // Uden for handlingslinjen, så "fixed" regnes fra skærmen og ikke fra linjens panel.
  return createPortal(
    <div className={bare ? "item-tooltips" : "item-tooltip"} style={{ left, bottom: window.innerHeight - y + 16 }}>
      {children}
    </div>,
    document.body,
  );
}

/** Beskrivelse af en evne, når musen holdes over den på handlingslinjen. */
function AbilityTooltip({ id, x, y }: { id: AbilityId; x: number; y: number }) {
  const formulas = useUiState((s) => s.skills?.formulas);
  const self = useUiState((s) => s.self);
  if (!self) return null;
  const a = ABILITIES[id];
  const resource = RESOURCE_NAMES[CLASSES[self.model].resource].toLowerCase();
  const cost = castCost(a, self.model, self.level, formulas);
  return (
    <TooltipBox x={x} y={y}>
      <div className="tooltip-name">{a.name}</div>
      <div className="muted">
        <span className={`type-text type-${abilityType(a)}`}>{TYPE_NAMES[abilityType(a)]}</span>
        {" "}· {originText(a)}
      </div>
      {a.power[1] > 0 && (
        <div className="stat-line">
          {a.power[0]}–{a.power[1]} {a.kind === "heal" ? "helbred" : "skade"}
        </div>
      )}
      {cost > 0 && <div className={self.resource < cost ? "requirement-bad" : ""}>Koster {cost} {resource}</div>}
      <div>{a.cast ? `Casttid ${a.cast} s` : "Øjeblikkelig"}</div>
      {a.range > 0 && <div>Rækkevidde {isRangedAbility(a) ? `${MIN_RANGED_DISTANCE}–` : ""}{a.range} m</div>}
      {a.radius ? <div>Område {a.radius} m</div> : null}
      {a.cooldown > 0 && <div>Nedkøling {a.cooldown} s</div>}
      {a.apply?.map((ap) => {
        const st = STATUSES[ap.status];
        return (
          <div key={`${ap.status}${ap.to}`} className="stat-line">
            {st.name} {STATUS_TARGETS[ap.to]} i {ap.duration ?? st.duration} s
          </div>
        );
      })}
      {a.opening && <div className="opening-text">Åbning: {openingText(a)}</div>}
      <div className="tooltip-description">{a.description}</div>
      <div className="tooltip-hint">Klik: brug · Højreklik: menu · Træk: flyt</div>
    </TooltipBox>
  );
}

/** En drik eller et måltid på handlingslinjen: ikon, antal i tasken og drikkenes fælles nedkøling. */
function ItemButton({ id, slot, count, left, dead, onUse, ...rest }: { id: string; slot: number; count: number; left: number; dead: boolean; onUse: () => void } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "id" | "slot">) {
  const icon = useItemIcon(id);
  return (
    <button type="button" className={`ability ability-item${count === 0 ? " ability-used-up" : ""}`} disabled={dead} draggable onClick={onUse} {...rest}>
      <span className="ability-key">{slotKey(slot)}</span>
      {icon && <img className="ability-icon" src={icon} alt={ITEMS[id]!.name} draggable={false} />}
      <span className="item-count">{count}</span>
      <PotionCooldown left={left} />
    </button>
  );
}

/** Skyggen over en drik, mens man venter på at kunne drikke igen. */
function PotionCooldown({ left }: { left: number }) {
  if (left <= 0) return null;
  return (
    <>
      <span className="ability-cooldown" style={{ height: `${(left / (POTION_COOLDOWN * 1000)) * 100}%` }} />
      {left > 1500 && <span className="ability-timer">{Math.ceil(left / 1000)}</span>}
    </>
  );
}

/** En streg, der løber ud, mens åbningen lukker. Tiden regnes, når den vises, og resten klarer CSS. */
function Drain({ ends }: { ends: number }) {
  const [left] = useState(() => Math.max(0, ends - performance.now()));
  return <span className="ability-drain" style={{ animationDuration: `${left}ms`, "--from": left / (OPENING_WINDOW * 1000) } as CSSProperties} />;
}

/** Evner, drikke og måltider på tasterne 1–9, 0, - og =, med nedkøling. */
export function ActionBar({ game }: { game: Game }) {
  const cast = useUiState((s) => s.cast);
  const bar = useUiState((s) => s.bar);
  const formulas = useUiState((s) => s.skills?.formulas);
  const open = useUiState((s) => s.open);
  const openEnds = useUiState((s) => s.openEnds);
  const tooClose = useUiState((s) => s.tooClose);
  const [menu, setMenu] = useState<{ id: AbilityId; slot: number; x: number; y: number } | null>(null);
  const [hover, setHover] = useState<BarHover | null>(null);
  const textHover = (title: string, text: string) => ({
    onMouseMove: (e: MouseEvent<HTMLElement>) => setHover({ kind: "text", title, text, x: e.clientX, y: e.clientY }),
    onMouseLeave: () => setHover(null),
  });
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", key);
    };
  }, [menu]);
  const self = useUiState((s) => s.self);
  const cooldowns = useUiState((s) => s.cooldowns);
  const potionReadyAt = useUiState((s) => s.potionReadyAt);
  const inventory = useUiState((s) => s.inventory);
  const latestEnd = Math.max(
    cooldowns.gcdEnd,
    potionReadyAt,
    ...Object.values(cooldowns.ends).map((c) => c?.end ?? 0),
  );
  const now = useNow(latestEnd > performance.now());
  const potionCount = inventory?.bag.reduce((n, s) => n + (s && ITEMS[s.id]?.heal ? s.n : 0), 0) ?? 0;
  const potionIcon = useItemIcon("minor_potion");
  const freePoints = useFreePoints();
  if (!self) return null;
  const dropOn = (e: DragEvent, slot: number) => {
    e.preventDefault();
    try {
      // Fra tasken: en drik eller et måltid.
      const item = e.dataTransfer.getData(DRAG_TYPE);
      if (item) {
        const src = JSON.parse(item) as DragSource;
        if (src.from === "bag") game.putItemOnBar(src.i, slot);
        return;
      }
      const { id, from } = JSON.parse(e.dataTransfer.getData("text/ability")) as { id: BarSlot; from: number | null };
      if (itemOfBar(id) || ABILITIES[id as AbilityId]) game.moveOnBar(from, slot, id);
    } catch {
      /* hverken en evne eller en genstand */
    }
  };
  const resourceName = RESOURCE_NAMES[CLASSES[self.model].resource].toLowerCase();
  const potionLeft = potionReadyAt - now;
  return (
    <div className="panel action-bar">
      {hover?.kind === "ability" && !menu && <AbilityTooltip id={hover.id} x={hover.x} y={hover.y} />}
      {hover?.kind === "item" && (
        <TooltipBox x={hover.x} y={hover.y} bare>
          <ItemTooltipBody id={hover.id} made={hover.made} hint="Klik: brug · Højreklik: fjern · Træk: flyt" />
        </TooltipBox>
      )}
      {hover?.kind === "text" && (
        <TooltipBox x={hover.x} y={hover.y}>
          <div className="tooltip-name">{hover.title}</div>
          <div className="tooltip-description">{hover.text}</div>
        </TooltipBox>
      )}
      {menu && <AbilityMenu {...menu} onRemove={() => game.moveOnBar(menu.slot, null, menu.id)} />}
      {[1, 0].map((row) => (
      <div key={row} className="action-row">
      {bar.slice(row * ACTION_BAR_ROW, (row + 1) * ACTION_BAR_ROW).map((button, i) => {
        const slot = row * ACTION_BAR_ROW + i;
        if (!button)
          return (
            <div
              key={`empty${slot}`}
              className="ability ability-empty"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => dropOn(e, slot)}
            >
              <span className="ability-key">{slotKey(slot)}</span>
            </div>
          );
        const item = itemOfBar(button);
        // Kan trækkes til en anden plads; slippes den uden for linjen, fjernes den.
        const drag = {
          onDragStart: (e: DragEvent) => {
            setHover(null);
            e.dataTransfer.setData("text/ability", JSON.stringify({ id: button, from: slot }));
          },
          onDragEnd: (e: DragEvent) => {
            if (e.dataTransfer.dropEffect === "none") game.moveOnBar(slot, null, button);
          },
          onDragOver: (e: DragEvent) => e.preventDefault(),
          onDrop: (e: DragEvent) => dropOn(e, slot),
        };
        if (item) {
          const bag = inventory?.bag ?? [];
          return (
            <ItemButton
              key={button}
              id={item}
              slot={slot}
              count={bag.reduce((n, s) => n + (s?.id === item ? s.n : 0), 0)}
              left={ITEMS[item]!.heal || ITEMS[item]!.restore ? potionReadyAt - now : 0}
              dead={self.dead}
              onUse={() => game.useAbility(slot)}
              onMouseMove={(e) => setHover({ kind: "item", id: item, made: bag[stackForBar(bag, item)]?.made, x: e.clientX, y: e.clientY })}
              onMouseLeave={() => setHover(null)}
              onContextMenu={(e) => {
                e.preventDefault();
                setHover(null);
                game.moveOnBar(slot, null, button);
              }}
              {...drag}
            />
          );
        }
        const id = button as AbilityId;
        // Står der en kæde åben, er det dens stilart, knappen bruger.
        const live = liveAbility(id, open, () => true);
        const ability = ABILITIES[live];
        const { left, total } = remaining(cooldowns, live, now);
        const cooling = left > 0;
        const cost = castCost(ability, self.model, self.level, formulas);
        const affordable = self.resource >= cost;
        const blocked = tooClose && isRangedAbility(ability);
        // Det, man selv har åbnet for: en åbning i kampen, eller en afslutning med alle kombinationspoint.
        const waiting = ability.opening ? !open.includes(live) : !!ability.finisher && self.combo === 0;
        const ready = !waiting && !blocked && affordable && !self.dead && left <= GLOBAL_COOLDOWN * 1000 && (!!ability.opening || (!!ability.finisher && self.combo >= MAX_COMBO_POINTS));
        const ends = ready ? openEnds[live] : undefined;
        const state = `${affordable ? "" : " ability-unaffordable"}${blocked ? " ability-blocked" : ""}${ready ? " ability-ready" : waiting ? " ability-closed" : ""}`;
        return (
          <button
            key={id}
            type="button"
            className={`ability type-${abilityType(ability)}${state}${cast?.a === id ? " ability-casting" : ""}`}
            disabled={self.dead}
            onMouseMove={(e) => setHover({ kind: "ability", id: live, x: e.clientX, y: e.clientY })}
            onMouseLeave={() => setHover(null)}
            onClick={() => game.useAbility(slot)}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu({ id, slot, x: e.clientX, y: e.clientY });
            }}
            draggable
            {...drag}
          >
            {ready && <span key={live} className="ability-sweep" />}
            <span className="ability-key">{slotKey(slot)}</span>
            <span className="ability-name">{ability.name}</span>
            {ends !== undefined && <Drain key={ends} ends={ends} />}
            {cost > 0 && <span className={`ability-cost cost-${CLASSES[self.model].resource}`}>{cost}</span>}
            {cooling && (
              <>
                <span className="ability-cooldown" style={{ height: `${(left / total) * 100}%` }} />
                {left > 1500 && <span className="ability-timer">{Math.ceil(left / 1000)}</span>}
              </>
            )}
          </button>
        );
      })}
      {row === 0 && (
      <>
      <button
        type="button"
        className="ability ability-item"
        disabled={self.dead || potionCount === 0}
        {...textHover("Helbredende drik (Q)", "Drikker den drik, der passer bedst. Findes på skeletter.")}
        onClick={() => game.usePotion()}
      >
        <span className="ability-key">Q</span>
        {potionIcon && <img className="ability-icon" src={potionIcon} alt="" />}
        <span className="item-count">{potionCount}</span>
        <PotionCooldown left={potionLeft} />
      </button>
      <button type="button" className="ability bag-button" {...textHover("Taske (B)", "Dine ting og dit udstyr.")} onClick={() => game.toggleInventory()}>
        <span className="ability-key">B</span>
        <span className="ability-name">Taske</span>
      </button>
      <button
        type="button"
        className="ability bag-button"
        {...textHover("Karakter (C)", freePoints > 0 ? `Egenskaber og udstyr. Du har ${freePoints} frie point at bruge.` : "Egenskaber, kampværdier og udstyr.")}
        onClick={() => game.toggleCharacter()}
      >
        <span className="ability-key">C</span>
        <span className="ability-name">Karakter</span>
        {freePoints > 0 && <span className="points-badge">{freePoints}</span>}
      </button>
      <button
        type="button"
        className="ability bag-button"
        {...textHover("Fraktioner (O)", "Din anseelse hos fraktionerne og husene, og krigens gang.")}
        onClick={() => game.toggleFactions()}
      >
        <span className="ability-key">O</span>
        <span className="ability-name">Fraktion</span>
      </button>
      <button type="button" className="ability bag-button" {...textHover("Fag (K)", "De otte fag: dit niveau, dit håndelag, din værkbog og dine materialer.")} onClick={() => game.toggleCrafts()}>
        <span className="ability-key">K</span>
        <span className="ability-name">Fag</span>
      </button>
      <button type="button" className="ability bag-button" {...textHover("Fagtaske (V)", "Dine materialer og håndlavede ting: hvad du har, hvor du finder mere, og hvad du kan lave af det.")} onClick={() => game.toggleCraftBag()}>
        <span className="ability-key">V</span>
        <span className="ability-name">Fagtaske</span>
      </button>
      <button type="button" className="ability bag-button" {...textHover("Kort (M)", "Viser eller skjuler minimappet.")} onClick={() => game.toggleMap()}>
        <span className="ability-key">M</span>
        <span className="ability-name">Kort</span>
      </button>
      </>
      )}
      </div>
      ))}
    </div>
  );
}

/** Når man er død: vent et øjeblik, og genopstå så ved den valgte hjemsten eller zonens startplads. */
export function DeathOverlay({ game }: { game: Game }) {
  const deadSince = useUiState((s) => s.deadSince);
  const now = useNow(deadSince !== null);
  if (deadSince === null) return null;
  const wait = Math.max(0, RESPAWN_DELAY_SECONDS * 1000 - (now - deadSince));
  return (
    <div className="panel death">
      <h2>Du er død</h2>
      <button type="button" disabled={wait > 0} onClick={() => game.requestRespawn()}>
        {wait > 0 ? `Genopstå (${Math.ceil(wait / 1000)})` : `Genopstå ${game.homeText()}`}
      </button>
    </div>
  );
}

/** Kort besked midt på skærmen ("For langt væk." osv.), der forsvinder af sig selv. */
export function FeedbackText() {
  const feedback = useUiState((s) => s.feedback);
  const [visible, setVisible] = useState<number | null>(null);
  useEffect(() => {
    if (!feedback) return;
    setVisible(feedback.id);
    const timer = setTimeout(() => setVisible(null), 1500);
    return () => clearTimeout(timer);
  }, [feedback]);
  if (!feedback || visible !== feedback.id) return null;
  return (
    <div className={`feedback feedback-${feedback.tone}`} key={feedback.id}>
      {feedback.text}
    </div>
  );
}

/** Ens gruppe: navne og livspoint (op til seks). Tom, når man ikke er i en. */
export function GroupFrame({ game }: { game: Game }) {
  const group = useUiState((s) => s.group);
  const me = useUiState((s) => s.playerName);
  if (!group || group.members.length === 0) return null;
  return (
    <div className="panel group-frame">
      {group.members
        .filter((m) => m.name !== me)
        .map((m) => (
          <div
            key={m.name}
            className={`group-member ${m.dead ? "dead" : ""}`}
            data-tip="Klik for at vælge som mål"
            onClick={() => game.selectTarget(m.id)}
          >
            <div className="unit-title">
              <span className="unit-level">{m.level}</span> {m.name}
              {m.name === group.leader && <span className="muted"> ★</span>}
              {m.dead && <span className="muted"> (død)</span>}
              {group.leader === me && (
                <button
                  type="button"
                  className="kick-button crown"
                  data-tip="Gør til gruppeleder"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (window.confirm(`Overdrag lederskabet til ${m.name}?`)) game.promoteInGroup(m.name);
                  }}
                >
                  ★
                </button>
              )}
              {group.leader === me && (
                <button
                  type="button"
                  className="kick-button"
                  data-tip="Smid ud af gruppen"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (window.confirm(`Smid ${m.name} ud af gruppen?`)) game.kickFromGroup(m.name);
                  }}
                >
                  ✕
                </button>
              )}
            </div>
            <Bar value={m.hp} max={m.maxHp} kind="hp" />
            {m.maxResource > 0 && m.model in CLASSES && (
              <Bar value={m.resource} max={m.maxResource} kind={CLASSES[m.model as keyof typeof CLASSES].resource} />
            )}
            <StatusIcons statuses={m.statuses} />
          </div>
        ))}
      <div className="muted">Gruppe {group.members.length}/6 · /g for at skrive</div>
    </div>
  );
}

/** Pop-up når man inviteres til en gruppe: ja eller nej. Lukker selv, når invitationen udløber. */
export function InvitePopup({ onReply }: { onReply: (accept: boolean) => void }) {
  const invite = useUiState((s) => s.invite);
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!invite) return;
    const tick = () => setLeft(Math.max(0, Math.ceil((invite.until - performance.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [invite]);
  useEffect(() => {
    if (invite && left === 0 && invite.until <= performance.now()) setUiState({ invite: null });
  }, [invite, left]);
  if (!invite) return null;
  return (
    <div className="panel invite-popup" role="dialog" aria-label="Gruppeinvitation">
      <div>
        <strong>{invite.from}</strong> inviterer dig i en gruppe.
      </div>
      <div className="muted">Udløber om {left} s</div>
      <div className="dialog-buttons">
        <button type="button" onClick={() => onReply(true)}>
          Ja
        </button>
        <button type="button" className="secondary" onClick={() => onReply(false)}>
          Nej
        </button>
      </div>
    </div>
  );
}

/** Højreklik-menu på en evne: alle detaljer og en knap til at fjerne den fra linjen. */
function AbilityMenu({ id, x, y, onRemove }: { id: AbilityId; x: number; y: number; onRemove: () => void }) {
  const model = useUiState((s) => s.self?.model);
  const formulas = useUiState((s) => s.skills?.formulas);
  const level = useUiState((s) => s.self?.level ?? 1);
  const a = ABILITIES[id];
  const cost = model ? castCost(a, model, level, formulas) : a.cost;
  const resource = model ? RESOURCE_NAMES[CLASSES[model].resource].toLowerCase() : "";
  const target = { enemy: "En fjende", ally: "En makker (eller dig selv)", self: "Dig selv", area: "Området omkring dig" }[a.target];
  const rows: Array<[string, string]> = [
    ["Mål", target],
    ["Pris", cost > 0 ? `${cost} ${resource}` : "Gratis"],
    ["Casttid", a.cast ? `${a.cast} s` : "Øjeblikkelig"],
    ["Nedkøling", a.cooldown > 0 ? `${a.cooldown} s` : "Kun den fælles"],
  ];
  if (a.range > 0) rows.push(["Rækkevidde", `${isRangedAbility(a) ? `${MIN_RANGED_DISTANCE}–` : ""}${a.range} m`]);
  if (a.radius) rows.push(["Radius", `${a.radius} m`]);
  if (a.power[1] > 0) rows.push([a.kind === "heal" ? "Helbredelse" : "Skade", `${a.power[0]}–${a.power[1]}`]);
  if (a.finisher) rows.push(["Afslutning", "Bruger alle kombinationspoint"]);
  if (a.combo) rows.push(["Kombinationspoint", `+${a.combo}`]);
  if (a.gain) rows.push(["Raseri", `+${a.gain}`]);
  if (a.lifesteal) rows.push(["Stjæler liv", `${Math.round(a.lifesteal * 100)} % af skaden`]);
  if (a.taunt) rows.push(["Provokation", `${a.taunt} s`]);
  if (a.threat && a.threat !== 1) rows.push(["Trussel", `×${a.threat}`]);
  return (
    <div
      className="panel ability-menu"
      style={{ left: Math.min(x, window.innerWidth - 280), bottom: window.innerHeight - y + 8 }}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <strong>{a.name}</strong>
      <div className="muted">
        {originText(a)}
      </div>
      <p>{a.description}</p>
      {a.opening && <p className="opening-text">Åbning: {openingText(a)}</p>}
      <table>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td className="muted">{k}</td>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {a.apply?.map((app) => {
        const st = STATUSES[app.status];
        return (
          <div key={app.status} className={st.harmful ? "status-harmful" : "status-helpful"}>
            <strong>{st.name}</strong> ({app.duration ?? st.duration} s): {st.description}
          </div>
        );
      })}
      <button type="button" onClick={onRemove}>
        Fjern fra linjen
      </button>
    </div>
  );
}
