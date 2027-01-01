import { Fragment, useState, type MouseEvent } from "react";
import {
  MAX_ACTIVE_QUESTS,
  questKind,
  ABILITIES,
  ITEMS,
  SPECS,
  SPEC_ABILITIES,
  SPEC_SHARED,
  SPEC_LEVEL,
  isSpecId,
  respecCost,
  specsFor,
  NPCS,
  REFUSE_BELOW,
  standingName,
  FACTIONS,
  type FactionId,
  HOUSES,
  HOUSE_ENVOYS,
  houseSwitchCost,
  type HouseId,
  npcFaction,
  priceFactor,
  QUESTS,
  QuestLog,
  buyPrice,
  coinText,
  questCoins,
  questXp,
  describeRequirements,
  npcAvailable,
  objectiveLabel,
  questsFrom,
  rewardChoices,
  rewardItems,
  sellPrice,
  shopEntries,
  unmet,
  type ItemStack,
  type QuestDef,
  type QuestStatus,
  MATERIALS,
  MATERIAL_IDS,
  hasLines,
} from "@onlinerpg/shared";
import { LinesPage } from "./Training";
import { Coins } from "./Coins";
import type { Game } from "../game";
import { itemCounter, progressOf } from "../npcs";
import { useCharm } from "./Character";
import { ItemTooltip, useItemIcon } from "./Inventory";
import { GameWindow } from "./GameWindow";
import { useUiState } from "./store";

const NO_ITEMS: Array<ItemStack | null> = [];

interface Hover {
  id: string;
  x: number;
  y: number;
}

/** Et lille ikon for en genstand med antal og tooltip. */
function ItemIcon({ stack, onHover }: { stack: ItemStack; onHover: (h: Hover | null) => void }) {
  const icon = useItemIcon(stack.id);
  const def = ITEMS[stack.id];
  const hover = (e: MouseEvent) => onHover({ id: stack.id, x: e.clientX, y: e.clientY });
  return (
    <span
      className={`item-slot small rarity-${def?.rarity ?? "common"}`}
      onMouseEnter={hover}
      onMouseMove={hover}
      onMouseLeave={() => onHover(null)}
    >
      {icon && <img src={icon} alt={def?.name ?? ""} />}
      {stack.n > 1 && <span className="item-count">{stack.n}</span>}
    </span>
  );
}

/** Hvad spilleren ser for hver quest: aktive tal for mål og status. */
function useQuestView() {
  const quests = useUiState((s) => s.quests);
  const inventory = useUiState((s) => s.inventory);
  const level = useUiState((s) => s.self?.level ?? 1);
  const factions = useUiState((s) => s.factions);
  const log = new QuestLog(quests ?? { active: {}, done: [] });
  const items = itemCounter(inventory);
  return {
    log,
    progressOfPlayer: progressOf(quests, inventory, level, factions),
    status: (q: QuestDef): QuestStatus => log.status(q.id, level, items, (k) => !!inventory?.keys?.includes(k), progressOf(quests, inventory, level, factions).standing),
    progress: (q: QuestDef): number[] => (log.active[q.id] ? log.progress(q.id, items) : q.objectives.map(() => 0)),
  };
}

function Objectives({ quest, progress }: { quest: QuestDef; progress: number[] }) {
  return (
    <ul className="objectives">
      {quest.objectives.map((o, i) => {
        const n = progress[i] ?? 0;
        return (
          <li key={i} className={n >= o.count ? "objective-done" : ""}>
            {objectiveLabel(o)}
            {o.type === "talk" || o.type === "visit" ? (n >= o.count ? " ✓" : "") : `: ${n}/${o.count}`}
          </li>
        );
      })}
    </ul>
  );
}

/** Valgene hos et huss udsending: slut dig til huset, skift hus eller forlad det. */
function HouseOptions({ game, npcId, house }: { game: Game; npcId: string; house: HouseId }) {
  const mine = useUiState((s) => s.houses?.house ?? "");
  const level = useUiState((s) => s.self?.level ?? 1);
  const name = HOUSES[house].name;
  return (
    <>
      {mine !== house && (
        <button type="button" className="option" onClick={() => game.houseAction({ npc: npcId, op: "join" })}>
          ⚑ {mine ? `Jeg vil skifte til ${name} (${coinText(houseSwitchCost(level))}).` : `Jeg vil slutte mig til ${name}.`}
        </button>
      )}
      {mine === house && (
        <button type="button" className="option" onClick={() => game.houseAction({ npc: npcId, op: "leave" })}>
          ⚑ Jeg vil forlade {name}.
        </button>
      )}
    </>
  );
}

/** Samtalen med en NPC: hilsen, quests og butik. */
export function NpcDialog({ game }: { game: Game }) {
  const dialog = useUiState((s) => s.dialog);
  const model = useUiState((s) => s.self?.model ?? "knight");
  const copper = useUiState((s) => s.inventory?.copper ?? 0);
  const bag = useUiState((s) => s.inventory?.bag ?? NO_ITEMS);
  const view = useQuestView();
  const charm = useCharm();
  const [hover, setHover] = useState<Hover | null>(null);
  const [pick, setPick] = useState<{ quest: string; i: number } | null>(null);
  const npc = dialog ? NPCS[dialog.npc] : undefined;
  if (!dialog || !npc || !npcAvailable(npc, view.progressOfPlayer)) return null;

  const quests = questsFrom(npc.id).filter((q) => ["available", "active", "ready"].includes(view.status(q)));
  // Aktive quests med en besked til denne NPC.
  const messages = Object.keys(view.log.active).flatMap((id) => {
    const quest = QUESTS[id];
    if (!quest) return [];
    return quest.objectives.flatMap((objective, i) => (objective.type === "talk" && objective.npc === npc.id && !view.log.active[id]?.[i] ? [{ quest, objective }] : []));
  });
  const close = () => game.showDialog(null);
  const back = () => game.showDialog({ npc: npc.id, page: "talk" });

  let body;
  // En afleveret (eller ellers utilgængelig) quest viser samtalen igen.
  const openQuest = dialog.page === "quest" && dialog.quest ? QUESTS[dialog.quest] : undefined;
  if (openQuest && ["available", "active", "ready"].includes(view.status(openQuest))) {
    const quest = openQuest;
    const status = view.status(quest);
    const text = status === "ready" ? quest.complete : status === "active" ? quest.progress : quest.offer;
    const rewards = rewardItems(quest.rewards, model);
    const choices = rewardChoices(quest.rewards, model);
    const chosen = pick?.quest === quest.id ? pick.i : undefined;
    body = (
      <>
        <h3 className={`quest-title quest-${questKind(quest.id)}`}>{quest.name}</h3>
        <p className="npc-text">{text}</p>
        <Objectives quest={quest} progress={view.progress(quest)} />
        <div className="rewards">
          <span className="muted">Belønning:</span> {questXp(quest.rewards)} XP
          {quest.rewards.gold > 0 && (
            <>
              {" "}· <Coins copper={questCoins(quest.rewards)} />
            </>
          )}
          {rewards.map((s) => (
            <ItemIcon key={s.id} stack={s} onHover={setHover} />
          ))}
          {choices.length > 1 && (
            <div className="reward-choice">
              <span className="muted">Vælg én{status === "ready" ? "" : " ved aflevering"}:</span>
              {choices.map((id, i) => (
                <button
                  key={id}
                  type="button"
                  className={`choice${chosen === i ? " chosen" : ""}`}
                  disabled={status !== "ready"}
                  aria-pressed={chosen === i}
                  data-tip={ITEMS[id]?.name}
                  onClick={() => setPick({ quest: quest.id, i })}
                >
                  <ItemIcon stack={{ id, n: 1 }} onHover={setHover} />
                  <span className={`choice-name rarity-${ITEMS[id]?.rarity ?? "common"}`}>{ITEMS[id]?.name ?? id}</span>
                </button>
              ))}
            </div>
          )}
          {MATERIAL_IDS.filter((id) => quest.rewards.materials?.[id]).map((id) => (
            <span key={id} className="material" data-tip={MATERIALS[id].text}>
              <i style={{ background: MATERIALS[id].color }} /> {quest.rewards.materials![id]} {MATERIALS[id].name.toLocaleLowerCase("da")}
            </span>
          ))}
          {Object.entries(quest.rewards.houses ?? {}).map(([h, d]) => (
            <span key={h} className="muted">
              {" "}· {HOUSES[h as HouseId]?.name ?? h} {d > 0 ? "+" : ""}{d}
            </span>
          ))}
          {Object.entries(quest.rewards.factions ?? {}).map(([f, d]) => (
            <span key={f} className="muted">
              {" "}· {FACTIONS[f as FactionId]?.name ?? f} {d > 0 ? "+" : ""}{d}
            </span>
          ))}
        </div>
        <div className="dialog-buttons">
          {status === "available" && (
            <button type="button" onClick={() => game.questAction({ op: "accept", q: quest.id, npc: npc.id })}>
              Tag imod
            </button>
          )}
          {status === "ready" && (
            <button type="button" disabled={choices.length > 1 && chosen === undefined} onClick={() => game.questAction({ op: "turnIn", q: quest.id, npc: npc.id, ...(chosen !== undefined ? { choice: chosen } : {}) })}>
              Aflevér
            </button>
          )}
          <button type="button" className="secondary" onClick={back}>
            {status === "available" ? "Nej tak" : "Tilbage"}
          </button>
        </div>
      </>
    );
  } else if (dialog.page === "spec" && npc.trainer && hasLines(model)) {
    body = <LinesPage game={game} npcId={npc.id} onBack={() => game.showDialog({ npc: npc.id, page: "talk" })} />;
  } else if (dialog.page === "spec" && npc.trainer) {
    body = <SpecPage game={game} npcId={npc.id} onBack={back} />;
  } else if (dialog.page === "shop" && npc.shop) {
    const junk = bag
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => s && ITEMS[s.id]?.kind === "junk" && !neededForQuest(view.log, s.id));
    const junkValue = junk.reduce((sum, { s }) => sum + sellPrice(ITEMS[s!.id]!.value * s!.n, charm), 0);
    body = (
      <>
        <ul className="shop-list">
          {shopEntries(npc).map(({ item: id, requires }) => {
            const def = ITEMS[id]!;
            const price = Math.max(1, Math.round(buyPrice(def.value, charm) * priceFactor(view.progressOfPlayer.standing(npcFaction(npc))) * (npc.priceFactor ?? 1)));
            const missing = unmet(requires, view.progressOfPlayer);
            const locked = missing.length > 0;
            return (
              <li key={id} className={locked ? "shop-locked" : ""}>
                <ItemIcon stack={{ id, n: 1 }} onHover={setHover} />
                <span className={`shop-name tooltip-name rarity-${def.rarity}`}>
                  {def.name}
                  {locked && <span className="muted shop-requires"> · Kræver {describeRequirements(missing)}</span>}
                </span>
                <span className="price">
                  <Coins copper={price} />
                </span>
                <button
                  type="button"
                  disabled={locked || copper < price}
                  onClick={() => game.shopAction({ op: "buy", npc: npc.id, item: id })}
                >
                  Køb
                </button>
              </li>
            );
          })}
        </ul>
        <div className="muted">Klik på en ting i tasken for at sælge den.</div>
        <div className="dialog-buttons">
          <span className="gold">
            <Coins copper={copper} />
          </span>
          <button
            type="button"
            disabled={junk.length === 0}
            data-tip="Sælger knogler, krystaller og andet skrammel, som ingen quest skal bruge"
            onClick={() => {
              // Bagfra, så pladsernes numre ikke flytter sig undervejs.
              for (const { i } of [...junk].reverse()) game.shopAction({ op: "sell", npc: npc.id, i });
            }}
          >
            Sælg skrammel{junkValue > 0 ? ` (${junkValue})` : ""}
          </button>
          <button type="button" className="secondary" onClick={back}>
            Tilbage
          </button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        {(() => {
          const standing = view.progressOfPlayer.standing(npcFaction(npc));
          return (
            <>
              <p className="npc-text">
                {standing <= REFUSE_BELOW ? `${npc.name} ser koldt på dig og vender sig bort. Der er ikke noget at tale om.` : npc.greeting}
              </p>
              <div className="muted">
                {FACTIONS[npcFaction(npc)].name}: {standingName(standing)}
              </div>
            </>
          );
        })()}
        {messages.map(({ quest, objective }) => (
          <div key={quest.id} className="npc-message">
            <p className="npc-text">
              <span className="muted">{quest.name}:</span> {objective.text}
            </p>
            <button type="button" className={`option quest-option status-ready quest-${questKind(quest.id)}`} onClick={() => game.questAction({ op: "talk", q: quest.id, npc: npc.id })}>
              <span className="quest-mark">?</span> Aflevér beskeden fra {NPCS[quest.giver]?.name ?? "giveren"}
            </button>
          </div>
        ))}
        <div className="dialog-options">
          {quests.map((q) => {
            const status = view.status(q);
            const mark = status === "available" ? "!" : "?";
            return (
              <button
                key={q.id}
                type="button"
                className={`option quest-option status-${status} quest-${questKind(q.id)}`}
                onClick={() => game.showDialog({ npc: npc.id, page: "quest", quest: q.id })}
              >
                <span className="quest-mark">{mark}</span> {q.name}
                {status === "ready" && <span className="muted"> (klar til at aflevere)</span>}
              </button>
            );
          })}
          {HOUSE_ENVOYS[npc.id] && <HouseOptions game={game} npcId={npc.id} house={HOUSE_ENVOYS[npc.id]!} />}
          {npc.trainer && (
            <button type="button" className="option" onClick={() => game.showDialog({ npc: npc.id, page: "spec" })}>
              {hasLines(model) ? "⚔ Jeg vil træne mine linjer." : "⚔ Jeg vil vælge min vej."}
            </button>
          )}
          {npc.bank && (
            <button type="button" className="option" onClick={() => game.openBank(npc.id)}>
              <span className="coin" /> Jeg vil gerne se min bankboks.
            </button>
          )}
          {npc.shop && (
            <button type="button" className="option" onClick={() => game.showDialog({ npc: npc.id, page: "shop" })}>
              <span className="coin" /> Lad mig se dine varer.
            </button>
          )}
          <button type="button" className="option" onClick={close}>
            Farvel.
          </button>
        </div>
      </>
    );
  }

  return (
    <div className="panel npc-dialog" onMouseLeave={() => setHover(null)}>
      <div className="inventory-header">
        <strong>
          {npc.name} <span className="muted">· {npc.title}</span>
        </strong>
        <button type="button" className="close" aria-label="Luk" onClick={close}>
          ×
        </button>
      </div>
      {body}
      {hover && <ItemTooltip id={hover.id} x={hover.x} y={hover.y} />}
    </div>
  );
}

/** Træneren: vælg eller skift specialisering. */
function SpecPage({ game, npcId, onBack }: { game: Game; npcId: string; onBack: () => void }) {
  const self = useUiState((s) => s.self);
  const copper = useUiState((s) => s.inventory?.copper ?? 0);
  if (!self) return null;
  const options = specsFor(self.model);
  const current = isSpecId(self.spec) ? self.spec : null;
  const cost = respecCost(self.level, current);
  if (self.level < SPEC_LEVEL) {
    return (
      <>
        <p className="npc-text">Kom tilbage, når du er niveau {SPEC_LEVEL}. Så kan jeg vise dig en vej, der passer til dig.</p>
        <div className="dialog-buttons">
          <button type="button" className="secondary" onClick={onBack}>
            Tilbage
          </button>
        </div>
      </>
    );
  }
  return (
    <>
      <p className="npc-text">
        {current
          ? `Du går nu vejen som ${SPECS[current].name}. At skifte koster ${coinText(cost)}.`
          : "Vælg din vej. Første valg er gratis; senere skift koster penge."}
      </p>
      <div className="spec-options">
        {options.map((spec) => {
          // Delte evner (Spor hos Straf) læres sammen med vejen.
          const abilities = [...SPEC_ABILITIES[spec.id], ...(SPEC_SHARED[spec.id] ?? [])].map((id) => ({ ...ABILITIES[id], level: Math.max(ABILITIES[id].level, SPEC_LEVEL) }));
          const chosen = spec.id === current;
          return (
            <div key={spec.id} className={`spec-card${chosen ? " chosen" : ""}`}>
              <strong>{spec.name}</strong>
              <p className="muted">{spec.description}</p>
              <p>{spec.passiveText}</p>
              <ul className="spec-abilities">
                {abilities.map((a) => (
                  <li key={a.id} data-tip={a.description}>
                    <span className="muted">Niv. {a.level}</span> {a.name}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                disabled={chosen || copper < cost}
                onClick={() => game.chooseSpec({ npc: npcId, spec: spec.id })}
              >
                {chosen ? "Din vej" : cost > 0 ? `Vælg (${coinText(cost)})` : "Vælg"}
              </button>
            </div>
          );
        })}
      </div>
      <div className="dialog-buttons">
        <button type="button" className="secondary" onClick={onBack}>
          Tilbage
        </button>
      </div>
    </>
  );
}

function neededForQuest(log: QuestLog, item: string): boolean {
  return Object.keys(log.active).some((q) => QUESTS[q]?.objectives.some((o) => o.type === "collect" && o.item === item));
}

/** Aktive quests i hjørnet, så man kan se, hvor langt man er. */
export function QuestTracker() {
  const view = useQuestView();
  const kinds = QUEST_KINDS.map((kind) => ({ kind, active: view.log.activeOf(kind).map((id) => QUESTS[id]!) })).filter((k) => k.active.length > 0);
  if (kinds.length === 0) return null;
  return (
    <div className="panel quest-tracker">
      {kinds.map(({ kind, active }) => (
        <Fragment key={kind}>
          {kind === "craft" && <div className="tracked-kind quest-craft">Fagquests</div>}
          {active.map((q) => (
            <div key={q.id} className={`tracked-quest quest-${kind}`}>
              <div className="tracked-name">{q.name}</div>
              {view.status(q) === "ready" ? (
                <div className="objective-done">Klar! Aflevér hos {NPCS[q.giver]?.name}.</div>
              ) : (
                <Objectives quest={q} progress={view.progress(q)} />
              )}
            </div>
          ))}
        </Fragment>
      ))}
    </div>
  );
}

const QUEST_KINDS = ["story", "craft"] as const;

/** Questloggen (L): aktive quests med beskrivelse, og mulighed for at opgive dem. */
export function QuestLogWindow({ game }: { game: Game }) {
  const open = useUiState((s) => s.questLogOpen);
  const view = useQuestView();
  if (!open) return null;
  return (
    <GameWindow
      id="questlog"
      className="quest-log"
      title="Quests"
      initial={(w, h) => ({ x: Math.round((w - 420) / 2), y: Math.round(h * 0.18) })}
      width={420}
      onClose={() => game.toggleQuestLog(false)}
    >
      <div className="window-body">
      {QUEST_KINDS.map((kind) => {
        const active = view.log.activeOf(kind).map((id) => QUESTS[id]!);
        return (
          <Fragment key={kind}>
            <h4 className={`spell-section quest-${kind}`}>
              {kind === "craft" ? "Fagquests" : "Quests"} · {active.length} af {MAX_ACTIVE_QUESTS} i gang · {view.log.doneOf(kind)} klaret
            </h4>
            {active.length === 0 && <p className="muted">{kind === "craft" ? "Ingen fagquests i gang. Mestrene i Floddal har et grønt !." : "Ingen quests i gang. Tal med dem, der har et gult !."}</p>}
            {active.map((q) => (
              <div key={q.id} className={`log-quest quest-${kind}`}>
                <div className="tracked-name">{q.name}</div>
                <p className="npc-text">{q.summary}</p>
                <Objectives quest={q} progress={view.progress(q)} />
                <div className="dialog-buttons">
                  <span className="muted">Fra {NPCS[q.giver]?.name}</span>
                  <button
                    type="button"
                    className="link"
                    onClick={() => window.confirm(`Opgive "${q.name}"?`) && game.questAction({ op: "abandon", q: q.id })}
                  >
                    Opgiv
                  </button>
                </div>
              </div>
            ))}
          </Fragment>
        );
      })}
      </div>
    </GameWindow>
  );
}
