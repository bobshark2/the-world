# Balance notes

Smoke tests from autopilot runs: the autopilot signs every bill, takes the first event choice and the chosen crisis
option. Figures are averages over 3 to 8 seeds after 5 years, unless noted. They come from scripts run during
development; rerun them after changing `src/game/econConfig.js`.

## Tax packages (USA, 8 seeds)

| Package | GDP | Unemployment | Debt | Deficit | Approval |
|---|---|---|---|---|---|
| Default | $32.4T | 4.3% | 113% | 1.8% | 50.2 |
| Top surcharge 30% | $32.9T | 4.2% | 108% | 1.6% | 53.3 |
| Corporate tax −5 pts | $33.6T | 4.0% | 113% | 2.9% | 53.8 |
| Corporate tax +5 pts | $32.2T | 4.4% | 112% | 1.8% | 49.5 |

With 3 seeds:

- **Tax-the-rich package** (30% surcharge, 3% wealth tax, 45% capital gains): GDP $30.1T, deficit 0.4%, approval 43.1.
- **Wealth tax of 3% alone:** GDP $31.4T, approval 46.9.

The corporate cut used to be strictly better (+6.7% GDP, lower debt); its direct growth and jobs effects were halved.

## Basic income (3 seeds)

| Country | Amount | Approval at year 2 | Approval at year 5 | Debt at year 5 | Outcome |
|---|---|---|---|---|---|
| USA | $1,000 | 54.6 | 22.8 | 189% | CCC; game over in some runs |
| USA | $2,500 | 49.7 | — | 221% | Game over by year 4 |
| Saudi Arabia | $1,000 | 69.8 | 50.5 | 75% | BB |

## Crisis options (4 seeds, forced crisis)

| Country | Option | Average approval | GDP change | Debt after | Peak inflation | Notes |
|---|---|---|---|---|---|---|
| USA | Austerity | 38.1 | −0.6% | 165% | 2.7% | |
| USA | Print money | 26.6 | −1.2% | 114% | 17.9% | Bank credibility 0.21; game over in some runs |
| USA | Default | 29.0 | −9.0% | 111% | — | Rated D or CCC; game over in some runs |
| Saudi Arabia | Austerity | 51.1 | — | — | — | |
| Saudi Arabia | Print money | 46.1 | — | — | 11.4% | |
| Italy | Austerity | 43.6 | +5.9% | 174% | — | Rated A |
| Italy | Rescue | 46.0 | +5.9% | 162% | — | Rated A |
| Italy | Default | 44.9 | +3.2% | 110% | — | Rated BB |

## Other systems

- **Fuel subsidies at level 3 (India, oil shock):**
  - Peak inflation 2.4% (vs 2.7%).
  - Low-income approval 56.1 (vs 52.5).
  - Costs about 2.2% of GDP.
- **Tax enforcement (Italy, 3 years):**
  - Aggressive vs Normal: compliance 0.89 vs 0.85, revenue +1.1% of GDP.
  - Inspectors cost 0.15% of GDP.
  - Approval −2.6; the rich are −6.
  - Lax: compliance 0.81, revenue −1.2% of GDP.
- **New public-opinion issues (USA):**
  - Moving all ten to where voters stand gains +0.4 approval.
  - Moving away costs 1 to 3 points each.
- **Sector strikes:** about 1 per country per decade; general strikes are more common with strong unions.
- **Ageing:**
  - USA: 18% → 21% aged 65+ in 10 years; pensions cost +0.9% of GDP.
  - Nigeria: 3% → 3.9%.

## Balance pass: hyperinflation, defaults, cuts, crackdowns, Japan and Argentina

A headless matrix: 8 countries × 10 strategies × 5 seeds, 10 years each. The autopilot keeps playing after an
ouster so year-10 figures exist for every run. Strategies are set in month 1. Crisis strategies force a debt crisis in
month 12 (debt × 1.4). Before: 400 runs, 0 errors, 0 NaN. After: 400 runs, 0 errors, 0 NaN. Columns: approval
at year 10, real GDP change over 10 years, debt (% of GDP) at year 10, runs ousted (and the average month).

### Runaway inflation (basic income of 1,000 a month)

| | Before | After |
|---|---|---|
| India: fastest real growth while inflation > 50% | +97.8%/yr | −0.3%/yr |
| India: real GDP over 10 years | +75.5% | −91.7% |
| India: debt at year 10 | 545% | 113% (forced default, then printing) |
| Nigeria: fastest real growth while inflation > 50% | +56.5%/yr | −12.0%/yr |
| Nigeria: debt at year 10 | 5,884% | 365% |

**Causes:**
- The real-rate gap had no limit, so −150% real rates drove growth and jobs. It is now clamped (`STEP.realGapClamp`).
- Hyperinflation now drags growth quadratically and sheds jobs (`STEP.hyperDrag`).
- Real incomes now erode even when inflation is expected (`SOCIETY.hyperErosion`).
- Once a CCC country's debt passes 3× what it can carry, lenders walk away (`CRISIS.forcedDefault`). In default,
  deficits are printed instead of borrowed, and markets stay shut while the deficit is above 10% (`reopenDeficit`).

### Defaulting (forced crisis in month 12)

| Country | Default before | Default after | Austerity after |
|---|---|---|---|
| USA | 18.1 / −10.7% | 41.8 / +1.0% | 43.9 / +14.0% |
| Italy | 55.8 / +17.3% | 48.4 / +6.9% | 56.9 / +29.1% |
| Argentina | 38.5 / −3.9% | 37.5 / −5.3% | 45.3 / +12.8% |

**Before:** defaulting beat austerity in Argentina and nearly matched it in Italy. The USA defaulted again and again
(it re-entered markets paying the D premium on all its debt).

**After:**
- Every seed ends worse than austerity.
- The rating stays at BBB or below for at least 5 years after a default (best in years 2–6: USA BB, Italy B–BB,
  Argentina CCC).
- Defaulting now:
  - Collapses the banks that held the bonds (a banking crash, plus a recapitalisation of 6% of GDP).
  - Hits savers and scars output (3%).
  - Crashes a floating currency and breaks a peg.
  - Caps the rating (`ratingCaps`) and keeps a slower-fading stain.
- A euro member faces a redenomination scare instead: 15% cuts, a deposit flight and a deeper recession.
- Markets reopen with a 1.5-point premium on top of the rating's.

### Spending cuts and crackdowns (year 10, against default play)

| Country | Default | Austerity before | Austerity after | Crackdown before | Crackdown after |
|---|---|---|---|---|---|
| USA | 52.8 / +16.1% / 113 | 45.8 / +12.6% / 107 | 50.6 / +13.6% / 101 | 39.9 / +11.1% / 133 | 46.2 / +13.3% / 128 |
| Norway | 58.1 / +19.9% / 50 | 51.2 / +20.1% / 7 | 44.1 / +12.7% / 9 | 55.2 / +20.8% / 50 | 51.7 / +17.2% / 54 |
| Italy | 68.0 / +33.3% / 125 | 60.8 / +30.9% / 93 | 56.6 / +28.2% / 100 | 66.8 / +31.5% / 130 | 59.8 / +31.0% / 137 |
| Saudi Arabia | 59.3 / +22.0% / 29 | 66.2 / +32.8% / −2 | 56.9 / +21.4% / 14 | 54.4 / +19.2% / 39 | 55.9 / +22.9% / 34 |

**Before:** Saudi austerity beat default play on all three measures, as did Norwegian and Italian crackdowns on GDP.

**Austerity now:**
- Program spending feeds demand through a multiplier (`FISCAL`): 0.8, plus up to 0.5 with high unemployment, plus
  0.5 near zero rates.
- Some of the output lost to cuts becomes permanent (`FISCAL.scar`).
- Voters miss services (`FISCAL.services`, welfare and health most).

**Crackdowns now:**
- They have a prison and armament budget line (`COST_PCT`) and a growth drag (`EFFECTS.growth.crackdown`).
- Low and middle earners object (`EFFECTS.terms`).
- They can bring civil-liberties protests (events.js `libertyProtests`).

Neither strategy now beats default play on all of approval, GDP and debt in any of the four countries.

### Japan, Argentina, drift and taxing the rich (default play, year 10)

| | Before | After |
|---|---|---|
| Japan | 2.0 / −14.0% / debt 470% / ousted 5/5 (month 50) | 47.0 / +12.4% / 254% / ousted 0/5 |
| Argentina | 12.9 / −5.5% / 157% / ousted 5/5 (month 35) | 79.1 / +32.3% / 55% / ousted 0/5 |
| USA approval drift (55 at start) | 45.4 | 52.8 |
| USA tax-the-rich: approval / GDP | 31.3 / −2.6% | 47.7 / +7.1% |
| USA tax-the-rich: low earners' take-home | −2.9% | +6.1% |

**Japan:**
- The model charged it 5.5% of GDP in interest (real Japan: about 1%).
- Debt held at home now raises what a country can carry (`BALANCE.homeHeld`, `homeRoom`).
- Home-held debt also lowers its yield (`homeYield`) and moves the debt drag (`STEP.debtDrag`, now relative to
  capacity).

**Argentina:**
- 80% inflation met a slow bank: real rates of 7–8% for years and a recession.
- The bank now:
  - Sets rates against expected inflation.
  - Moves in bigger steps when the gap is large (`BANK`).
  - No longer hikes into falling inflation near target. This also fixes the month-1 hike in the USA (4.50 → 5.00).
- An IMF programme now comes as an event and as a crisis choice (`CRISIS.imf`). It brings inflation down; the
  rating climbs from CCC to A.
- It starts with a credit stain for past defaults (`BALANCE.defaultHistory`).

**Approval drift:**
- Groups now get used to their real income (`SOCIETY.expectGrowth`, `habit`). They used to compare against a fixed
  1.5%-a-year path forever.

**Taxing the rich:**
- Low earners lost through slower growth (capital flight), not the approval formulas.
- The growth costs of the wealth tax, capital gains tax and top-rate flight were cut by half or more
  (`EFFECTS.growth`, `INVESTMENT.topTaxFlight`).

## Known issues

- Argentina's IMF path ends rosy (approval near 80, rated A by year 10); the default-history stain fades fast.
- A basic income of 1,000 a month in a poor country still ends in a 90% GDP collapse after a decade of 200%
  inflation: the policy costs several times GDP, and nothing makes the autopilot repeal it.
- A forced crisis on Japan's already huge debt (× 1.4) is still unwinnable on autopilot.
- Defaulting now ousts the autopilot in every seed (approval recovers later): harsh, but intended.
