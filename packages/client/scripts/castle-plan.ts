/**
 * Tegner planen over Vampyrfyrstens slot (de fire niveauer) som én SVG ud fra layoutet i
 * packages/shared/src/world/castle.ts. Nord er opad og øst til højre. Standard: docs/design/img/castle-plan.svg.
 *
 *   pnpm --filter @onlinerpg/client castle-plan [uddata.svg]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CASTLE_FLOORS, CASTLE_FLOOR_IDS, CASTLE_SIZE, CASTLE_STAIRS, type CastleFloorId, type RoomKind } from "@onlinerpg/shared";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(process.argv[2] ?? path.join(here, "../../../docs/design/img/castle-plan.svg"));

const S = 5; // pixels pr. meter
const PAD = 28;
const W = CASTLE_SIZE * S;
const FILL: Record<RoomKind, string> = { hall: "#3b3350", corridor: "#2c2c38", cell: "#3a2b2b", chamber: "#33404a", workshop: "#2f4a3c", stair: "#5a4a2a", secret: "#5a2a45", courtyard: "#2d4a2d" };
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
// Nord opad, øst til højre: x mod vest, så skærmens x er -x.
const px = (x: number) => (CASTLE_SIZE / 2 - x) * S;
const py = (z: number) => (CASTLE_SIZE / 2 - z) * S;

function floorSvg(id: CastleFloorId): string {
  const f = CASTLE_FLOORS[id];
  const g: string[] = [`<rect width="${W}" height="${W}" fill="#14131a" stroke="#555" />`];
  for (const v of f.voids) {
    g.push(`<rect x="${px(v.x1)}" y="${py(v.z1)}" width="${(v.x1 - v.x0) * S}" height="${(v.z1 - v.z0) * S}" fill="url(#hatch)" stroke="#888" stroke-dasharray="4 3"><title>${esc(v.note)}</title></rect>`);
  }
  for (const r of f.rooms) {
    const x = px(r.x1);
    const y = py(r.z1);
    const w = (r.x1 - r.x0) * S;
    const h = (r.z1 - r.z0) * S;
    g.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${FILL[r.kind]}" stroke="#d9c9a0" stroke-width="2"><title>${esc(r.name)}: ${esc(r.note)}</title></rect>`);
    const size = Math.max(6, Math.min(12, Math.min(w, h) / 5));
    const label = Math.min(w, h) < 50 ? r.name.replace("Sovekammer ", "Sove ").replace("Celle ", "") : r.name;
    g.push(`<text x="${x + w / 2}" y="${y + h / 2}" font-size="${size}" fill="#f2ecd8" text-anchor="middle" dominant-baseline="middle">${esc(label)}</text>`);
  }
  for (const d of f.doors) {
    const lo = Math.min(d.from, d.to);
    const hi = Math.max(d.from, d.to);
    const color = d.kind === "secret" ? "#e24a8d" : d.kind === "gate" ? "#ffcc33" : "#ffffff";
    if (d.axis === "x") g.push(`<line x1="${px(hi)}" x2="${px(lo)}" y1="${py(d.at)}" y2="${py(d.at)}" stroke="${color}" stroke-width="5"${d.kind === "secret" ? ' stroke-dasharray="4 3"' : ""} />`);
    else g.push(`<line x1="${px(d.at)}" x2="${px(d.at)}" y1="${py(hi)}" y2="${py(lo)}" stroke="${color}" stroke-width="5"${d.kind === "secret" ? ' stroke-dasharray="4 3"' : ""} />`);
  }
  for (const s of CASTLE_STAIRS) {
    if (s.from !== id && s.to !== id) continue;
    const up = (s.from === id ? CASTLE_FLOORS[s.to].level : CASTLE_FLOORS[s.from].level) > f.level;
    const { x0, x1, z0, z1 } = s.rect;
    g.push(`<rect x="${px(x1)}" y="${py(z1)}" width="${(x1 - x0) * S}" height="${(z1 - z0) * S}" fill="#c9a24a" fill-opacity="0.55" stroke="#ffd36b" stroke-width="2"><title>${esc(s.name)}</title></rect>`);
    g.push(`<text x="${(px(x0) + px(x1)) / 2}" y="${py(z1) - 7}" font-size="10" fill="#fff" text-anchor="middle">${up ? "▲" : "▼"} ${esc(s.name)}</text>`);
  }
  g.push(`<text x="8" y="16" font-size="15" fill="#ffe9a8">${esc(f.name)} (niveau ${f.level}, loft ${f.ceiling} m, fjender ${f.levelRange[0]}–${f.levelRange[1]})</text>`);
  return g.join("\n");
}

const cols = 2;
const cell = W + PAD;
const svgW = cols * cell + PAD;
const svgH = 2 * (cell + 8) + PAD;
// Øverst de øverste etager (som en tegning af et hus set fra siden), nederst kælderen.
const order: CastleFloorId[] = ["second", "first", "ground", "dungeon"];
const parts = order.map((id, i) => `<g transform="translate(${PAD + (i % cols) * cell}, ${PAD + Math.floor(i / cols) * (cell + 8)})">\n${floorSvg(id)}\n</g>`);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" font-family="sans-serif">
<defs><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#1d1c26"/><line x1="0" y1="0" x2="0" y2="8" stroke="#555" stroke-width="2"/></pattern></defs>
<rect width="${svgW}" height="${svgH}" fill="#0b0a10"/>
${parts.join("\n")}
<text x="${PAD}" y="${svgH - 8}" font-size="11" fill="#9a9480">Nord opad, øst til højre. Hvid = dør, gul = port, lyserød stiplet = skjult dør, guld = trappe. Skraveret = åbent ned til etagen under.</text>
</svg>
`;
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, svg);
console.log(`Plan skrevet til ${out}`);
