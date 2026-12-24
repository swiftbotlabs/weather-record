import test from "node:test"; import assert from "node:assert/strict";
import { compass, convert, givenFields, givenTable, meanDirection, stretch, wants } from "../src/outlook.js"; import { forecast } from "../src/core.js";
const now = { day: "2026-05-20", hour: 9 }, NOW = Date.parse("2026-05-20T09:00:00Z"), p = { timezone: "UTC" }, S = (q) => { const r = stretch(q, now, NOW, p); return r && [r.lo, r.hi, r.past]; };
test("a pasted table is added up for the hours meant, and not looked up", () => {
  const q = "Temperature range, rain and peak gust for Tartu, 05-03 01:00 to 05-03 03:00 UTC? hour_utc temp_c precip_mm wind_kmh gust_kmh 05-03 00:00 1.0 9.00 3.0 90.0 05-03 01:00 4.5 0.20 6.0 11.0 05-03 02:00 3.5 0.30 7.0 15.5 05-03 03:00 6.0 0.00 8.0 12.0";
  const r = givenTable(q, "Tartu"); assert.deepEqual([r.max, r.min, r.mm, r.gust, r.hours], [6, 3.5, 0.5, 15.5, 3]); assert.match(r.answer, /^Tartu: temperature 3\.5 °C to 6 °C \(low at 02:00, high at 03:00\), 0\.5 mm of precipitation in all, strongest gust 15\.5 km\/h at 02:00/);
  assert.equal(givenTable("Will it rain in Tartu tomorrow?"), null); });
test("named fields and unit conversions", () => {
  assert.equal(givenFields("Tartu tomorrow: `temperature_2m_max: 11.0°C`, `precipitation_probability_max: 10%`", "Tartu").answer, "Tartu tomorrow: high 11 °C, rain unlikely (10% chance).");
  assert.equal(convert("Convert 5 °C to Fahrenheit"), "5 °C is 41 °F."); assert.equal(convert("Convert 50F to Celsius"), "50 °F is 10 °C."); assert.equal(convert("Will it be over 5 °C in Tartu?"), null); });
test("the stretch of hours a question means", () => {
  assert.deepEqual(S("Tartu from 7 AM tomorrow until 7 AM the day after"), ["2026-05-21T07", "2026-05-22T06", false]);
  assert.deepEqual(S("Tartu on 2026-05-12 and 2026-05-13, highs and lows"), ["2026-05-12T00", "2026-05-13T23", true]);
  assert.deepEqual(S("Tartu tomorrow afternoon"), ["2026-05-21T12", "2026-05-21T17", false]);
  assert.deepEqual(S("Outlook for Tartu, reference time 2026-05-01 06:30 UTC"), ["2026-05-01T06", "2026-05-02T05", true]);
  assert.equal(S("Tartu for the next 24 hours"), null); assert.equal(S("Will it rain in Tartu tomorrow?"), null); });
test("wind direction is averaged round the compass", () => { assert.equal(compass(meanDirection([350, 10], [5, 5])), "north"); assert.equal(compass(meanDirection([80, 100])), "east"); assert.equal(wants("wind speed and direction").dir, true); });
const H = (d, n = 48) => ({ time: Array.from({ length: n }, (_, i) => new Date(Date.parse(d) + i * 36e5).toISOString().slice(0, 16)), temperature_2m: Array.from({ length: n }, (_, i) => 10 + (i % 24) / 2), apparent_temperature: Array.from({ length: n }, (_, i) => 7 + (i % 24) / 2), precipitation_probability: Array(n).fill(70), precipitation: Array(n).fill(0.1), snowfall: Array(n).fill(0), weather_code: Array(n).fill(61), wind_speed_10m: Array(n).fill(12), wind_gusts_10m: Array(n).fill(25), wind_direction_10m: Array(n).fill(270) });
const net = (h, log = []) => async (u) => { u = String(u); log.push(u); const b = /geocoding/.test(u) ? { results: [{ name: "Tartu", admin1: "Tartu", country: "Estonia", country_code: "EE", latitude: 58.4, longitude: 26.7, population: 91000, timezone: "UTC" }] } : { timezone: "UTC", hourly: structuredClone(h) }; return new Response(JSON.stringify(b), { status: 200 }); };
test("a yes or no about rain comes first and the other figures follow", async () => {
  const r = await forecast(net(H("2026-05-21")), { query: "Will it rain in Tartu tomorrow? Give the high, the low, gusts and wind direction." }, NOW);
  assert.match(r.answer, /^Yes, rain is likely in Tartu/); assert.match(r.answer, /High 21\.5 °C, low 10 °C/i); assert.match(r.answer, /gusts to 25 km\/h/); assert.match(r.answer, /from the west/); });
test("a day that is over is answered for that day and says so", async () => {
  const log = [], r = await forecast(net(H("2026-05-12", 24), log), { query: "How warm and wet was it forecast to be in Tartu on 2026-05-12? High and low, feels-like too." }, NOW);
  assert.match(log.at(-1), /start_date=2026-05-12&end_date=2026-05-12/); assert.equal(r.past, true); assert.match(r.answer, /12 May 2026/); assert.match(r.answer, /feels like 7 °C to 18\.5 °C/i); assert.match(r.answer, /That time is over/); });
test("dry and above a temperature: both are checked", async () => {
  const h = H("2026-05-21"); h.precipitation_probability.fill(2); h.precipitation.fill(0); h.weather_code.fill(1);
  assert.match((await forecast(net(h), { query: "Can we hold a picnic in Tartu tomorrow if it must be dry and above 15 C?" }, NOW)).answer, /^No: it looks dry in Tartu.*does not stay above 15/);
  assert.match((await forecast(net(h), { query: "Can we hold a picnic in Tartu tomorrow if it must be dry and above 5 C?" }, NOW)).answer, /^Yes: it looks dry in Tartu.*stays above 5/); });
