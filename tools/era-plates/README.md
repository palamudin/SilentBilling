# Rebuilding the period plates

From this directory, run `node export.mjs` to generate eleven inputs from
the exact gameplay worlds. Do not hand-move baked geometry. Blender Cycles
uses the same 36×24 orthographic projection as the game; closing the moving
door is handled only by the game. Glass is rendered in the beauty image
but excluded from solid depth. Example (Blender 4.x with bundled NumPy):

```
SBB_ERA_WIDTH=1920 SBB_ERA_SAMPLES=7 blender -b -P bake.py -- inputs/era-1940.json
SBB_ERA_WIDTH=1920 SBB_ERA_SAMPLES=7 blender -b -P bake-alt.py -- inputs/era-1930-alt.json
SBB_ERA_WIDTH=1920 SBB_ERA_SAMPLES=7 blender -b -P bake-dressed.py -- inputs/era-1990.json
SBB_OIDN=/path/to/oidnDenoise python pack.py era-1940 era-1930-alt era-1990
```

The packer needs Pillow and NumPy. OIDN is optional for geometry checks;
use it for production beauty images. Bring the WebP and paired RGB-packed
PNG from this directory's generated `dist/` into the game's `dist/assets/cinematic/`.
Don't ship generated inputs, raw frames or receipts. The asset tests
verify every route can find a unique, registered beauty/depth pair.

The recovery lobby uses one common architectural plate and the same animated
actors as the offices. Regenerate it with the registered recovery input:
```sh
SBB_ERA_WIDTH=1920 SBB_ERA_SAMPLES=7 blender -b -P bake-recovery.py -- inputs/recovery.json
SBB_OIDN=/path/to/oidnDenoise python pack.py recovery
```
