/** Våben og skjolde i laboratoriet: spillets egne modeller (public/models/realistic/items). */
import * as THREE from "three";
import { settleGrip } from "../engine/gripGuard";

export const WEAPONS: Record<"mainHand" | "offHand", Record<string, string>> = {
  mainHand: { "1h_sword": "Sværd", "1h_axe": "Økse", knife: "Dolk", "1h_wand": "Tryllestav", "2h_sword": "Tohåndssværd", "2h_axe": "Tohåndsøkse", "2h_spear": "Spyd", "2h_staff": "Stav" },
  offHand: { round_shield: "Rundt skjold", rectangle_shield: "Firkantet skjold", spike_shield: "Pigskjold", spellbook_open: "Formularbog", torch: "Fakkel", knife_offhand: "Dolk" },
};
/** Samme greb som QUATERNIUS.realisticGrip i CharacterView.ts. */
const GRIP = {
  mainHand: { bone: "hand_r", position: [-0.02, 0.085, 0], axes: [[0, 1, 0], [0, 0, 1], [1, 0, 0]] },
  offHand: { bone: "hand_l", position: [0.02, 0.085, 0], axes: [[0, -1, 0], [0, 0, 1], [-1, 0, 0]] },
} as const;

const STAFF_TILT = THREE.MathUtils.degToRad(50);

export function holdItem(item: THREE.Object3D, hand: "mainHand" | "offHand", style: string, bone: (n: string) => THREE.Object3D): THREE.Group {
  const g = GRIP[hand], pivot = new THREE.Group();
  const [x, y, z] = g.axes.map((a) => new THREE.Vector3(a[0], a[1], a[2])) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  pivot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  pivot.position.set(g.position[0], g.position[1], g.position[2]);
  // Stave holdes mere opret (STAFF_TILT i CharacterView.ts).
  if (hand === "mainHand" && /staff|wand|scepter/.test(style)) item.rotation.z = STAFF_TILT;
  settleGrip(item, style, hand);
  pivot.add(item);
  bone(g.bone).add(pivot);
  return pivot;
}
