import * as THREE from "three";

const bodyGeo = new THREE.CapsuleGeometry(0.4, 1, 4, 8);
const noseGeo = new THREE.ConeGeometry(0.15, 0.35, 6);

/** Pladsholder-figur indtil M1 giver rigtige modeller med animationer. */
export class PlayerView {
  readonly root = new THREE.Group();
  private readonly label: THREE.Sprite;

  constructor(name: string, isLocal: boolean) {
    const color = isLocal ? "#e8c872" : "#6fa8dc";
    const mat = new THREE.MeshLambertMaterial({ color, flatShading: true });
    const body = new THREE.Mesh(bodyGeo, mat);
    body.position.y = 0.9;
    body.castShadow = true;
    // Næsen viser hvilken vej figuren vender.
    const nose = new THREE.Mesh(noseGeo, mat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 1.3, 0.45);
    this.root.add(body, nose);

    this.label = createNameLabel(name);
    this.label.position.y = 2.3;
    this.root.add(this.label);
  }

  setTransform(x: number, y: number, z: number, rotY: number) {
    this.root.position.set(x, y, z);
    this.root.rotation.y = rotY;
  }

  dispose() {
    this.root.removeFromParent();
    this.label.material.map?.dispose();
    this.label.material.dispose();
  }
}

function createNameLabel(text: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.font = "bold 32px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(0,0,0,0.75)";
  ctx.strokeText(text, 128, 32);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(text, 128, 32);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false }));
  sprite.scale.set(2, 0.5, 1);
  return sprite;
}
