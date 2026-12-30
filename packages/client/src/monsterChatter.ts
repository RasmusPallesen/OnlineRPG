import { MONSTERS, seasonOf, type Season } from "@onlinerpg/shared";
import type { CharacterView } from "./engine/CharacterView";
import { SpeechBubble } from "./engine/SpeechBubble";

/**
 * Væsner, der snakker (MonsterTraits.chatter, 6.145): nisserne siger noget, når man kommer tæt på i fred. Hver spiller
 * hører sit eget, som med byens folk (townsfolk.ts).
 */

/** Så tæt på (m) skal man være, og så længe (s) tier den samme bagefter. */
const TALK_RANGE = 6;
const QUIET = 28;

export interface Talker {
  id: string;
  kind: string;
  view: CharacterView;
  /** Har et mål eller er død: så er der ikke tid til snak. */
  busy: boolean;
}

/** De linjer, et væsen kan sige i årstiden. */
export const chatterLines = (kind: string, season: Season): string[] =>
  (MONSTERS[kind]?.traits?.chatter ?? []).filter((l) => !l.season || l.season === season).map((l) => l.say);

export class MonsterChatter {
  private readonly bubbles = new Map<string, { bubble: SpeechBubble; view: CharacterView }>();
  private readonly quiet = new Map<string, number>();
  private hush = 2;
  private last = "";

  /** Et råb midt i kampen (6.151); det afløser det, figuren var i gang med at sige. */
  shout(id: string, view: CharacterView, text: string) {
    this.bubbles.get(id)?.bubble.dispose();
    this.show(id, view, text);
  }

  private show(id: string, view: CharacterView, text: string) {
    const bubble = new SpeechBubble(text);
    // Over navneskiltet, som følger figurens størrelse.
    bubble.sprite.position.y = view.nameplate.sprite.position.y + 0.35;
    view.root.add(bubble.sprite);
    this.bubbles.set(id, { bubble, view });
  }

  update(dt: number, days: number, player: { x: number; z: number } | null, talkers: Iterable<Talker>) {
    for (const [id, b] of this.bubbles) {
      if (b.bubble.update(dt) && b.view.root.parent) continue;
      b.bubble.dispose();
      this.bubbles.delete(id);
    }
    for (const [id, left] of this.quiet) if (left > dt) this.quiet.set(id, left - dt); else this.quiet.delete(id);
    this.hush -= dt;
    if (!player || this.hush > 0) return;
    for (const t of talkers) {
      if (t.busy || this.quiet.has(t.id) || !MONSTERS[t.kind]?.traits?.chatter) continue;
      const p = t.view.root.position;
      if (Math.hypot(p.x - player.x, p.z - player.z) > TALK_RANGE) continue;
      const lines = chatterLines(t.kind, seasonOf(days)).filter((l) => l !== this.last);
      if (!lines.length) continue;
      this.last = lines[Math.floor(Math.random() * lines.length)]!;
      this.show(t.id, t.view, this.last);
      this.quiet.set(t.id, QUIET);
      this.hush = 5 + Math.random() * 4;
      return;
    }
  }
}
