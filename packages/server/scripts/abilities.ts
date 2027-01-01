/** Oversigt over alle evner, samlet pr. klasse, vej og linje. Kør: pnpm --filter @onlinerpg/server abilities */
import { ABILITIES } from "@onlinerpg/shared";

const groups = new Map<string, string[]>();
for (const a of Object.values(ABILITIES)) {
  const key = a.line ?? a.cross?.join("+") ?? "klasse";
  const applied = (a.apply ?? []).map((x) => `${x.status}>${x.to}${x.duration ? `:${x.duration}` : ""}`).join(" ");
  const row = [a.level, a.id, a.name, `${a.kind}/${a.target}`, `r${a.range}${a.radius ? `/${a.radius}` : ""}`, `cast${a.cast ?? 0}`, `cd${a.cooldown}`, `p${a.power.join("-")}`, `pris${a.cost}`, a.statusPower ? `sp${a.statusPower.join("-")}` : "", applied].filter((x) => x !== "").join(" ");
  groups.set(key, [...(groups.get(key) ?? []), row]);
}
for (const [key, rows] of groups) console.log(`\n## ${key}\n${rows.join("\n")}`);
