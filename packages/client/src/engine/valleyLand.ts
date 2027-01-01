import { HIGHLAND_PASS, VALLEY_LAKE, VALLEY_SIZE, VALLEY_TILE, VALLEY_TREES, lakeDistance, monasteryDistance, northEast, plazaDistance, shoreDistance, valleyForest, valleyHeight, valleyRapids, valleyTile, valleyWater, valleyWaters } from "@onlinerpg/shared";
import type { Land } from "./land";
import { smooth } from "./landCover";
import { describeValley, landTint } from "./valleyMaps";

/** Dalen, som valley*.ts tegner den. */
export const VALLEY_LAND: Land = {
  id: "valley",
  size: VALLEY_SIZE,
  tile: VALLEY_TILE,
  height: valleyHeight,
  forest: valleyForest,
  water: valleyWater,
  shore: shoreDistance,
  rapids: valleyRapids,
  streams: () => {
    const { river, brook } = valleyWaters();
    return [river, brook];
  },
  joins: true,
  still: () => [{ x: VALLEY_LAKE.x, z: VALLEY_LAKE.z, r: VALLEY_LAKE.r, level: valleyWaters().lake, depth: VALLEY_LAKE.depth, shelf: 60, distance: lakeDistance }],
  trees: VALLEY_TREES,
  // Hvor meget løvet følger farvemasken, og artens egen tone.
  leaves: { oak: [1, 0.98, 0.9], beech: [1.02, 1.1, 0.82], willow: [1.12, 1.12, 0.86], spruce: [0.86, 0.92, 0.98], pine: [0.98, 0.98, 0.94] },
  props: valleyTile,
  slide: HIGHLAND_PASS,
  describe: describeValley,
  tint: landTint,
  crag: [205, 330],
  highland: (x, z) => smooth(1300, 2300, northEast(x, z)),
  ruin: (x, z) => 1 - smooth(4, 45, monasteryDistance(x, z)),
  paving: plazaDistance,
};
