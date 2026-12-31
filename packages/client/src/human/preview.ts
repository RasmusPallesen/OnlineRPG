/** Den drejelige figur i karakteroprettelsen: kun udseendet, i lændeklæde. */
import * as THREE from "three";
import { FigureStudio } from "../engine/figureStudio";
import { loadHuman, loadRealisticAnimations } from "../engine/assets";
import type { Human } from "./human";
import { fullShape, recipeOf, type Appearance, type Sex } from "./recipe";

export type PreviewView = "krop" | "ansigt";
interface Actor { human: Human; mixer: THREE.AnimationMixer }

export class HumanPreview {
  private readonly studio: FigureStudio;
  private readonly actors: Partial<Record<Sex, Promise<Actor>>> = {};
  private shown: Actor | null = null;
  private wanted: Appearance | null = null;
  private busy = false;
  private disposed = false;
  private view: PreviewView = "krop";

  /** `onReady` kaldes, når den første figur er tegnet; `onError`, hvis modellerne ikke kan hentes. */
  constructor(host: HTMLElement, private readonly onReady: () => void, private readonly onError: () => void) {
    this.studio = new FigureStudio(host, "disc", (dt) => {
      this.shown?.mixer.update(dt);
      this.shown?.human.update(dt);
    });
  }

  set(appearance: Appearance) {
    this.wanted = appearance;
    void this.build();
  }

  setView(view: PreviewView) {
    this.view = view;
    this.aim();
  }

  dispose() {
    this.disposed = true;
    for (const p of Object.values(this.actors)) void p.then((a) => a.human.dispose(), () => {});
    this.studio.dispose();
  }

  /** Bygger det nyeste ønske; ændringer undervejs samles til én ny bygning pr. billede. */
  private async build() {
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.wanted && !this.disposed) {
        const look = this.wanted;
        this.wanted = null;
        const actor = await (this.actors[look.sex] ??= this.load(look.sex));
        if (this.disposed) return;
        const first = !this.shown, other = this.shown !== actor;
        actor.human.apply(recipeOf(look));
        if (other) {
          this.shown?.human.root.removeFromParent();
          this.shown = actor;
          this.studio.scene.add(actor.human.root);
          this.aim();
        }
        if (first) this.onReady();
        await new Promise((r) => setTimeout(r, 16));
      }
    } catch (err) {
      console.error(err);
      if (!this.disposed) this.onError();
    } finally {
      this.busy = false;
    }
  }

  private async load(sex: Sex): Promise<Actor> {
    const [human, clips] = await Promise.all([loadHuman(sex), loadRealisticAnimations()]);
    const mixer = new THREE.AnimationMixer(human.rig);
    mixer.clipAction(clips.find((c) => c.name === "Idle_Loop")!).play();
    return { human, mixer };
  }

  private aim() {
    if (!this.shown) return;
    const h = fullShape(this.shown.human.recipe).height!, face = this.view === "ansigt";
    const target = new THREE.Vector3(0, h * 0.5, 0);
    if (face) {
      // Figuren læner sig i hvilestillingen, så hovedet findes, hvor det er.
      const { human, mixer } = this.shown;
      mixer.update(0);
      human.update(0);
      human.root.updateMatrixWorld(true);
      human.bone("Head").getWorldPosition(target);
      target.y += h * 0.045;
    }
    this.studio.aim(target, face ? 0.95 : h * 2.35);
  }
}
