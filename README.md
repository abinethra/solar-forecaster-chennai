# SolarCast Chennai

A solar forecasting tool for Chennai. It takes about 25 years of NASA satellite data, predicts how much sunlight the city will get over the next 7 days and the next 12 months, and turns that into something a homeowner can use: how many units a rooftop system would generate, which months are best, and roughly what it saves.

<img width="1535" height="964" alt="image" src="https://github.com/user-attachments/assets/cbb0df28-ecbb-434a-885f-bec0aab80ee1" />
<img width="1535" height="964" alt="image" src="https://github.com/user-attachments/assets/5084d1d8-0702-4054-8861-88db14d2ecce" />

*The dashboard: 12-month forecast with the October to December monsoon dip, plus the rooftop system inputs.*

## Why I built this

[I live in Chennai, where the sun is strong for most of the year until monsoon arrives and the sky shuts down for weeks. I wanted to know how much that actually changes what a rooftop solar system would produce. I built SolarCast to answer a homeowner's real question (is solar worth it here, and when does it pay off most?) and to take a project all the way from raw satellite data to a working dashboard.]

## What it does

You give it a panel size, efficiency, tilt, losses and your electricity tariff. It gives you a forecast of irradiance (the sunlight reaching the ground), converts that to kWh with a temperature correction, and ranks the months by how much you'd generate. It also estimates yearly savings, payback time and CO2 avoided.

The part I cared about most was the model comparison. Before trying Prophet or XGBoost, I built two dumb baselines (seasonal naive and a plain monthly average), so I could tell whether the fancier models were actually better or just more complicated.

Features:

- Downloads NASA POWER daily data for Chennai and caches it locally
- Cleans it: fixes NASA's `-999` missing flags and fills gaps of up to 3 days
- Exploratory charts for monthly patterns, monsoon vs non-monsoon, and correlations
- Feature engineering: seasonal sin/cos, 1/7/30-day lags, rolling averages, clear-sky ratio, monsoon flag
- Four models: seasonal naive, monthly climatology, Prophet, XGBoost
- Evaluation on a time-based split (train up to 2022, test 2023 onwards)
- Energy conversion with a -0.4% per degree C derating above 25 C
- A FastAPI backend and a React dashboard on top

## Data and its limits

All data comes from the [NASA POWER](https://power.larc.nasa.gov/) daily point API, from January 2001. No API key is needed.

There are some things to keep in mind before trusting the numbers:

- **It's satellite and model data, not measurements.** NASA POWER works on a grid of roughly 0.5 degrees, so it can't see rooftop shading, coastal haze or street-level conditions. A sensor on a real roof would disagree with it somewhere.
- **The northeast monsoon is the hard part.** From October to December, cloud from the Bay of Bengal can cut irradiance a lot from one day to the next, and every model I tried struggled most there.
- **The money numbers are rough.** Savings and payback use an assumed tariff and install cost. Your actual bill slabs and contractor quote will differ. The CO2 figure uses a single grid emission factor.

## Project structure

```
solar-forecaster-chennai/
├── src/              (Python modules)
├── backend/
├── data/
└── frontend/
    ├── public/
    ├── src/          (components, data, types, App.tsx, index.css, main.tsx)
    ├── .env.example
    ├── .gitignore
    ├── bun.lock
    ├── index.html
    ├── metadata.json
    ├── package.json
    ├── tsconfig.json
    └── vite.config.ts
```

## Setup

You'll need Python 3.10+ and Node (or Bun).

```bash
git clone https://github.com/abinethra/solar-forecaster-chennai.git
cd solar-forecaster-chennai

python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

Fetch and clean the data first (this takes a minute the first time), then start the API:

```bash
python -m src.fetch_data
python -m src.clean
uvicorn backend.main:app --reload   # runs on http://localhost:8000
```

In a second terminal, start the frontend:

```bash
cd frontend
cp .env.example .env                # set VITE_API_URL=http://localhost:8000
npm install
npm run dev                         # usually http://localhost:5173
```

If the API can't be reached, the dashboard falls back to built-in sample data so the page isn't empty.

## Running each part

| Command | What it does |
|---|---|
| `python -m src.fetch_data` | Downloads raw NASA POWER data to `data/raw/` (skips if already cached) |
| `python -m src.clean` | Cleans it and saves `data/processed/chennai_clean.parquet` |
| `python -m src.evaluate` | Trains all four models and prints the comparison table |
| `python -m pytest` | Runs the tests for the energy, savings and CO2 maths |
| `uvicorn backend.main:app --reload` | Serves forecasts at `/api/forecast` (docs at `/docs`) |

## Results

I evaluated every model two ways: a holdout on 2023 onwards (trained on everything before), and a walk-forward check from 2020 onwards, where the model is retrained as the test window moves forward. Irradiance is in kWh/m2/day and MAPE is in percent.

**Holdout (2023+)**

| Model | MAE | RMSE | MAPE (%) | R2 |
|---|---|---|---|---|
| Seasonal naive | 1.1690 | 1.6433 | 32.92 | -0.4863 |
| Monthly climatology | 0.8030 | 1.0996 | 26.13 | 0.3344 |
| Prophet | 0.8280 | 1.0741 | 25.00 | 0.3650 |
| **XGBoost** | **0.6592** | **0.9410** | **20.20** | **0.5126** |

**Walk-forward (2020+)**

| Model | MAE | RMSE | MAPE (%) | R2 |
|---|---|---|---|---|
| Seasonal naive | 1.1405 | 1.5699 | 32.89 | -0.3050 |
| Monthly climatology | 0.8207 | 1.1271 | 26.98 | 0.3273 |
| Prophet | 0.8376 | 1.1090 | 26.23 | 0.3488 |
| **XGBoost** | **0.6833** | **0.9667** | **21.20** | **0.5051** |

XGBoost won on every metric in both tests. On the holdout its MAE is about 18% lower than the monthly average baseline (0.659 vs 0.803), and an R2 of 0.51 means it explains roughly half of the day-to-day variation. That's a real improvement, but I wasn't expecting anything close to a perfect score: daily sunshine depends on clouds, and clouds are hard to see coming.

The surprise was Prophet. Its MAE (0.828) is slightly worse than just using the monthly average, and it only edges ahead on RMSE and R2. I'd assumed it would win comfortably. The seasonal naive baseline is the worst by a distance, with a negative R2, which means it does worse than always guessing the overall average. Copying last year's same day mostly copies last year's weather.

The walk-forward numbers are a little worse than the holdout ones but give the same ranking, which makes me trust the ranking more than any single score.

[Note: these scores are for next-day predictions that use real previous day's irradiance as an input. The 7-day and 12-month forecasts have to feed on their own predictions, so they will be less accurate than this table.]

## What I learned

[1. Real data is messy, NASA's -999 flags had to be cleaned before anything worked, and the October to December monsoon was the hardest period for every model.
2. Simple baselines are worth building first. Prophet barely beat a monthly average on MAE, while XGBoost with lag and rolling features clearly beat both.
3. Connecting a Python model to a FastAPI backend and a React frontend taught me how much of a project is the plumbing between the model and  the user.]

## What's next

1. **Validate against ground data.** Compare the NASA numbers with measurements from IMD or NIWE stations in Tamil Nadu, so I know how biased the satellite data is locally. This is the most important gap.
2. Try an LSTM and see if it beats XGBoost.
3. Compare Chennai with Coimbatore and Madurai.
4. Add a tilt optimiser.
5. Use live weather for the 7-day forecast.

## Credits

Data from the NASA Langley Research Center POWER Project. The frontend was built with Google AI Studio and then edited by me to connect it to the API.
