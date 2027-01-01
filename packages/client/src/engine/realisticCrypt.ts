import * as THREE from "three";
import { loadRealisticCrypt } from "./assets";

/**
 * Krypten i den realistiske stil: hele anlægget som én model fra Blender
 * (gulv, mure, nicher, søjler, sarkofager, fakkelfødder), bygget ud fra
 * samme layout som kollisionen (se docs/design/07-grafik-og-blender.md, afsnit 6.34). Flammerne og
 * lyset tegnes stadig af createTorches. `zone` er også modellens navn (crypt eller catacombs).
 */
export function createRealisticCrypt(zone: string): THREE.Group {
  const group = new THREE.Group();
  group.name = "realistic-crypt";
  void loadRealisticCrypt(zone).then((scene) => {
    // Klonen deler geometri med den gemte model; når zonen frigives, uploades den bare igen næste gang.
    const model = scene.clone();
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      // Modellen er stor og statisk: den modtager skygger, men kaster ingen.
      mesh.receiveShadow = true;
      mesh.castShadow = false;
    });
    group.add(model);
  });
  return group;
}
