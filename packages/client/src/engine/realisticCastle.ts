import * as THREE from "three";
import { loadRealisticCastle } from "./assets";

/**
 * En etage af Vampyrfyrstens slot i den realistiske stil: gulv, mure, inventar og fakkelholdere som én model
 * fra Blender, bygget ud fra samme layout som kollisionen (castle.ts, castleWalls.ts, castleFurniture.ts; se
 * docs/design/07-grafik-og-blender.md). Byggesættets gentagelser er GPU-instanser. Flammerne og lyset tegnes
 * af createTorches.
 */
export function createRealisticCastle(floor: string): THREE.Group {
  const group = new THREE.Group();
  group.name = `realistic-castle:${floor}`;
  void loadRealisticCastle(floor).then((scene) => {
    // Klonen deler geometri med den gemte model.
    const model = scene.clone();
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      // Stor og statisk: modtager skygger, kaster ingen.
      mesh.receiveShadow = true;
      mesh.castShadow = false;
    });
    group.add(model);
  });
  return group;
}
