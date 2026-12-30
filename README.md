# axiom-preview

Static design previews of the AXIOM-01 homelab dashboard. All values are samples; the hardware list is the planned build.

| File | What it is |
| --- | --- |
| `index.html` | Gallery |
| `steel.html` | Black and graphite, sharp edges, restrained steel accents |
| `glass.html` | Parallax / LDB style, rounded dark cards, one silver-blue accent |
| `base.css` | Shared layout |
| `steel.css`, `glass.css` | The two themes |
| `data.js` | Sample data (edit here) |
| `app.js` | Tabs, charts, hover tooltips, count-up numbers |

Each theme has five workspaces: Overview, Compute, AI Lab, Finance Lab, Network (use `#compute`, `#ai`, etc. in the URL).
Add `?still` to the URL to turn animations off for screenshots. Motion also turns off when the browser asks for reduced motion.

No build step. Open `index.html`, or turn on GitHub Pages for the `main` branch.
