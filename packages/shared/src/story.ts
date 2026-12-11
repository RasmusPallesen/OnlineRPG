/**
 * Spilmesterens hukommelse: noter med type og udløb, og fortællebuer (kampagner med kapitler).
 * Noter er korte løse tråde; en bue er en historie med flere kapitler, som spilmesteren fører videre
 * ét kapitel ad gangen.
 */

export const NOTE_KINDS = ["plan", "tråd", "løfte", "hemmelighed"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];
export const NOTE_KIND_NAMES: Record<NoteKind, string> = {
  plan: "Plan",
  tråd: "Tråd",
  løfte: "Løfte",
  hemmelighed: "Hemmelighed",
};

export const WORLD_NOTES_MAX = 8;
export const WORLD_NOTE_LENGTH = 240;
/** Længste udløb en note kan få (dage). */
export const NOTE_MAX_DAYS = 14;
const DAY_MS = 86_400_000;

export interface WorldNote {
  text: string;
  kind: NoteKind;
  /** Hvornår noten udløber (ms siden 1970), eller udeladt. */
  until?: number;
}

export const isNoteKind = (v: unknown): v is NoteKind => typeof v === "string" && (NOTE_KINDS as readonly string[]).includes(v);

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Læser noter fra spilmesteren eller databasen: en tekst er en "tråd"; et objekt kan have type og dage. */
export function parseNotes(raw: unknown, now = Date.now()): WorldNote[] {
  const out: WorldNote[] = [];
  if (!Array.isArray(raw)) return out;
  for (const n of raw.slice(0, WORLD_NOTES_MAX)) {
    if (typeof n === "string") {
      const text = clean(n, WORLD_NOTE_LENGTH);
      if (text) out.push({ text, kind: "tråd" });
      continue;
    }
    if (!n || typeof n !== "object") continue;
    const o = n as Record<string, unknown>;
    const text = clean(o.text, WORLD_NOTE_LENGTH);
    if (!text) continue;
    const note: WorldNote = { text, kind: isNoteKind(o.kind) ? o.kind : "tråd" };
    if (typeof o.until === "number" && Number.isFinite(o.until) && o.until > 0) note.until = o.until;
    else if (typeof o.days === "number" && Number.isFinite(o.days) && o.days > 0) note.until = now + Math.min(NOTE_MAX_DAYS, o.days) * DAY_MS;
    out.push(note);
  }
  return out;
}

/** Noterne uden dem, hvis tid er gået. Et løfte, der er udløbet, bliver liggende (så det ikke glemmes). */
export function pruneNotes(notes: readonly WorldNote[], now = Date.now()): WorldNote[] {
  return notes.filter((n) => n.until === undefined || n.until > now || n.kind === "løfte");
}

export const noteOverdue = (n: WorldNote, now = Date.now()) => n.until !== undefined && n.until <= now;

/** Dage til noten udløber (afrundet op), eller null uden udløb. Negativ = overskredet. */
export function noteDaysLeft(n: WorldNote, now = Date.now()): number | null {
  return n.until === undefined ? null : Math.ceil((n.until - now) / DAY_MS);
}

export function sameNotes(a: readonly WorldNote[], b: readonly WorldNote[]): boolean {
  return a.length === b.length && a.every((n, i) => n.text === b[i]!.text && n.kind === b[i]!.kind && n.until === b[i]!.until);
}

// ---------- fortællebuer ----------

export const ARC_MAX_ACTIVE = 3;
export const ARC_KEEP_DONE = 3;
export const ARC_MAX_CHAPTERS = 6;
export const ARC_MIN_CHAPTERS = 2;
export const ARC_TEXT_LENGTH = 240;
/** Højst så mange buer pr. kald. */
export const GM_MAX_ARCS = 2;

export interface StoryArc {
  /** Fast nøgle (snake_case), så spilmesteren kan føre buen videre. */
  id: string;
  title: string;
  /** Hvor mange kapitler buen har i alt. */
  chapters: number;
  /** Det kapitel buen er nået til (1-baseret). */
  chapter: number;
  /** Hvad der er sket indtil nu. */
  summary: string;
  /** Hvad der skal ske i næste kapitel. */
  next: string;
  done: boolean;
  startedAt: number;
  updatedAt: number;
}

/** Spilmesterens ønske om at starte eller føre en bue videre (som det står i svaret). */
export interface ArcUpdate {
  id: string;
  title: string;
  chapters: number;
  chapter: number;
  summary: string;
  next: string;
  done: boolean;
}

const KEY = /^[a-z][a-z0-9_]{1,31}$/;

/** Læser buerne i svaret. */
export function parseArcUpdates(raw: unknown, warn: (m: string) => void = () => {}): ArcUpdate[] {
  const out: ArcUpdate[] = [];
  if (!Array.isArray(raw)) return out;
  for (const a of raw.slice(0, GM_MAX_ARCS)) {
    if (!a || typeof a !== "object") continue;
    const o = a as Record<string, unknown>;
    const id = typeof o.key === "string" ? o.key : typeof o.id === "string" ? o.id : "";
    if (!KEY.test(id)) {
      warn(`bue: ugyldig nøgle "${id}"`);
      continue;
    }
    const title = clean(o.title, 60);
    const summary = clean(o.summary, ARC_TEXT_LENGTH);
    if (!title || !summary) {
      warn(`bue ${id}: titel og resumé mangler`);
      continue;
    }
    const chapters = Math.min(ARC_MAX_CHAPTERS, Math.max(ARC_MIN_CHAPTERS, Math.round(Number(o.chapters) || ARC_MIN_CHAPTERS)));
    const chapter = Math.min(chapters, Math.max(1, Math.round(Number(o.chapter) || 1)));
    out.push({ id, title, chapters, chapter, summary, next: clean(o.next, ARC_TEXT_LENGTH), done: o.done === true });
  }
  return out;
}

/** Sanerer buer fra databasen. */
export function sanitizeArcs(raw: unknown): StoryArc[] {
  const out: StoryArc[] = [];
  if (!Array.isArray(raw)) return out;
  for (const a of raw.slice(0, ARC_MAX_ACTIVE + ARC_KEEP_DONE)) {
    if (!a || typeof a !== "object") continue;
    const o = a as Record<string, unknown>;
    if (typeof o.id !== "string" || !KEY.test(o.id)) continue;
    const title = clean(o.title, 60);
    if (!title) continue;
    const chapters = Math.min(ARC_MAX_CHAPTERS, Math.max(ARC_MIN_CHAPTERS, Math.round(Number(o.chapters) || ARC_MIN_CHAPTERS)));
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
    out.push({
      id: o.id,
      title,
      chapters,
      chapter: Math.min(chapters, Math.max(1, Math.round(Number(o.chapter) || 1))),
      summary: clean(o.summary, ARC_TEXT_LENGTH),
      next: clean(o.next, ARC_TEXT_LENGTH),
      done: o.done === true,
      startedAt: num(o.startedAt),
      updatedAt: num(o.updatedAt),
    });
  }
  return out;
}

/**
 * Lægger spilmesterens bue-ønsker ind i den nuværende liste. Regler:
 * en ny bue starter altid i kapitel 1; en eksisterende må højst rykke ét kapitel frem pr. kald (aldrig tilbage);
 * en afsluttet bue ændres ikke mere; højst ARC_MAX_ACTIVE kører, og de seneste ARC_KEEP_DONE afsluttede gemmes.
 * Returnerer den nye liste og hvad der skete (til kvitteringen).
 */
export function mergeArcs(current: readonly StoryArc[], updates: readonly ArcUpdate[], now: number, warn: (m: string) => void = () => {}): { arcs: StoryArc[]; lines: string[] } {
  const arcs = current.map((a) => ({ ...a }));
  const lines: string[] = [];
  for (const u of updates) {
    const old = arcs.find((a) => a.id === u.id);
    if (!old) {
      if (arcs.filter((a) => !a.done).length >= ARC_MAX_ACTIVE) {
        warn(`bue ${u.id}: der kører allerede ${ARC_MAX_ACTIVE}`);
        continue;
      }
      arcs.push({ id: u.id, title: u.title, chapters: u.chapters, chapter: 1, summary: u.summary, next: u.next, done: false, startedAt: now, updatedAt: now });
      lines.push(`Ny fortællebue: ${u.title} (kapitel 1 af ${u.chapters}).`);
      continue;
    }
    if (old.done) {
      warn(`bue ${u.id}: er afsluttet`);
      continue;
    }
    const chapter = Math.min(old.chapters, Math.max(old.chapter, Math.min(u.chapter, old.chapter + 1)));
    const finished = u.done || (chapter >= old.chapters && u.chapter >= old.chapters && !u.next);
    const advanced = chapter > old.chapter;
    old.summary = u.summary;
    old.next = finished ? "" : u.next;
    old.chapter = chapter;
    old.done = finished;
    old.updatedAt = now;
    lines.push(finished ? `Fortællebuen "${old.title}" er afsluttet.` : advanced ? `Fortællebuen "${old.title}": kapitel ${chapter} af ${old.chapters}.` : `Fortællebuen "${old.title}" er opdateret.`);
  }
  // Behold kun de seneste afsluttede buer.
  const done = arcs.filter((a) => a.done).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, ARC_KEEP_DONE);
  return { arcs: arcs.filter((a) => !a.done || done.includes(a)), lines };
}
