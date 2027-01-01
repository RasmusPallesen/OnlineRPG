import { useState } from "react";
import {
  ABILITIES,
  CROSS_RANK,
  CROSS_RIDDLES,
  FREE_RETRAIN_LEVEL,
  LINES,
  LINE_ABILITIES,
  LINE_IDS,
  LINE_LEVEL,
  LINE_MAX_RANK,
  coinText,
  crossReady,
  crossesOf,
  fitRanks,
  freePoints,
  lineTitle,
  linesOf,
  noRanks,
  presetsOf,
  retrainCost,
  type AbilityId,
  type CharacterModel,
  type LineId,
  type LineRanks,
} from "@onlinerpg/shared";
import type { Game } from "../game";
import { GameWindow } from "./GameWindow";
import { useUiState } from "./store";
import { openingText, originText } from "./lineInfo";

const tip = (id: AbilityId) => {
  const a = ABILITIES[id];
  const need = openingText(a);
  return `${originText(a)}. ${a.description}${need ? ` Kan bruges ${need}.` : ""}`;
};
const same = (a: LineRanks, b: LineRanks) => LINE_IDS.every((id) => a[id] === b[id]);

/** Krydsstilene: navnet, når man har fundet den, ellers gåden eller det, der mangler. */
function CrossStyles({ model, ranks, found }: { model: CharacterModel; ranks: LineRanks; found: readonly AbilityId[] }) {
  return (
    <ul className="cross-styles">
      {crossesOf(model).map((id) => {
        const [a, b] = ABILITIES[id].cross!;
        const known = found.includes(id);
        const ready = crossReady(id, ranks);
        return (
          <li key={id} className={known && ready ? "found" : ready ? "ready" : ""} data-tip={known ? tip(id) : undefined}>
            <strong>{known ? ABILITIES[id].name : "???"}</strong> <span className="muted">{LINES[a].name} + {LINES[b].name}</span>
            {!known && ready && <div className="riddle">»{CROSS_RIDDLES[id]}«</div>}
            {!ready && <div className="muted">Kræver trin {CROSS_RANK} i begge linjer.</div>}
          </li>
        );
      })}
    </ul>
  );
}

/** Træneren: fordel point på klassens fire linjer, prøv dem af, og lær dem. */
export function LinesPage({ game, npcId, onBack }: { game: Game; npcId: string; onBack: () => void }) {
  const level = useUiState((s) => s.self?.level ?? 1);
  const model = useUiState((s) => s.self?.model ?? "knight");
  const copper = useUiState((s) => s.inventory?.copper ?? 0);
  const lines = useUiState((s) => s.skills?.lines);
  const trial = useUiState((s) => s.trial);
  const own = lines?.ranks ?? noRanks();
  const [draft, setDraft] = useState<LineRanks | null>(null);
  const ranks = draft ?? trial ?? own;

  const names = linesOf(model).map((id) => LINES[id].name.toLocaleLowerCase("da"));

  if (level < LINE_LEVEL) {
    return (
      <>
        <p className="npc-text">Kom tilbage, når du er niveau {LINE_LEVEL}. Så begynder vi med {names.slice(0, -1).join(", ")} og {names.at(-1)}, og du bestemmer selv blandingen.</p>
        <div className="dialog-buttons">
          <button type="button" className="secondary" onClick={onBack}>Tilbage</button>
        </div>
      </>
    );
  }

  const left = freePoints(ranks, level);
  const cost = retrainCost(own, ranks, level);
  const changed = !same(ranks, own);
  const step = (id: LineId, by: number) => setDraft({ ...ranks, [id]: ranks[id] + by });
  const title = lineTitle(ranks);
  return (
    <>
      <p className="npc-text">
        Hvert trin koster lige så mange point som trinnets tal. {level <= FREE_RETRAIN_LEVEL ? `Til og med niveau ${FREE_RETRAIN_LEVEL} må du træne om gratis.` : "Nye trin er gratis, men skal en linje ned, koster det."}
      </p>
      <div className="line-head">
        <strong className={left < 0 ? "requirement-bad" : ""}>{left} point tilbage</strong>
        <span className="muted">{title}</span>
      </div>
      <div className="line-presets">
        <span className="muted">Forslag:</span>
        {presetsOf(model).map((p) => (
          <button key={p.id} type="button" className="secondary" data-tip={p.text} onClick={() => setDraft(fitRanks(p.goal, level))}>{p.name}</button>
        ))}
        <button type="button" className="secondary" disabled={same(ranks, own)} onClick={() => setDraft({ ...own })}>Som nu</button>
      </div>
      <div className="line-rows">
        {linesOf(model).map((id) => {
          const rank = ranks[id];
          // Det første trin er gratis.
          const next = rank === 0 ? 0 : rank + 1;
          return (
            <div key={id} className={`line-row line-${id}`}>
              <div className="line-row-head">
                <strong data-tip={LINES[id].description}>{LINES[id].name}</strong>
                <button type="button" aria-label={`${LINES[id].name} ned`} disabled={rank === 0} onClick={() => step(id, -1)}>−</button>
                <span className="line-rank">{rank}</span>
                <button type="button" aria-label={`${LINES[id].name} op`} data-tip={rank < LINE_MAX_RANK ? (next ? `Koster ${next} point` : "Gratis") : undefined} disabled={rank >= Math.min(level, LINE_MAX_RANK) || next > left} onClick={() => step(id, 1)}>+</button>
                <span className="muted">{LINES[id].passive(rank)}</span>
              </div>
              <div className="line-track"><div style={{ width: `${(rank / LINE_MAX_RANK) * 100}%` }} /></div>
              <div className="line-styles">
                {LINE_ABILITIES[id].map((a) => (
                  <span key={a} className={ABILITIES[a].level <= rank ? "learned" : ""} data-tip={tip(a)}>
                    <small>{ABILITIES[a].level}</small> {ABILITIES[a].name}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <h4 className="spell-section">Krydsstile</h4>
      <CrossStyles model={model} ranks={ranks} found={lines?.found ?? []} />
      <div className="dialog-buttons">
        <button type="button" disabled={!changed || left < 0 || copper < cost} onClick={() => { game.trainLines({ op: "learn", npc: npcId, ranks }); setDraft(null); }}>
          {cost > 0 ? `Træn om (${coinText(cost)})` : "Træn"}
        </button>
        <button type="button" className="secondary" disabled={!changed || left < 0} data-tip="Koster intet og gemmer intet. Virker kun på øvelsesfægterne ved træneren." onClick={() => { game.trainLines({ op: "try", npc: npcId, ranks }); onBack(); game.showDialog(null); }}>
          Prøv mod øvelsesfægterne
        </button>
        <button type="button" className="secondary" onClick={onBack}>Tilbage</button>
      </div>
    </>
  );
}

const number = new Intl.NumberFormat("da-DK", { maximumFractionDigits: 0 });

/** Prøvepladsen: hvad man prøver, og hvor meget skade det gør på øvelsesfægterne. */
export function TrialPanel({ game }: { game: Game }) {
  const trial = useUiState((s) => s.trial);
  const sparring = useUiState((s) => s.sparring);
  if (!trial && !sparring) return null;
  const seconds = sparring ? Math.max(1, sparring.last - sparring.start) : 1;
  return (
    <GameWindow
      id="trial"
      className="trial-window"
      title={trial ? `Prøve · ${lineTitle(trial)}` : "Øvelse"}
      initial={(w) => ({ x: w - 300, y: 320 })}
      width={260}
      onClose={() => (trial ? game.trainLines({ op: "stop", npc: "" }) : game.clearSparring())}
    >
      {trial && <div>{LINE_IDS.filter((id) => trial[id] > 0).map((id) => `${LINES[id].name} ${trial[id]}`).join(" · ")}</div>}
      <div className="trial-number">{sparring ? number.format(sparring.damage / seconds) : "–"} <span className="muted">skade i sekundet</span></div>
      <div className="muted">{sparring ? `${number.format(sparring.damage)} skade på ${number.format(seconds)} s` : "Slå på en øvelsesfægter. Den drejer langsomt, så du kan nå om på siden."}</div>
      {trial && <p className="muted">Intet er gemt. Tal med træneren for at beholde linjerne; lukker du vinduet, har du dine egne igen.</p>}
    </GameWindow>
  );
}
