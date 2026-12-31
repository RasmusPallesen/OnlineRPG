import { Fragment } from "react";
import { coinParts, coinText } from "@onlinerpg/shared";

/** Et beløb (i kobber) som mønter: kun dem, der er nogen af. Skærmlæsere og musen får det i ord. */
export function Coins({ copper }: { copper: number }) {
  const parts = coinParts(copper).filter((p) => p.n > 0);
  const shown = parts.length > 0 ? parts : [{ id: "copper", name: "kobber", n: 0 }];
  return (
    <span className="coins" role="img" aria-label={coinText(copper)} data-tip={coinText(copper)}>
      {shown.map((p) => (
        <Fragment key={p.id}>
          <span>{p.n}</span>
          <span className={`coin coin-${p.id}`} />
        </Fragment>
      ))}
    </span>
  );
}
