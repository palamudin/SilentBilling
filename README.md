# Silent But Billable

A single-player, isometric office stealth game. Clear 101 floors from the 1930s to the 2020s, using doors, airflow, and the right lunch. Campaign progress is saved in the browser.

## Run or host

Serve the `dist/` directory as a static site. No build step or backend is required.

```sh
python -m http.server 8080 --directory dist
```

Open http://localhost:8080/. On a public host, use HTTPS and upload the **contents** of `dist/` to your game folder with `index.html` at its root. Keep the trailing slash on the folder URL. Serve `.js` as JavaScript; optional WASM acceleration does not block startup.

## Credits

- **@superalesha**: *Office Fart Stealth* video and the airflow gameplay inspiration. The video is not bundled.
- **SamG-Coder**: [EnglandRPG](https://github.com/SamG-Coder/EnglandRPG) and [Hearth & Levy](https://github.com/SamG-Coder/hearth-and-levy), references for the shader and light-transport work. Their art and shader source are not bundled.
- **palamudin / Residen3d**: renderer and Matter Lab references. Furniture, cast, and additional notices are in [the full asset credits](dist/ASSET-CREDITS.txt).

## Controls

WASD or arrows to move, Space to release, F to operate the nearest door or switch, E for a collected power-up, R to rotate a fan, G to pick up or place it, V to display currents, Z to change camera zoom, and Esc (or the Pause button) to pause. Save & quit stores the current attempt and returns to the title screen.

Game code, shaders, and playable assets are in `dist/`. Era geometry and offline plate bake tooling are included. Credit and license notices are bundled in `dist/ASSET-CREDITS.txt`; no private source assets or hosting credentials are included.

Run the regression checks with `node --test qa-*.mjs`.
