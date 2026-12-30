# AXIOM preview

Static preview of the AXIOM-01 homelab dashboard. No build step: open `index.html` or serve the folder.

- Six themes, switchable from the top bar or the command palette (Cmd/Ctrl+K): Steel, Glass, Obsidian, Titanium, Dusk, Carbon. The choice is remembered.
- Five workspaces: Overview, Compute, AI Lab, Finance Lab, Network (`#overview`, `#compute`, ...).
- TALOS particle sphere with four phases (idle, spool-up, blue fill, implode and return), HERETIC and LADON icons, clickable hardware view, toasts, loading, stale and error states.
- All values are sample data (`js/data.js`).

## Add a theme
Copy a block in `css/tokens.css`, change the variables, add an entry to `themes` in `js/data.js`.

## URL flags
`?theme=dusk` picks a theme. `?still` turns animation off. `?still&demo=progress#ai` shows TALOS mid-job.
