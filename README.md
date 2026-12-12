# SolarCast Chennai

A solar forecasting tool for Chennai. It takes about 25 years of NASA satellite data, predicts how much sunlight the city will get over the next 7 days and the next 12 months, and turns that into something a homeowner can use: how many units a rooftop system would generate, which months are best, and roughly what it saves.

![SolarCast dashboard](assets/screenshot.png)
*The dashboard: 12-month forecast with the October to December monsoon dip, plus the rooftop system inputs.*

## Why I built this

[TODO: two or three sentences in your own words. What made you pick solar, or Chennai? Something real, even if it's small, like a family member asking about panels or noticing how cloudy the monsoon gets.]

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
git clone https://github.com/<your-username>/solar-forecaster-chennai.git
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

If the API can't be reached, the dashboard falls back to built-in sample data so the page isn't empty. Make sure you're looking at the real thing before you screenshot it.

## Running each part

| Command | What it does |
|---|---|
| `python -m src.fetch_data` | Downloads raw NASA POWER data to `data/raw/` (skips if already cached) |
| `python -m src.clean` | Cleans it and saves `data/processed/chennai_clean.parquet` |
| `python -m src.evaluate` | Trains all four models and prints the comparison table |
| `python -m pytest` | Runs the tests for the energy, savings and CO2 maths |
| `uvicorn backend.main:app --reload` | Serves forecasts at `/api/forecast` (docs at `/docs`) |

## Results

Test set: 2023 onwards. Irradiance in kWh/m2/day.

```
[TODO: paste the table printed by python -m src.evaluate, then format it as a markdown table below]
```

| Model | MAE | RMSE | MAPE | R2 |
|---|---|---|---|---|
| Seasonal naive | | | | |
| Monthly climatology | | | | |
| Prophet | | | | |
| XGBoost | | | | |

[TODO: two or three honest sentences. Which model won, by how much, and does the gap actually matter? Did anything look odd, like a baseline that was hard to beat, or errors that spike in the monsoon months?]

## What I learned

[TODO: write three short points yourself. Ideas: dealing with missing-data flags and monsoon noise, what happened when you compared simple baselines to Prophet and XGBoost, and what it was like connecting a Python model to a FastAPI backend and a React frontend.]

## What's next

1. **Validate against ground data.** Compare the NASA numbers with measurements from IMD or NIWE stations in Tamil Nadu, so I know how biased the satellite data is locally. This is the most important gap.
2. Try an LSTM and see if it beats XGBoost.
3. Compare Chennai with Coimbatore and Madurai.
4. Add a tilt optimiser.
5. Use live weather for the 7-day forecast.

## Credits

Data from the NASA Langley Research Center POWER Project. The frontend was built with Google AI Studio and then edited by me to connect it to the API.
