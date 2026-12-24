import test from "node:test";
import assert from "node:assert/strict";
import { sayForecast, sayNow, sayPast, sayTwo, twoPlaces, whichDays } from "../src/plain.js";
const now = { day: "2026-12-23", hour: 9 }; // a Wednesday
test("the day a question means", () => {
  const d = (q, L) => { const r = whichDays(q, now, L); return r && [r.from, r.to]; };
  assert.deepEqual(d("Will it rain in London tomorrow?"), ["2026-12-24", "2026-12-24"]);
  assert.deepEqual(d("High in Phoenix on Friday?"), ["2026-12-25", "2026-12-25"]);
  assert.deepEqual(d("Weather in Tokyo this weekend"), ["2026-12-26", "2026-12-27"]);
  assert.deepEqual(d("Forecast for Paris", ["2026-12-28"]), ["2026-12-28", "2026-12-28"]);
  assert.deepEqual(d("Paris on 2 January"), ["2027-01-02", "2027-01-02"]);
  assert.deepEqual(d("frost in Madrid tonight?"), ["2026-12-23", "2026-12-24"]);
  assert.equal(d("Lagos over the next 72 hours"), null);
  assert.equal(d("What is the forecast for Lagos?"), null);
});
const x = { max: 31.2, min: -1.4, mm: 3.1, prob: 80, snow: 0, wind: 20, gust: 41, cond: "overcast", storm: false };
test("the figure a forecast question asks for", () => {
  const q = (t) => sayForecast(t, "Oslo", "tomorrow", x);
  assert.match(q("Will it rain in Oslo tomorrow?"), /^Yes, rain is likely/); assert.match(q("Will it stay dry in Oslo?"), /^No, rain is likely/);
  assert.match(q("Will it be above 30 C in Oslo tomorrow?"), /^Yes: the high .* 31\.2 °C/); assert.match(q("Will it go below -5 C in Oslo?"), /^No: the low .* -1\.4 °C/);
  assert.match(q("Any frost in Oslo?"), /^Yes, frost/); assert.match(q("Will it reach 90 F in Oslo?"), /^No: the high .* 88\.2 °F/); assert.match(q("How windy will Oslo be? wind"), /gusts to 41/);
  assert.match(q("Weather for Oslo tomorrow"), /^Oslo tomorrow: high 31\.2 °C, low -1\.4 °C/);
});
test("now, past days and two places", () => {
  assert.match(sayNow("Is it raining in Oslo?", "Oslo", { temp: 4, code: 61, cond: "slight rain" }), /^Yes, there is slight rain/);
  assert.match(sayNow("Is it raining in Oslo?", "Oslo", { temp: 4, code: 3, cond: "overcast" }), /^No, it is not raining/);
  assert.match(sayPast("Did it rain in Oslo?", "Oslo", "2026-12-01", { ...x, mm: 0.2 }), /^Barely/); assert.match(sayPast("Did it rain in Oslo?", "Oslo", "2026-12-01", { ...x, mm: 0 }), /^No, it stayed dry/);
  assert.deepEqual(twoPlaces("Which was warmer on 10 November 2026, Rome or Athens?"), ["Rome", "Athens"]); assert.deepEqual(twoPlaces("Is it colder in New York or San Francisco now?"), ["New York", "San Francisco"]); assert.equal(twoPlaces("What was the high and low in Paris?"), null); assert.equal(twoPlaces("Compare the forecast high of 12 °C for Tokyo with the record"), null);
  assert.match(sayTwo("Is it colder in Oslo or Bergen?", { location: "Oslo, Norway", temperature_c: 1 }, { location: "Bergen, Norway", temperature_c: 5 }, "temperature_c", "now"), /^Oslo is colder: 1 °C against 5 °C in Bergen/);
});
