import { landHeights, type OpenLand } from "@onlinerpg/shared/heights";

/** Regner zonens højder i baggrunden (dalens million punkter tager et par sekunder), så billedet ikke hakker. */
self.onmessage = (e: MessageEvent<{ look: OpenLand; n: number }>) => {
  const heights = landHeights(e.data.look, e.data.n);
  self.postMessage(heights, { transfer: [heights.buffer] });
};
