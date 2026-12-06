import * as THREE from "three";
import { VILLAGE_MODELS, VILLAGE_SCALE, type Prop, type VillageModel } from "@onlinerpg/shared";
import { loadVillageModel } from "./assets";

/**
 * Landsbyens bygninger og ting. Hver model centreres på sin grundflade
 * (samme punkt som kollisionen i shared bruger) og skaleres op.
 */
export function createVillage(layout: Prop[]): THREE.Group {
  const group = new THREE.Group();
  group.name = "village";
  const pieces = layout.filter((p): p is Extract<Prop, { kind: "village" }> => p.kind === "village");
  const templates = new Map<VillageModel, Promise<THREE.Object3D>>();
  const template = (model: VillageModel) => {
    let t = templates.get(model);
    if (!t) {
      t = loadVillageModel(model).then((scene) => {
        const box = new THREE.Box3().setFromObject(scene);
        const center = box.getCenter(new THREE.Vector3());
        const wrapper = new THREE.Group();
        scene.position.set(-center.x, -box.min.y, -center.z);
        wrapper.add(scene);
        wrapper.scale.setScalar(VILLAGE_SCALE);
        wrapper.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            o.castShadow = VILLAGE_MODELS[model].size[1] > 0.15;
            o.receiveShadow = true;
          }
        });
        return wrapper;
      });
      templates.set(model, t);
    }
    return t;
  };
  for (const p of pieces) {
    void template(p.model).then((t) => {
      const obj = t.clone();
      obj.position.set(p.x, p.y, p.z);
      obj.rotation.y = p.rotY;
      group.add(obj);
    });
  }
  return group;
}
