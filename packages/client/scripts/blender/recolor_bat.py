"""Ravneskovens flagermus (6.201): slottets flagermus i andre farver. Skelet, klip og form er de samme, så der gemmes ingen .blend.

Kør fra repoets rod, og pak bagefter med pnpm --filter @onlinerpg/client realistic-monsters:
    blender -b -P packages/client/scripts/blender/recolor_bat.py -- --model bat_brown
    --model bat_brown (skovens brune, mørke øjne) | bat_pale (ligbleg med blinde, hvide øjne)
"""

import os
import runpy
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL = sys.argv[sys.argv.index("--model") + 1]
# Pels og hud: (farve, hvor meget den fylder over for originalens egen, lysstyrke). Øjne: (farve, glød).
LOOK = {
    "bat_brown": {"Pels": ((0.46, 0.29, 0.16), 0.85, 1.9), "Hud": ((0.34, 0.21, 0.15), 0.8, 1.5), "eyes": ((0.02, 0.012, 0.01), 0.0)},
    "bat_pale": {"Pels": ((0.62, 0.60, 0.55), 0.95, 2.6), "Hud": ((0.55, 0.43, 0.41), 0.85, 2.1), "eyes": ((0.85, 0.9, 0.88), 1.2)},
}[MODEL]

bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, "..", "..", "art", "monsters", "bat.blend"))
for part in ("Pels", "Hud"):
    color, share, light = LOOK[part]
    img = bpy.data.images[f"T_Flagermus_{part}"]
    px = np.empty(len(img.pixels), np.float32)
    img.pixels.foreach_get(px)
    rgb = px.reshape(-1, 4)[:, :3]
    grey = rgb @ np.array((0.3, 0.55, 0.15), np.float32)
    grey /= max(grey.mean(), 1e-4)
    # Mønstret er originalens; kun tonen skiftes.
    new = np.array(color, np.float32) * np.clip(0.35 + 0.65 * grey, 0, light)[:, None]
    px.reshape(-1, 4)[:, :3] = np.clip(new * share + rgb * (1 - share), 0, 1)
    img.pixels.foreach_set(px)
    img.update()
    img.pack()
eyes, glow = LOOK["eyes"]
b = next(n for n in bpy.data.materials["Flagermus_Oejne"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
b.inputs["Base Color"].default_value = (*eyes, 1)
b.inputs["Emission Color"].default_value = (*eyes, 1)
b.inputs["Emission Strength"].default_value = glow
runpy.run_path(os.path.join(HERE, "export_bat.py"), run_name="__main__")
