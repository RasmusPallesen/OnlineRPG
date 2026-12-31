import * as THREE from "three";
import type { CharacterSummary } from "@onlinerpg/shared";
import { fullShape } from "../human/recipe";
import { CharacterView, NO_EQUIPMENT } from "./CharacterView";
import { FigureStudio } from "./figureStudio";

/** Karaktervælgerens scene: den valgte figur, som den ser ud i spillet, med det udstyr, den har på. */
export class CharacterStage {
  private readonly studio: FigureStudio;
  private shown: CharacterView | null = null;
  /** Den valgte figur, mens den hentes; den forrige bliver stående imens. */
  private coming: { view: CharacterView; height: number } | null = null;

  constructor(host: HTMLElement, private readonly onShown: () => void) {
    this.studio = new FigureStudio(host, "shadow", (dt) => this.update(dt));
    this.studio.orbit.enableZoom = false;
  }

  show(character: CharacterSummary) {
    this.coming?.view.dispose();
    const { id, name, level, model, appearance, equipment } = character;
    const view = new CharacterView({ id: `valg:${id}`, name, level, kind: { type: "player", model, appearance } });
    const worn = { ...NO_EQUIPMENT };
    for (const slot of Object.keys(worn) as Array<keyof typeof worn>) worn[slot] = equipment[slot] ?? "";
    view.setEquipment(worn);
    this.coming = { view, height: appearance ? fullShape(appearance).height! : 1.8 };
  }

  dispose() {
    this.coming?.view.dispose();
    this.shown?.dispose();
    this.studio.dispose();
  }

  private update(dt: number) {
    if (this.coming?.view.loaded) {
      const { view, height } = this.coming;
      this.coming = null;
      this.shown?.dispose();
      this.shown = view;
      this.studio.scene.add(view.root);
      this.studio.aim(new THREE.Vector3(0, height * 0.52, 0), height * 2.6);
      this.onShown();
    }
    this.shown?.update(dt);
  }
}
