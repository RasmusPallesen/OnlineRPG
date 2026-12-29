import { useEffect, useState } from "react";
import { COMPASS_POINTS, bearingTo, clockText, dateText, moonPhase, phaseOf, compassOffset, compassPoint, wrapDegrees, ZONES, isZoneId } from "@onlinerpg/shared";
import type { Game } from "../game";
import { useUiState } from "./store";

/** Kompasbåndets halve bredde i grader, og pixels pr. grad. */
const HALF_VIEW = 100;
const PX_PER_DEG = 1.7;
const WIDTH = HALF_VIEW * 2 * PX_PER_DEG;

interface Reading {
  heading: number;
  x: number;
  z: number;
  /** Verdens tid i døgn. */
  days: number;
  /** Grader celsius. */
  temperature: number;
  /** Meter over havet. */
  height: number;
}

/** Med et rigtigt minustegn. */
const signed = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n)}`;
export const degrees = (t: number) => `${signed(t)} °C`;
export const metres = (h: number) => `${signed(h)} m.o.h.`;

/** Kompasset: altid synligt øverst. Viser retningen man kigger, hjørnerne, steder i zonen med afstand, og dato, klokken, månen, temperaturen og højden. */
export function Compass({ game }: { game: Game }) {
  const [r, setR] = useState<Reading | null>(null);
  const places = useUiState((s) => s.houses?.world.places) ?? [];
  const zoneId = useUiState((s) => s.zoneId);

  useEffect(() => {
    let raf = 0;
    let last = "";
    const loop = () => {
      const info = game.compassInfo();
      if (info) {
        const days = game.worldDays();
        const temperature = game.temperature();
        const height = Math.round(info.y);
        const heading = wrapDegrees((info.heading * 180) / Math.PI);
        // Kun gentegn, når noget er ændret (hel grad eller et skridt i position).
        const key = `${Math.round(heading)}|${Math.round(info.x)}|${Math.round(info.z)}|${Math.floor(days * 24 * 60)}|${temperature}|${height}`;
        if (key !== last) {
          last = key;
          setR({ heading, x: info.x, z: info.z, days, temperature, height });
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [game]);

  if (!r) return null;
  const here = places.filter((p) => p.zone === zoneId);
  // Hjørner og små streger hver 15°.
  const ticks: Array<{ deg: number; label: string | null }> = [];
  for (let deg = 0; deg < 360; deg += 15) ticks.push({ deg, label: deg % 45 === 0 ? COMPASS_POINTS[deg / 45]! : null });
  return (
    <div className="compass" aria-label={`Kompas: ${compassPoint(r.heading)}, ${Math.round(r.heading)} grader`}>
      <div className="compass-strip" style={{ width: WIDTH }}>
        {ticks.map((t) => {
          const off = compassOffset(r.heading, t.deg, PX_PER_DEG);
          if (Math.abs(off) > WIDTH / 2) return null;
          return (
            <span key={t.deg} className={`compass-tick${t.label ? " major" : ""}${t.label === "N" ? " north" : ""}`} style={{ left: WIDTH / 2 + off }}>
              {t.label ?? "|"}
            </span>
          );
        })}
        {here.map((p) => {
          const bearing = bearingTo(r.x, r.z, p.x, p.z);
          const off = compassOffset(r.heading, bearing, PX_PER_DEG);
          if (Math.abs(off) > WIDTH / 2) return null;
          const dist = Math.round(Math.hypot(p.x - r.x, p.z - r.z));
          return (
            <span key={p.id} className="compass-place" style={{ left: WIDTH / 2 + off }} data-tip={`${p.name} · ${dist} m`}>
              ⚑<small>{p.name} · {dist} m</small>
            </span>
          );
        })}
        <span className="compass-pointer">▼</span>
      </div>
      <div className="compass-read">
        {compassPoint(r.heading)} · {Math.round(r.heading)}°{zoneId && isZoneId(zoneId) ? ` · ${ZONES[zoneId].name}` : ""}
      </div>
      <div className="compass-read" aria-label={`${dateText(r.days)}, klokken ${clockText(phaseOf(r.days))}, ${moonPhase(r.days).name}, ${r.temperature} grader, ${r.height} meter over havet`}>
        {moonPhase(r.days).icon} {dateText(r.days)} · {clockText(phaseOf(r.days))} · {degrees(r.temperature)} · {metres(r.height)}
      </div>
    </div>
  );
}
