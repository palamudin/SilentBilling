# Silent But Billable

A single-player, isometric office stealth game. Clear 101 floors from the 1930s to the 2020s, using doors, airflow, and the right lunch. Campaign progress is saved in the browser.

## Run or host

Serve the `dist/` directory as a static site. No build step or backend is required.

```sh
python -m http.server 8080 --directory dist
```

Open http://localhost:8080/. On a public host, use HTTPS and upload the **contents** of `dist/` to your game folder with `index.html` at its root. Keep the trailing slash on the folder URL. Serve `.js` as JavaScript; optional WASM acceleration does not block startup.

## Controls

WASD or arrows to move, Space to release, F to operate the nearest door or switch, E for a collected power-up, R to rotate a fan, G to pick up or place it, V to display currents, and Z to change camera zoom.

Game code, shaders, and playable assets are in `dist/`. Era geometry and offline plate bake tooling are included. Credit and license notices are bundled in `dist/ASSET-CREDITS.txt`; no private source assets or hosting credentials are included.

Run the regression checks with `node --test qa-*.mjs`.
