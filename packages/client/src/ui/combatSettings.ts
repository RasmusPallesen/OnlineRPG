import { useSyncExternalStore } from "react";

/** Kampens udseende (6.148): hvor meget kameraet ryster (0-100), og om man ser blod. Gemmes i browseren. */
export interface CombatLook {
  shake: number;
  blood: boolean;
}

const KEY = "onlinerpg.combat.look";

/** Har man bedt sit system om færre bevægelser, begynder rystelserne slået fra. */
function calm(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function parseCombatLook(saved: string | null, reduced: boolean): CombatLook {
  const start: CombatLook = { shake: reduced ? 0 : 50, blood: true };
  try {
    const raw = JSON.parse(saved ?? "null") as Partial<CombatLook> | null;
    return {
      shake: typeof raw?.shake === "number" && Number.isFinite(raw.shake) ? Math.min(100, Math.max(0, Math.round(raw.shake))) : start.shake,
      blood: typeof raw?.blood === "boolean" ? raw.blood : start.blood,
    };
  } catch {
    return start;
  }
}

function load(): CombatLook {
  try {
    return parseCombatLook(localStorage.getItem(KEY), calm());
  } catch {
    return parseCombatLook(null, calm());
  }
}

let look = load();
const listeners = new Set<() => void>();

export const combatSettings = {
  get: () => look,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  set(next: Partial<CombatLook>) {
    look = parseCombatLook(JSON.stringify({ ...look, ...next }), false);
    try {
      localStorage.setItem(KEY, JSON.stringify(look));
    } catch {
      /* fuldt eller forbudt lager */
    }
    for (const l of listeners) l();
  },
};

export function useCombatLook(): CombatLook {
  return useSyncExternalStore(combatSettings.subscribe, combatSettings.get);
}
