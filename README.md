# AXIOM preview

Static preview of the AXIOM-01 homelab dashboard. No build step. Serve the folder (the 3D view uses ES modules, so `file://` will not load it): `python3 -m http.server`. three.js is vendored in `vendor/three`.

- Nine themes plus Auto (follows your device), switchable from the top bar or the command palette (Cmd/Ctrl+K): Steel, Glass, Obsidian, Titanium, Dusk, Carbon, Ember, Paper, Signal. The choice is remembered. An accent picker (Ice, Copper, Mint, Violet, Rose) sits in the same menu.
- Five workspaces: Overview, Compute, AI Lab, Finance Lab, Network (`#overview`, `#compute`, ...).
- 3D hardware view of the B4-mATX build: the detailed AXIOM-01 model (`model/axiom-01.html`, three.js r128 in `vendor/three128`) embedded in a frame; orbit, click parts, explode, alert feed with rules, standby mode (click the core, wake with any key), TALOS particle sphere with four phases (idle, spool-up, blue fill, implode and return), HERETIC and LADON icons, clickable hardware view, toasts, loading, stale and error states.
- All values are sample data (`js/data.js`).

## Add a theme
Copy a block in `css/tokens.css`, change the variables, add an entry to `themes` in `js/data.js`.

## URL flags
`?theme=dusk` picks a theme. `?still` turns animation off. `?still&demo=progress#ai` shows TALOS mid-job.
