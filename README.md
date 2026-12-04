# The World

An interactive 3D globe showing every country in the world.

- **Drag** to rotate the Earth
- **Scroll** to zoom in and out
- **Hover** over a country to see its name
- **Click** a country to select it: it is highlighted, a label is pinned to it, and a panel shows its name, status (sovereign country, territory, disputed…) and approximate area. Click the ocean or × to deselect.

Built with [Three.js](https://threejs.org/), [d3-geo](https://d3js.org/d3-geo) and Natural Earth borders from [world-atlas](https://github.com/topojson/world-atlas) (1:50m scale, 241 countries and territories).

## Run it

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually http://localhost:5173).

`npm run build` creates a static site in `dist/` that can be hosted anywhere.

## Single-file version

`the-world.html` is the whole app in one file (no server needed): just open it in a browser.
Regenerate it after changes with `npm run export`.
