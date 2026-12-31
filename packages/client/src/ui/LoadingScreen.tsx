import { useEffect, useState } from "react";
import { ZONES } from "@onlinerpg/shared";
import type { ArrivalInfo } from "../engine/arrival";
import { useUiState } from "./store";
import { TIPS, ZONE_ART, zoneArt } from "./zoneArt";

/** Så længe (ms) toner skærmen væk; det samme som i styles.css. */
const FADE_MS = 700;
const TIP_MS = 9000;

/** Dækker spillet med zonens billede, til scenen er indlæst og kører jævnt (6.167), og toner så over i verden. */
export function LoadingScreen() {
  const arrival = useUiState((s) => s.arrival);
  /** Det sidste, der blev vist, så billedet kan tone væk, når ankomsten er forbi. */
  const [shown, setShown] = useState<ArrivalInfo | null>(arrival);
  if (arrival && arrival !== shown) setShown(arrival);
  useEffect(() => {
    if (arrival || !shown) return;
    const timer = setTimeout(() => setShown(null), FADE_MS);
    return () => clearTimeout(timer);
  }, [arrival, shown]);
  const info = arrival ?? shown;
  if (!info) return null;
  return <Screen key={info.zone} info={arrival ? info : { ...info, progress: 1 }} leaving={!arrival} />;
}

function Screen({ info, leaving }: { info: ArrivalInfo; leaving: boolean }) {
  const [tip, setTip] = useState(() => Math.floor(Math.random() * TIPS.length));
  useEffect(() => {
    const timer = setInterval(() => setTip((i) => (i + 1) % TIPS.length), TIP_MS);
    return () => clearInterval(timer);
  }, []);
  const percent = Math.round(info.progress * 100);
  return (
    <div className={`loading-screen ${leaving ? "leaving" : ""}`} aria-busy={!leaving}>
      <img className="backdrop drift" src={zoneArt(info.zone)} alt="" />
      <div className="loading-words">
        <h1>{ZONES[info.zone].name}</h1>
        <p>{ZONE_ART[info.zone].words}</p>
      </div>
      <div className="loading-foot">
        <p className="loading-tip" key={tip}>
          {TIPS[tip]}
        </p>
        <div className="loading-bar" role="progressbar" aria-label="Indlæser" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <div style={{ transform: `scaleX(${info.progress})` }} />
        </div>
        <div className="loading-step" role="status">
          {info.step}
        </div>
      </div>
    </div>
  );
}
