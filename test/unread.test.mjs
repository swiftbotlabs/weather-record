// A source that did not answer, or answered with empty cells, never turns into a figure, a zero or another place's weather.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { check, locate, verify } from "../src/core.js";
import { Budget } from "../src/budget.js";
console.log = () => {};
const GEO = [/geocoding-api/, { results: [{ name: "Turku", latitude: 60.45, longitude: 22.27, country: "Finland", country_code: "FI", population: 2e5, timezone: "UTC" }] }];
const day = (d, hi, lo, mm = 0, wind = 10) => ({ daily: { time: [d], temperature_2m_max: [hi], temperature_2m_min: [lo], precipitation_sum: [mm], weather_code: [3], wind_speed_10m_max: [wind] } });
const stub = (routes, log = []) => async (u) => { log.push(decodeURIComponent(String(u))); for (const [re, body, status = 200] of routes) if (re.test(decodeURIComponent(String(u)))) return new Response(JSON.stringify(body), { status }); return new Response("{}", { status: 500 }); };
async function ask(route, query, routes, env = {}) { const real = globalThis.fetch; globalThis.fetch = stub(routes); try { return await (await worker.fetch(new Request(`https://x${route}?${new URLSearchParams({ query })}`), env, { waitUntil() {} })).json(); } finally { globalThis.fetch = real; } }
const NOW = Date.UTC(2026, 11, 24, 6), Q = { query: "A forecast gave Turku a low of 2.0 °C for 20 November 2026. Was there frost, and did that forecast hold?" };
test("the record is down: a forecast is not scored against the forecast service's own figures", async () => {
  const up = await check(stub([GEO, [/archive-api/, day("2026-11-20", 4, -1)], [/api\.open-meteo/, day("2026-11-20", 6, 3)]]), Q, NOW);
  assert.match(up.answer, /^Yes, it froze/);
  const down = await check(stub([GEO, [/archive-api/, {}, 500], [/api\.open-meteo/, day("2026-11-20", 6, 3)]]), Q, NOW);
  assert.equal(down.status, "error"); assert.match(down.answer, /could not be read just now/); assert.doesNotMatch(down.answer, /did not freeze|it froze/);
});
test("days the record has not published yet still come from the weather-service analysis", async () => {
  const r = await check(stub([GEO, [/archive-api/, day("2026-12-18", null, null, null)], [/api\.open-meteo/, day("2026-12-18", 6, 3)]]), { query: "A forecast gave Turku a low of 2.0 °C for 18 December 2026. Was there frost, and did that forecast hold?" }, NOW);
  assert.match(r.answer, /did not freeze/); assert.match(r.source, /weather-service analysis/);
});
test("the place search is down: the next name in the question is not used instead", async () => {
  const r = await verify(stub([[/name=Turku/, {}, 500], [/geocoding-api/, { results: [{ name: "Finland", latitude: 64, longitude: 26, country: "Finland", country_code: "FI", timezone: "UTC" }] }], [/open-meteo/, day("2026-11-20", 6, 3)]]), { query: "What was the high in Turku, Finland on 20 November 2026?" }, NOW);
  assert.equal(r.status, "error"); assert.equal(r.temp_max_c, null);
});
test("one of two days is unread: no comparison, and not one day's figure in its place", async () => {
  const r = await ask("/v1/verify", "Was 1 July 2025 hotter than 1 July 2024 in Turku?", [GEO, [/start_date=2025-07-01/, day("2025-07-01", 30, 15)]]);
  assert.equal(r.status, "error"); assert.match(r.answer, /2024-07-01 could not be read just now/); assert.doesNotMatch(r.answer, /30/);
});
test("one of two places is unread: no comparison, and not one place's figure in its place", async () => {
  const two = (n, lat) => [new RegExp(`name=${n}`), { results: [{ name: n, latitude: lat, longitude: 20, country: "X", country_code: "FI", population: 1e5, timezone: "UTC" }] }];
  const r = await ask("/v1/temperature", "Is it warmer in Turku or Bergen?", [two("Turku", 60), two("Bergen", 61), [/latitude=60&/, { current: { time: "2026-12-24T06:00", temperature_2m: 7.7, apparent_temperature: 5, relative_humidity_2m: 80, wind_speed_10m: 9, weather_code: 3 }, timezone: "UTC" }]]);
  assert.equal(r.status, "error"); assert.doesNotMatch(r.answer, /7\.7/);
});
test("empty cells are not zero: a month with unread days says how many", async () => {
  const d = { daily: { time: ["2025-08-01", "2025-08-02", "2025-08-03"], temperature_2m_max: [20, 21, 22], temperature_2m_min: [10, 11, 12], precipitation_sum: [2, null, 1], wind_speed_10m_max: [9, 9, 9] } };
  const r = await ask("/v1/verify", "How much rain fell in Turku in August 2025?", [GEO, [/archive-api/, d]]);
  assert.match(r.answer, /on 2 of 2 days/); assert.match(r.answer, /no figures for 1 of the 3 days/);
});
test("a day without a rain figure gets no rain answer", async () => {
  const r = await ask("/v1/verify", "Did it rain in Turku on 20 November 2025?", [GEO, [/archive-api/, day("2025-11-20", 6, 3, null)]]);
  assert.equal(r.status, "error"); assert.doesNotMatch(r.answer, /^No\b|0 mm|stayed dry/);
});
test("a forecast without rain figures is not a dry forecast", async () => {
  const t = Array.from({ length: 24 }, (_, i) => `2026-12-24T${String(i).padStart(2, "0")}:00`), all = (v) => t.map(() => v);
  const r = await ask("/v1/forecast", "Will it rain in Turku in the next 24 hours?", [GEO, [/hourly/, { hourly: { time: t, temperature_2m: all(5), precipitation: all(null), precipitation_probability: all(null), snowfall: all(null), weather_code: all(3), wind_speed_10m: all(9), wind_gusts_10m: all(12) }, timezone: "UTC" }]]);
  assert.equal(r.status, "error"); assert.doesNotMatch(r.answer, /^No\b|not expected|unlikely/);
});
test("a year so far takes its last days from the other service, and says so when it cannot", async () => {
  const rec = { daily: { time: ["2026-07-10"], temperature_2m_max: [31], temperature_2m_min: [15], precipitation_sum: [0], wind_speed_10m_max: [9] } };
  const ask1 = (more) => verify(stub([GEO, [/archive-api/, rec], ...more]), { query: "What was the hottest day in Turku this year?" }, NOW);
  assert.match((await ask1([[/api\.open-meteo/, day("2026-12-23", 33, 20)]])).answer, /23 December 2026, with a high of 33 °C\.$/);
  assert.match((await ask1([])).answer, /10 July 2026.*Days after 2026-07-10 could not be read just now/);
});
test("the read failed: a model is not asked to answer from the question alone", async () => {
  let asked = 0; const kept = new Map(), b = new Budget({ storage: { get: async (k) => kept.get(k), put: async (k, v) => void kept.set(k, v) } }), BUDGET = { idFromName: (x) => x, get: () => ({ fetch: (u, o) => b.fetch(new Request(u, o)) }) };
  await ask("/v1/verify", "Settlement check: our contract pays out if the forecast for Turku missed. It was forecast as mild and windy with some rain on 20 November 2025, and we planned an event around it. Should we pay?", [GEO], { BUDGET, AI: { run: async () => { asked++; return { response: '{"answer":"Yes, pay."}' }; } } });
  assert.equal(asked, 0);
});
test("a longer name that begins with the one asked for is another place", async () => {
  const G = (name, country, population) => ({ name, country, population, country_code: "XX", latitude: 1, longitude: 1, timezone: "UTC", feature_code: "PPLA" });
  for (const [asked, L, want] of [["Porto", [G("Porto", "Portugal", 252687), G("Porto Alegre", "Brazil", 1488252)], "Porto, Portugal"], ["Bath", [G("Bathinda", "India", 285788), G("Bath", "United Kingdom", 94782)], "Bath, United Kingdom"], ["Granada", [G("Granada", "Nicaragua", 89409), G("Granada", "Spain", 232208)], "Granada, Spain"], ["Köln", [G("Cologne", "Germany", 963395)], "Cologne, Germany"]]) assert.equal((await locate(async () => Response.json({ results: L }), asked)).name, want);
});
