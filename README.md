# Weather Record

Current temperature, forecasts and past-day weather for any place, read from Open-Meteo. A Telegraph miner for `WEATHER_CHECK_TEMPERATURE`, `WEATHER_FORECAST_GENERAL` and
`WEATHER_FORECAST_VERIFY_GENERAL`, running as a Cloudflare Worker.

Live: https://telegraph-m2-weather.swiftbotlab.workers.dev (try-it page) · YAML: [/miner-v3.yaml](https://telegraph-m2-weather.swiftbotlab.workers.dev/miner-v3.yaml)
(`/miner.yaml` and `/miner-v2.yaml` keep serving earlier texts, because their hashes are on chain)

## Endpoints

| Route | Answers | Key fields |
| --- | --- | --- |
| `GET /v1/temperature?location=London` | Air temperature now | `temperature_c`, `feels_like_c`, `humidity_pct`, `wind_kmh`, `condition`, `observed_at_local` |
| `GET /v1/forecast?location=Berlin&window_hours=48` | The next 1 to 240 hours | `temp_max_c`, `temp_min_c`, `precipitation_probability_pct`, `precipitation_mm`, `condition`, `window` |
| `GET /v1/verify?location=Chicago&date=2026-12-01` | What the weather was on a past day | `temp_max_c`, `temp_min_c`, `precipitation_mm`, `condition`, `date` |

Every answer also has `location` (the place resolved, with region and country), `source`, `confidence` and a one-line
`answer`. When a place cannot be found, the reply says so and
gives no figure. When a weather service does not answer, the reply names the part that could not be read just now. An unread source is never reported as "no record".

## Checking a forecast

`GET /v1/verify?query=<the question as asked>` also reads the forecast out of the question and scores it against the
record, in code (`src/claim.js` and `src/check.js`):

- one high or low against a tolerance, in °C or °F;
- high, low and rain together, each passed or failed;
- a run of days: which ones verified, or the mean error and the worst day;
- two forecasts of the same day: which was closer;
- a pasted snapshot or table, or the observed figures given in the question itself;
- a rule stated in the question ("within 25% or 1 mm, whichever is larger");
- rain or no rain, and frost or no frost.

Errors are forecast minus observed. The comparison figures are in `details.comparison`, the observations in
`details.observed`.

A check with a high and a low but no tolerance is scored at 2 °C (about 4 °F), and the answer says so.

## Short everyday questions

A short `query` gets a short answer, in code (`src/plain.js`), about the time it names: "tomorrow", "tonight", "Friday",
"this weekend" or a date, by the place's own calendar. It also reads a stretch of hours ("8 AM tomorrow until 8 AM the
day after"), a day already past, and a pasted forecast table, and adds the parts asked for: gusts, wind direction,
feels-like, snow, humidity, the window and the source (`src/outlook.js`). Also read: two places compared ("Is it colder in Oslo or
Helsinki?"), coordinates, °F, freezing, rain, snow and wind.

The kind of answer follows the question, whichever route it came to (`src/aim.js`): a past day is read from the record, a day to
come is forecast. Holidays and "three days ago" become dates. One hour ("at noon tomorrow") gets that hour. A month without a year is
answered with its average over the last ten years, and "warmer than usual?" compares with it. "How accurate was yesterday's forecast?"
with no figures given is scored with the forecast Open-Meteo had made a day ahead. Sunrise and sunset are read as well. Weather words ("What is wind
chill?") are explained from a handwritten table (`src/terms.js`).

## Sources

- **Places:** Open-Meteo geocoding (GeoNames). The most populous match wins; a country or US state narrows it
  ("Paris, US", "Austin, TX", "London, Canada"). `lat,lon` is used as given.
- **Now and forecast:** Open-Meteo forecast API (national weather-service models, best match for the place).
- **Past days:** Open-Meteo's historical archive, its best match for the place (reanalysis and weather-service analyses), up to
  yesterday. ERA5 alone is read when the question names ERA5 without Open-Meteo's archive. The forecast service's own past-day analysis stands in for a day the archive lacks.
- **Forecasts made earlier:** Open-Meteo's previous model runs, one day ahead, for days since February 2024.
- **US stations:** when a question names an airport or station in the United States, the reading comes from the Applied Climate
  Information System (ACIS). If it does not reply, the answer names the archive as the record used.
- **Dates:** ISO dates, written dates ("December 1, 2026", "1 Dec 2026"), "yesterday", "3 days ago", "last Monday".

Weather data and place data by [Open-Meteo.com](https://open-meteo.com/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The replies pick, round and reword the values. Past days contain modified Copernicus Climate Change Service information, and the place names come from [GeoNames](https://www.geonames.org/) (CC BY 4.0).

## When a language model is used

Most answers involve no language model: the sentence is a fixed template filled with the figures read from Open-Meteo.
A question about the weather now never uses one.

A forecast check of the kinds listed above is scored in code; `details.method` is then `record + arithmetic in code`.

On `/v1/forecast` and `/v1/verify`, when the optional `query` carries something else to weigh (plans, a threshold, a
forecast described in words; short everyday questions are left out), a language model writes `answer` and `verdict`, including the arithmetic in them.

- **Which one:** `gpt-oss-120b` on Cloudflare Workers AI, with `llama-3.3-70b` as the fallback. If neither replies, you
  get the plain record answer.
- **Daily limit:** this miner spends a fixed amount on models per UTC day, and one caller at most half of it. After that every
  reply is the plain record answer, until midnight UTC. A question longer than 2,500 characters is cut there.
- **What it is given:** the question, and the figures this service has just read. It is told to use nothing else and not
  to invent figures. That is an instruction, not a guarantee, so check its arithmetic if the answer matters.
- **If it contradicts the record:** when the model opens with yes and the record's own sentence with no, or the other way round, the
  reply carries `contradicts_record: true` and a `note`, and its confidence drops to 0.5. The model's answer is not replaced, because
  the situation in the question can change the verdict. A contradiction without an opening yes or no is not detected. Read `record_answer`.
- **What it cannot change:** the weather fields (`temp_max_c`, `temp_min_c`, `precipitation_mm` and the rest). They are
  always the values read.
- **How to tell:** such a reply has `details.method` set to `record + reasoning over the question`, the model's name in
  `details.model`, and the untouched template sentence in `details.record_answer`. Any other reply used no
  model.

## Run and test

```
npm test                      # offline tests, Open-Meteo mocked
npx wrangler@4 dev            # local Worker on :8796
```

## License

MIT
