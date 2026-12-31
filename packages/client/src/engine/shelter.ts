import { BANK_HOUSE, FloddalPlan, buildingPlace } from "@onlinerpg/shared";

/**
 * De huse i Dalen, man kan gå ind i, og hvor det derfor er tørt (6.167). Regn og sne tegnes i en kasse om kameraet og
 * kender ikke til tage, så dråber og fnug, der er under et af dem, springes over.
 */
const HOUSES = FloddalPlan.BUILDINGS.filter((b) => b.kind === "bank").map((b) => {
  const { x, y, z, rotY } = buildingPlace(b);
  return { x, z, c: Math.cos(rotY), s: Math.sin(rotY), half: b.w / 2, back: -b.d / 2, front: b.d / 2 + (b.porch ?? 0), top: y + BANK_HOUSE.eaves };
});

/** Er stedet under tag i et af husene? `margin` (m) regner lidt af jorden udenom med. */
export function underRoof(x: number, z: number, margin = 0): boolean {
  return HOUSES.some((h) => {
    const [dx, dz] = [x - h.x, z - h.z];
    const [lx, lz] = [h.c * dx - h.s * dz, h.s * dx + h.c * dz];
    return Math.abs(lx) < h.half + margin && lz > h.back - margin && lz < h.front + margin;
  });
}

const f = (n: number) => n.toFixed(4);
/** Det samme i en shader: `sheltered(p)` med verdens koordinater. */
export const SHELTER_GLSL = /* glsl */ `
bool sheltered(vec3 p) {
${HOUSES.map((h) => `  { vec2 d = p.xz - vec2(${f(h.x)}, ${f(h.z)}); vec2 q = vec2(${f(h.c)} * d.x - ${f(h.s)} * d.y, ${f(h.s)} * d.x + ${f(h.c)} * d.y);
    if (abs(q.x) < ${f(h.half)} && q.y > ${f(h.back)} && q.y < ${f(h.front)} && p.y < ${f(h.top)}) return true; }`).join("\n")}
  return false;
}
`;
