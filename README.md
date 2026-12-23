# Weather Record

Current temperature, forecasts and past-day weather for any place, read from Open-Meteo. A Telegraph miner for `WEATHER_CHECK_TEMPERATURE`, `WEATHER_FORECAST_GENERAL` and
`WEATHER_FORECAST_VERIFY_GENERAL`, running as a Cloudflare Worker.

Live: https://telegraph-m2-weather.swiftbotlab.workers.dev (try-it page) · YAML: [/miner-v2.yaml](https://telegraph-m2-weather.swiftbotlab.workers.dev/miner-v2.yaml)
(`/miner.yaml` keeps serving the first registered text, because its hash is on chain)

## Endpoints

| Route | Answers | Key fields |
| --- | --- | --- |
| `GET /v1/temperature?location=London` | Air temperature now | `temperature_c`, `feels_like_c`, `humidity_pct`, `wind_kmh`, `condition`, `observed_at_local` |
| `GET /v1/forecast?location=Berlin&window_hours=48` | The next 1 to 240 hours | `temp_max_c`, `temp_min_c`, `precipitation_probability_pct`, `precipitation_mm`, `condition`, `window` |
| `GET /v1/verify?location=Chicago&date=2026-12-01` | What the weather was on a past day | `temp_max_c`, `temp_min_c`, `precipitation_mm`, `condition`, `date` |

Every answer also has `location` (the place resolved, with region and country), `source`, `confidence` and a one-line
`answer`. When a place cannot be found or the weather service does not answer, the reply says so and gives no figure.

## Sources

- **Places:** Open-Meteo geocoding (GeoNames). The most populous match wins; a country or US state narrows it
  ("Paris, US", "Austin, TX", "London, Canada"). `lat,lon` is used as given.
- **Now and forecast:** Open-Meteo forecast API (national weather-service models, best match for the place).
- **Past days:** the ERA5 reanalysis archive for days older than about six days; the forecast service's own past-day
  analysis for the last few days, before ERA5 is published.
- **Dates:** ISO dates, written dates ("December 1, 2026", "1 Dec 2026"), "yesterday", "3 days ago", "last Monday".

## When a language model is used

Most answers involve no language model: the sentence is a fixed template filled with the figures read from Open-Meteo.
`/v1/temperature` never uses one.

On `/v1/forecast` and `/v1/verify`, when the optional `query` carries its own plan, threshold or forecast to check ("the
forecast said 10 °C and rain, was it right within 2 °C?"), a language model writes `answer` and `verdict`, including the
arithmetic in them.

- **Which one:** `gpt-oss-120b` on Cloudflare Workers AI, with `llama-3.3-70b` as the fallback. If neither replies, you
  get the plain record answer.
- **What it is given:** the question, and the figures this service has just read. It is told to use nothing else and not
  to invent figures. That is an instruction, not a guarantee, so check its arithmetic if the answer matters.
- **What it cannot change:** the weather fields (`temp_max_c`, `temp_min_c`, `precipitation_mm` and the rest). They are
  always the values read.
- **How to tell:** such a reply has `details.method` set to `record + reasoning over the question`, the model's name in
  `details.model`, and the untouched template sentence in `details.record_answer`. A reply without `details.method` used
  no model.

## Run and test

```
npm test                      # offline tests, Open-Meteo mocked
npx wrangler@4 dev            # local Worker on :8796
```

## License

MIT
