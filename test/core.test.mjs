// Offline tests: Open-Meteo is mocked.
import test from "node:test";
import assert from "node:assert/strict";
import { current, forecast, verify, locate, condition } from "../src/core.js";
import worker from "../src/index.js";

const NOW = Date.parse("2026-12-18T12:00:00Z");
const GEO = { results: [
  { name: "London", latitude: 42.98, longitude: -81.23, country: "Canada", country_code: "CA", admin1: "Ontario", population: 422324, timezone: "America/Toronto" },
  { name: "London", latitude: 51.50853, longitude: -0.12574, country: "United Kingdom", country_code: "GB", admin1: "England", population: 8961989, timezone: "Europe/London" },
] };
function mockFetch(routes, log = []) {
  return async (url) => {
    const u = String(url);
    log.push(u);
    for (const [re, status, body] of routes) if (re.test(u)) return new Response(JSON.stringify(typeof body === "function" ? body(u) : body), { status, headers: { "content-type": "application/json" } });
    return new Response("{}", { status: 404 });
  };
}
const geo = [/geocoding-api/, 200, GEO];

test("places: most populous match, a country or state narrows it, coordinates pass through", async () => {
  const log = [];
  const p = await locate(mockFetch([geo], log), "London");
  assert.equal(p.name, "London, England, United Kingdom");
  assert.equal(p.timezone, "Europe/London");
  await locate(mockFetch([geo], log), "London, Canada");
  assert.match(log.at(-1), /countryCode=CA/);
  await locate(mockFetch([geo], log), "Austin, TX");
  assert.match(log.at(-1), /countryCode=US/);
  const c = await locate(mockFetch([]), "51.5, -0.12");
  assert.equal(c.lat, 51.5);
  assert.equal(c.lon, -0.12);
  const none = await locate(mockFetch([[/geocoding-api/, 200, {}]]), "Nowhereville");
  assert.equal(none.ok, false);
});

test("current temperature: degrees C with the local time and source", async () => {
  const f = mockFetch([geo, [/api\.open-meteo\.com\/v1\/forecast.*current=/, 200, { timezone: "Europe/London", timezone_abbreviation: "GMT",
    current: { time: "2026-12-18T21:30", temperature_2m: 9.14, apparent_temperature: 6.3, relative_humidity_2m: 85, wind_speed_10m: 14, weather_code: 3 } }]]);
  const r = await current(f, { location: "London" }, NOW);
  assert.equal(r.status, "ok");
  assert.equal(r.temperature_c, 9.1);
  assert.equal(r.condition, "overcast");
  assert.match(r.answer, /^It is 9\.1 °C in London, England, United Kingdom now \(21:30 local time\), overcast\.$/);
});

test("forecast: high, low, highest chance of rain, prevailing and worst condition over the window", async () => {
  const hourly = { time: ["2026-12-19T00:00", "2026-12-19T01:00", "2026-12-19T02:00", "2026-12-19T03:00"], temperature_2m: [5, 7.46, 3.1, 4],
    precipitation_probability: [10, 35, 20, 5], precipitation: [0, 0.4, 0.2, 0], weather_code: [3, 61, 3, 3], wind_speed_10m: [10, 22, 15, 9] };
  const log = [];
  const f = mockFetch([geo, [/hourly=/, 200, { timezone: "Europe/London", hourly }]], log);
  const r = await forecast(f, { location: "London", window_hours: "4" }, NOW);
  assert.equal(r.temp_max_c, 7.5);
  assert.equal(r.temp_min_c, 3.1);
  assert.equal(r.precipitation_probability_pct, 35);
  assert.equal(r.precipitation_mm, 0.6);
  assert.equal(r.condition, "overcast, with slight rain at times");
  assert.match(log.at(-1), /forecast_hours=4/);
  await forecast(f, { location: "London", window_hours: "9999" }, NOW);
  assert.match(log.at(-1), /forecast_hours=240&/, "window capped at 240 h");
});

test("past day: the archive, ERA5 alone when it is named, and the forecast service for a day the archive lacks", async () => {
  const day = { time: ["2026-12-01"], temperature_2m_max: [13.1], temperature_2m_min: [10.5], precipitation_sum: [7.8], weather_code: [55], wind_speed_10m_max: [21.2] };
  const log = [];
  const f = mockFetch([geo, [/archive-api/, 200, { daily: day }], [/api\.open-meteo\.com\/v1\/forecast.*daily=/, 200, { daily: { ...day, time: ["2026-12-16"] } }]], log);
  const a = await verify(f, { location: "London", date: "December 1, 2026" }, NOW);
  assert.equal(a.date, "2026-12-01");
  assert.equal(a.temp_max_c, 13.1);
  assert.equal(a.condition, "dense drizzle");
  assert.match(a.source, /weather archive/); assert.ok(!/models=/.test(log.at(-1)));
  assert.match((await verify(f, { query: "ERA5 record for London on 2026-12-01" }, NOW)).source, /^ERA5/); assert.match(log.at(-1), /models=era5/);
  await verify(f, { location: "London", date: "December 1, 2026" }, NOW);
  assert.match(log.at(-1), /archive-api.*start_date=2026-12-01&end_date=2026-12-01/);
  const g = mockFetch([geo, [/archive-api/, 200, { daily: { time: ["2026-12-16"] } }], [/api\.open-meteo\.com\/v1\/forecast.*daily=/, 200, { daily: { ...day, time: ["2026-12-16"] } }]], log);
  const b = await verify(g, { location: "London", date: "2 days ago" }, NOW);
  assert.match(log.at(-1), /api\.open-meteo\.com\/v1\/forecast.*start_date=2026-12-16/);
  assert.match(b.source, /recent past days/);
});

test("failures are honest 200-shaped answers with no figure", async () => {
  const down = async () => { throw new Error("network down"); };
  for (const fn of [current, forecast, verify]) {
    const r = await fn(down, { location: "London", date: "2026-12-01" }, NOW);
    assert.notEqual(r.status, "ok");
    assert.match(r.answer, /^Not answered/);
  }
  const r = await verify(mockFetch([geo, [/archive-api/, 400, { error: true, reason: "out of range" }]]), { location: "London", date: "1890-01-01" }, NOW);
  assert.equal(r.temp_max_c, null);
  assert.match(r.answer, /No figures are given rather than a guess/);
});

test("WMO codes read as words", () => {
  assert.equal(condition(0), "clear sky");
  assert.equal(condition(95), "thunderstorm");
  assert.equal(condition(42), "weather code 42");
});

test("worker: 200 for every question, YAML and health, 404 elsewhere", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = mockFetch([geo, [/current=/, 200, { timezone: "Europe/London", current: { time: "x", temperature_2m: 1, weather_code: 0 } }]]);
  try {
    const ctx = { waitUntil() {} };
    const a = await worker.fetch(new Request("https://x.dev/v1/temperature?location=London"), {}, ctx);
    assert.equal(a.status, 200);
    assert.equal((await a.json()).temperature_c, 1);
    const b = await worker.fetch(new Request("https://x.dev/v1/verify", { method: "POST", body: "{}" }), {}, ctx);
    assert.equal(b.status, 200);
    assert.match(await (await worker.fetch(new Request("https://x.dev/miner.yaml"), {}, ctx)).text(), /slug: weather-record/);
    assert.equal((await worker.fetch(new Request("https://x.dev/health"), {}, ctx)).status, 200);
    assert.equal((await worker.fetch(new Request("https://x.dev/nope"), {}, ctx)).status, 404);
  } finally {
    globalThis.fetch = orig;
  }
});
