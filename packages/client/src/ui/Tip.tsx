import { useEffect, useState } from "react";

/**
 * Tooltip i samme stil som genstandenes. Sæt `data-tip="tekst"` på et element (linjeskift med \n;
 * `data-tip-title` er en valgfri overskrift), så vises den her, når musen holdes over det.
 * Erstatter browserens egne `title`-bobler, som er små, kommer sent og ikke passer til spillet.
 */
export function TipLayer() {
  const [tip, setTip] = useState<{ title: string | null; text: string; x: number; y: number } | null>(null);
  useEffect(() => {
    const find = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>("[data-tip]") : null);
    const move = (e: PointerEvent) => {
      const el = find(e.target);
      const text = el?.dataset.tip;
      setTip(el && text ? { title: el.dataset.tipTitle ?? null, text, x: e.clientX, y: e.clientY } : null);
    };
    const hide = () => setTip(null);
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerdown", hide);
    document.addEventListener("pointerleave", hide);
    return () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("pointerleave", hide);
    };
  }, []);
  if (!tip) return null;
  const left = Math.max(4, Math.min(tip.x + 14, window.innerWidth - 256));
  const top = tip.y + 22 + 120 > window.innerHeight ? Math.max(4, tip.y - 14 - 80) : tip.y + 22;
  return (
    <div className="item-tooltip tip-layer" style={{ left, top }}>
      {tip.title && <div className="tooltip-name">{tip.title}</div>}
      {tip.text.split("\n").map((line, i) => (
        <div key={i} className={i === 0 && !tip.title ? "" : "muted"}>
          {line}
        </div>
      ))}
    </div>
  );
}
