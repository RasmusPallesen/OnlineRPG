import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { beforeAll, describe, expect, it } from "vitest";
import { MONSTERS } from "@onlinerpg/shared";
import { orcClips, type OrcModel } from "./orcRig";
import { REALISTIC_MONSTER_MODELS } from "./realisticMonsters";

const MODELS: OrcModel[] = ["orc_warrior", "orc_scout", "orc_shaman"];
const durations = new Map<string, number>();

beforeAll(async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  const doc = await io.read(path.resolve(import.meta.dirname, "../../public/models/realistic/orc_animations.glb"));
  for (const a of doc.getRoot().listAnimations()) {
    durations.set(a.getName(), Math.max(...a.listChannels().map((c) => c.getSampler()!.getInput()!.getMax([])[0]!)));
  }
});

describe("orkernes klip", () => {
  it.each(MODELS)("%s har alle de klip, den bruger, og ingen fra en anden ork", (model) => {
    const c = orcClips(model);
    const names = ["2H_Melee_Attack_Chop", "2H_Melee_Attack_Slice", "1H_Ranged_Shoot", "Spellcast_Shoot", "Spellcast_Raise", "Unarmed_Melee_Attack_Punch_A", "Block", "Hit_A", c.hit];
    const used = [...Object.values(c.clipFor), c.death, c.hit, c.spawn, ...names.flatMap((n) => [c.action(n, 0), c.action(n, 0.9)])];
    for (const clip of used) expect([...durations.keys()]).toContain(clip);
    expect(new Set(used.map((n) => n.split("_")[0])).size).toBe(1);
    expect(c.action(c.hit)).toBe(c.hit);
  });

  it.each(MODELS)("%s er pakket til den realistiske stil", (model) => {
    expect(REALISTIC_MONSTER_MODELS).toContain(model);
  });

  it("et angreb er slut, før orken slår igen", () => {
    const orcs = Object.values(MONSTERS).filter((m) => MODELS.includes(m.model as OrcModel));
    expect(orcs.length).toBeGreaterThan(2);
    for (const m of orcs) {
      const clip = orcClips(m.model as OrcModel).action(m.attackAnimation, 0);
      expect(durations.get(clip)!, `${m.kind}: ${clip}`).toBeLessThan(m.attackInterval);
    }
  });
});
