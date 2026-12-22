# Web replay visualizer

Static page (HTML + Tailwind + plain JavaScript) that replays three controllers side by side
on the same SUMO test episode.

## Open it
Double-click `index.html`, or serve the folder:

    python -m http.server 8000 --directory web

then open http://localhost:8000. All replay assets are included for offline use.

Deep links: `index.html?ep=stress&t=1500&paused` (`ep` = balanced, unbalanced, shift, stress; `t` in simulated seconds).

Keys: Space play/pause, Left/Right 10 s, Shift + Left/Right 60 s.

## Rebuild the data
`data/replays.js` is generated. After re-running `scripts/export_replays_per_second.py`:

    python scripts\build_web_data.py

## Files
- `js/intersection.js` reconstructs vehicle motion and draws the overhead view.
- `js/street.js` renders the 3D intersections and handles camera controls.
- `js/charts.js` draws the queue chart (hover, click or drag to seek).
- `js/app.js` holds the shared clock, panels, running totals and result tables.

## Camera controls

The home page opens on the stress replay at 28:46. Use Restart to play
from the beginning or Traffic patterns to select a different episode.
The three WebGL 2 views share one camera. Drag on any road scene to orbit and
tilt, scroll to zoom, or Shift-drag to pan. Double-click or choose Reset view
to return to the starting angle. On touch screens, drag with one finger to
orbit or use two fingers to pan and pinch. Expand a panel with its top-right
button, then press Escape to compare all three again.

With a 3D canvas focused, use the arrows to orbit, Shift + arrows to pan,
+ and - to zoom, and Home to reset. Choose Overhead or add `view=2d` to
the query string for the original map. This is also the fallback without
WebGL 2. The 3D environment is illustrative. Both modes share the replay
clock and the vehicle motion reconstructed in `js/intersection.js`.

The 3D fleet uses illustrative body styles and paint, assigned by approach
and vehicle order. The close-up starts with **Wait colors** enabled, using the same
waiting-time palette as the overhead map. Turn it off for individual paint colors. Vehicle appearance does not change the SUMO results.

## Local assets

The stylesheet, Overpass Latin font and replay data are served locally. No external
requests or build step are needed to play. If you add Tailwind utility classes,
regenerate the stylesheet from this web directory with
`npx tailwindcss@3.4.17 -c tailwind.config.cjs -o css/utilities.css --minify`.
