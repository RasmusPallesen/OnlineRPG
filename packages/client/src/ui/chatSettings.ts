/**
 * Indstillinger for chatvinduerne: hvilke vinduer der findes, hvor de står, hvor
 * store de er, skrift og farver, og hvilke slags linjer hvert vindue viser.
 * Alt her er rene data og funktioner (ingen DOM), så det kan testes og renses,
 * når det læses fra browserens lager.
 */
import type { ChatTopic } from "@onlinerpg/shared";

/** Hvilken slags information en chatlinje er. Hvert vindue vælger, hvilke det viser. */
export const CHAT_CATEGORIES = [
  { id: "say", label: "Zonen (sig)", color: "#f2ead3" },
  { id: "tell", label: "Private beskeder", color: "#e59cff" },
  { id: "group", label: "Gruppe", color: "#7fd0ff" },
  { id: "system", label: "System (ankomst, hjælp, beskeder)", color: "#9fc5e8" },
  { id: "combatOut", label: "Skade du gør", color: "#ffe9a8" },
  { id: "combatIn", label: "Skade du tager", color: "#ff8a7a" },
  { id: "combatHeal", label: "Helbredelse", color: "#7fe38a" },
  { id: "combatInfo", label: "Drab", color: "#b8b8b8" },
  { id: "xp", label: "Erfaring og niveauer", color: "#c9b6ff" },
  { id: "loot", label: "Bytte og guld", color: "#ffc857" },
  { id: "skill", label: "Nye evner og håndværk", color: "#7fe0d0" },
  { id: "faction", label: "Anseelse (fraktioner og huse)", color: "#e8b48a" },
] as const;

export type ChatCategory = (typeof CHAT_CATEGORIES)[number]["id"];

export const CHAT_CATEGORY_IDS: readonly ChatCategory[] = CHAT_CATEGORIES.map((c) => c.id);
export const DEFAULT_CATEGORY_COLOR = Object.fromEntries(CHAT_CATEGORIES.map((c) => [c.id, c.color])) as Record<ChatCategory, string>;

const isCategory = (v: unknown): v is ChatCategory => typeof v === "string" && (CHAT_CATEGORY_IDS as readonly string[]).includes(v);

/** Emner med eget filter: serverens og klientens egen "skill" (nye evner). */
export type ChatLineTopic = ChatTopic | "skill";

/** Linjen set fra chatten: kanalen, (i kamp-loggen) hvem der gør hvad, og et evt. emne. */
export interface LineKind {
  channel: "say" | "tell" | "group" | "system" | "combat";
  tone?: "out" | "in" | "heal" | "info";
  topic?: ChatLineTopic;
}

export function categoryOf(line: LineKind): ChatCategory {
  // Emnet kan komme fra en nyere server: et ukendt emne vises som en almindelig linje.
  if (isCategory(line.topic)) return line.topic;
  if (line.channel !== "combat") return line.channel;
  switch (line.tone) {
    case "out":
      return "combatOut";
    case "in":
      return "combatIn";
    case "heal":
      return "combatHeal";
    default:
      return "combatInfo";
  }
}

export interface ChatWindowSettings {
  id: string;
  name: string;
  /** Øverste venstre hjørne (px fra skærmens hjørne). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Skriftstørrelse i px. */
  fontSize: number;
  /** Grundfarven på almindelig tale; tom = standard. */
  textColor: string | null;
  /** Hvor uigennemsigtig baggrunden er (0 = gennemsigtig). */
  background: number;
  timestamps: boolean;
  /** Vinduet har et skrivefelt. */
  input: boolean;
  /** Hvilke slags linjer vinduet viser. */
  categories: ChatCategory[];
  /** Egne farver pr. slags (ellers standard). */
  colors: Partial<Record<ChatCategory, string>>;
}

export const LIMITS = {
  windows: 6,
  name: 24,
  minW: 220,
  maxW: 900,
  minH: 90,
  maxH: 700,
  minFont: 10,
  maxFont: 28,
} as const;

/** Chatten som den var, før man kunne tilpasse den: Chat og Kamp. */
export function defaultWindows(viewW = 1280, viewH = 720): ChatWindowSettings[] {
  const base = { fontSize: 14, textColor: null, background: 0.6, timestamps: false, colors: {} };
  const h = 190;
  const w = 420;
  const y = Math.max(0, viewH - 80 - h - 40);
  return [
    { ...base, id: "w1", name: "Chat", x: 12, y, w, h, input: true, categories: ["say", "tell", "group", "system", "faction"] },
    { ...base, id: "w2", name: "Kamp", x: Math.max(12, viewW - 12 - 380), y, w: 380, h, fontSize: 13, input: false, categories: ["combatOut", "combatIn", "combatHeal", "combatInfo", "xp", "loot", "skill"] },
  ];
}

export const isHexColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const finite = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/** Holder et vindue inden for skærmen og inden for størrelsesgrænserne. */
export function fitWindow(win: ChatWindowSettings, viewW: number, viewH: number): ChatWindowSettings {
  const w = clamp(Math.round(win.w), LIMITS.minW, Math.max(LIMITS.minW, Math.min(LIMITS.maxW, viewW)));
  const h = clamp(Math.round(win.h), LIMITS.minH, Math.max(LIMITS.minH, Math.min(LIMITS.maxH, viewH)));
  // Mindst en flig af titellinjen skal være synlig, så vinduet kan trækkes tilbage.
  const x = clamp(Math.round(win.x), 0, Math.max(0, viewW - w));
  const y = clamp(Math.round(win.y), 0, Math.max(0, viewH - 28));
  return { ...win, w, h, x, y };
}

function sanitizeWindow(raw: unknown, fallback: ChatWindowSettings): ChatWindowSettings | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const name = typeof r.name === "string" ? r.name.trim().slice(0, LIMITS.name) : "";
  const categories = Array.isArray(r.categories) ? [...new Set(r.categories.filter(isCategory))] : fallback.categories;
  const colors: Partial<Record<ChatCategory, string>> = {};
  if (r.colors && typeof r.colors === "object") {
    for (const id of CHAT_CATEGORY_IDS) {
      const c = (r.colors as Record<string, unknown>)[id];
      if (isHexColor(c)) colors[id] = c.toLowerCase();
    }
  }
  return {
    id: typeof r.id === "string" && /^[\w-]{1,20}$/.test(r.id) ? r.id : fallback.id,
    name: name || fallback.name,
    x: finite(r.x, fallback.x),
    y: finite(r.y, fallback.y),
    w: clamp(finite(r.w, fallback.w), LIMITS.minW, LIMITS.maxW),
    h: clamp(finite(r.h, fallback.h), LIMITS.minH, LIMITS.maxH),
    fontSize: clamp(Math.round(finite(r.fontSize, fallback.fontSize)), LIMITS.minFont, LIMITS.maxFont),
    textColor: isHexColor(r.textColor) ? r.textColor.toLowerCase() : null,
    background: clamp(finite(r.background, fallback.background), 0, 1),
    timestamps: r.timestamps === true,
    input: r.input === true,
    categories,
    colors,
  };
}

/** De slags, der i version 1 var en del af en anden slags. */
const SPLIT_FROM: ReadonlyArray<[ChatCategory, ChatCategory]> = [
  ["xp", "combatInfo"],
  ["loot", "combatInfo"],
  ["skill", "combatInfo"],
  ["faction", "system"],
];

/** Løfter en opsætning fra version 1: de nye slags følger den, de før var en del af (både til/fra og egen farve). */
export function upgradeV1(raw: unknown): unknown {
  if (!Array.isArray(raw)) return raw;
  return raw.map((item) => {
    if (!item || typeof item !== "object") return item;
    const categories: unknown[] | null = Array.isArray(item.categories) ? [...item.categories] : null;
    const colors: Record<string, unknown> = { ...item.colors };
    for (const [id, from] of SPLIT_FROM) {
      if (categories?.includes(from)) categories.push(id);
      if (colors[from] !== undefined) colors[id] = colors[from];
    }
    return { ...item, ...(categories ? { categories } : {}), colors };
  });
}

/** Renser det gemte (kan være ødelagt eller fra en ældre version). Altid mindst ét vindue, og mindst ét med skrivefelt. */
export function sanitizeWindows(raw: unknown, viewW: number, viewH: number): ChatWindowSettings[] {
  const defaults = defaultWindows(viewW, viewH);
  const list = Array.isArray(raw) ? raw : [];
  const windows: ChatWindowSettings[] = [];
  for (const item of list.slice(0, LIMITS.windows)) {
    const win = sanitizeWindow(item, defaults[0]!);
    if (!win) continue;
    if (windows.some((w) => w.id === win.id)) win.id = newId(windows);
    windows.push(win);
  }
  if (windows.length === 0) return defaults;
  if (!windows.some((w) => w.input)) windows[0]!.input = true;
  return windows.map((w) => fitWindow(w, viewW, viewH));
}

let counter = 0;
/** Et id, der ikke bruges af de andre vinduer. */
export function newId(existing: readonly ChatWindowSettings[]): string {
  for (;;) {
    const id = `w${Date.now().toString(36)}${(counter++).toString(36)}`;
    if (!existing.some((w) => w.id === id)) return id;
  }
}

/** Et nyt vindue: som standard alt undtagen kampen, lidt forskudt, så det ikke ligger oven på de andre. */
export function newWindow(existing: readonly ChatWindowSettings[], viewW: number, viewH: number): ChatWindowSettings {
  const offset = 28 * (existing.length % 6);
  let n = existing.length + 1;
  while (existing.some((w) => w.name === `Vindue ${n}`)) n++;
  return fitWindow(
    {
      id: newId(existing),
      name: `Vindue ${n}`,
      x: 40 + offset,
      y: Math.max(0, viewH / 2 - 100) + offset,
      w: 360,
      h: 180,
      fontSize: 14,
      textColor: null,
      background: 0.6,
      timestamps: false,
      input: false,
      categories: ["say", "tell", "group", "system", "faction"],
      colors: {},
    },
    viewW,
    viewH,
  );
}

/** Farven en linje vises i: vinduets egen, ellers (for almindelig tale) vinduets grundfarve, ellers standard. */
export function colorFor(win: Pick<ChatWindowSettings, "colors" | "textColor">, category: ChatCategory): string {
  return win.colors[category] ?? (category === "say" ? win.textColor : null) ?? DEFAULT_CATEGORY_COLOR[category];
}

/** Opdaterer ét vindue (og holder det inden for skærmen). Andre vinduer rører vi ikke. */
export function updateWindow(
  windows: readonly ChatWindowSettings[],
  id: string,
  patch: Partial<Omit<ChatWindowSettings, "id">>,
  viewW: number,
  viewH: number,
): ChatWindowSettings[] {
  const next = windows.map((w) => {
    if (w.id !== id) return w;
    const name = patch.name !== undefined ? patch.name.slice(0, LIMITS.name) : w.name;
    return fitWindow({ ...w, ...patch, name }, viewW, viewH);
  });
  // Mindst ét vindue skal kunne skrive: slås det sidste skrivefelt fra, vælges et andet (eller det samme bliver stående).
  return next.some((w) => w.input) ? next : windows.map((w) => ({ ...w }));
}

/** Fjerner et vindue (det sidste kan ikke fjernes). Mister det eneste skrivefelt, får det første vindue det. */
export function removeWindow(windows: readonly ChatWindowSettings[], id: string): ChatWindowSettings[] {
  if (windows.length <= 1) return [...windows];
  const next = windows.filter((w) => w.id !== id);
  if (!next.some((w) => w.input)) next[0] = { ...next[0]!, input: true };
  return next;
}

export const formatTime = (at: number): string => {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
