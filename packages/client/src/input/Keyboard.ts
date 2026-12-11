/** Holder styr på hvilke taster der er nede. Ignorerer tastetryk i tekstfelter. */
export class Keyboard {
  private readonly down = new Set<string>();
  private readonly pressHandlers: Array<(code: string, alt: boolean) => void> = [];

  constructor(target: Window = window) {
    target.addEventListener("keydown", (e) => {
      if (isTyping(e)) return;
      this.down.add(e.code);
      if (e.code === "Space" || e.code === "Tab" || e.code.startsWith("Arrow")) e.preventDefault();
      // Alt + tal er genveje til den øverste række af handlingslinjen; de må ikke åbne browserens menuer.
      if (e.altKey && (e.code.startsWith("Digit") || e.code === "Minus" || e.code === "Equal")) e.preventDefault();
      if (!e.repeat) for (const handler of this.pressHandlers) handler(e.code, e.altKey);
    });
    target.addEventListener("keyup", (e) => this.down.delete(e.code));
    // Slip alle taster hvis vinduet mister fokus eller man begynder at skrive,
    // så figuren ikke løber videre af sig selv.
    target.addEventListener("blur", () => this.down.clear());
    target.addEventListener("focusin", (e) => {
      if (isTypingTarget(e.target)) this.down.clear();
    });
  }

  /** Kaldes én gang pr. tastetryk (ikke ved autogentagelse, ikke mens man skriver). */
  onPress(handler: (code: string, alt: boolean) => void) {
    this.pressHandlers.push(handler);
  }

  isDown(...codes: string[]): boolean {
    return codes.some((c) => this.down.has(c));
  }

  /** -1, 0 eller 1 ud fra to modsatrettede tastgrupper. */
  axis(negative: string[], positive: string[]): number {
    return (this.isDown(...positive) ? 1 : 0) - (this.isDown(...negative) ? 1 : 0);
  }
}

function isTyping(e: KeyboardEvent): boolean {
  return isTypingTarget(e.target);
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
}
