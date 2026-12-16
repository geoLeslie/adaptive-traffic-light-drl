# Web replay visualizer

Static page (HTML + Tailwind + plain JavaScript) that replays three controllers side by side
on the same SUMO test episode.

## Open it
Double-click `index.html`, or serve the folder:

    python -m http.server 8000 --directory web

then open http://localhost:8000. Tailwind and the Overpass font load from a CDN, so an internet connection is needed.

Deep links: `index.html?ep=stress&t=1500&paused` (`ep` = balanced, unbalanced, shift, stress; `t` in simulated seconds).

Keys: Space play/pause, Left/Right 10 s, Shift + Left/Right 60 s.

## Rebuild the data
`data/replays.js` is generated. After re-running `scripts/export_replays_per_second.py`:

    python scripts\build_web_data.py

## Files
- `js/intersection.js` draws the junction, signals and cars on a canvas.
- `js/charts.js` draws the queue chart (hover, click or drag to seek).
- `js/app.js` holds the shared clock, panels, running totals and result tables.
