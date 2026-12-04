# The World

An interactive 3D globe showing every country in the world.

## How to play

You lead a country, but a 100-seat legislature keeps your power in check.

1. **Choose your country:** click any country on the globe to see its stats, then press **Play**.
2. **Set up:** pick the party you lead (Workers' Party, Liberty Union, Green Alliance, National Party
   or Centre Coalition) and the rules:
   - **Game mode:** *Endless* (govern until the legislature removes you) or *Term* (face the voters every
     4 years; lose and it's game over).
   - **Votes needed to remove you:** a simple majority (51) or a supermajority (67).
3. **Govern.** Time runs month by month (pause with Space or the buttons at the top right).
   - **Policy tab:** draft changes to taxes (income, corporate, sales/VAT, payroll), government spending and
     laws (minimum wage, retirement age, immigration, carbon tax, healthcare), then introduce them as a bill.
     The whip count shows how the vote is likely to go. Bills are debated for 2 months, then need 51 votes.
     A small tax change (up to 2 points) can be made by **executive order** instead, but legislators dislike it.
   - **Legislature tab:** every one of the 100 legislators has a name, party, views and a relationship with you.
     **Meet** them (learn what they want, improve relations), **offer policy** (promise their pet change
     within a year; break it and they turn on you), or **bribe** them (works on the corruptible; the honest
     ones may go to the press, and bribes can leak).
   - **The legislature acts too:** parties pass their own bills, which land on your desk to sign or veto.
     A veto can be overridden with 67 votes.
   - **Elections** for the legislature happen every 2 years; your party's result follows your approval.
     In the 6 months before an election you can spend political capital campaigning.
   - **If your approval drops below 30%**, the opposition can call a **no-confidence vote**. You get a month
     to win legislators over before it happens.
4. **Political capital (⚡)** is earned every month (faster when you're popular) and spent on meetings,
   promises, executive orders and campaigning.

Click any other country at any time to see its stats. Drag to rotate the globe, scroll to zoom.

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
