# The World

An interactive 3D globe showing every country in the world.

## How to play

1. **Choose your country:** click any country on the globe to see its stats, then press **Play**.
2. **Govern it:** the dashboard on the right shows your country's population, employment rate, GDP,
   approval and budget. Drag the sliders to change the **income, corporate, sales (VAT) and payroll tax**
   rates and see how much **tax income** each one brings in.
3. **Watch time pass:** one month passes every 2 seconds. Use the buttons at the top right to pause
   (or press Space) and to speed up. Higher taxes bring in more money, but they slowly push up
   unemployment, slow the economy, lower your approval and drive people away. Lower taxes do the opposite
   but grow the deficit.

You can click any other country at any time to see its stats.

Controls: **drag** to rotate, **scroll** to zoom.

## Data

Starting figures are real (World Bank World Development Indicators, latest year available, mostly 2025):
population, GDP, labor force, unemployment and central-government tax revenue as % of GDP.
Starting tax rates are *effective* rates calibrated so the model's tax income matches that real tax revenue.
Where a figure was missing (for example tax revenue for some countries, or places the World Bank doesn't cover,
like Taiwan), it's filled with the median for its sub-region or a published estimate, and the panel says so.
After you press Play the simulation is a simple game model, not a forecast.

`scripts/build-data.mjs` rebuilds `src/data/countryStats.json` from the CSV files listed at the top of the script.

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
