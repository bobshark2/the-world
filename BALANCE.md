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

## Known issues

- Japan, Egypt and Argentina usually reach a game over within 3 to 5 years on autopilot. Their credit rating
  slides at the first reviews and interest costs snowball. This happened before these systems were added.
