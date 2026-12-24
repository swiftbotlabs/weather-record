// Weather Record: current temperature, forecast windows and observed past days for any place, from Open-Meteo
// (national weather-service models for forecasts, ERA5 reanalysis for past days). Every answer is a 200.
import { parsePeriod } from "./period.js";
import { saySpan, spanIn } from "./range.js";
import { datesIn, placesIn, readCheck, scoreCheck } from "./check.js";
import { localNow, sayForecast, sayNow, sayPast, sayDays, sayTwo, twoDays, twoPlaces, whichDay, whichDays } from "./plain.js";

export const VERSION = "1.3.0";
const UA = "weather-record/1.0";

// WMO weather interpretation codes (Open-Meteo documentation)
const WMO = {
  0: "clear sky", 1: "mainly clear", 2: "partly cloudy", 3: "overcast", 45: "fog", 48: "depositing rime fog",
  51: "light drizzle", 53: "moderate drizzle", 55: "dense drizzle", 56: "light freezing drizzle", 57: "dense freezing drizzle",
  61: "slight rain", 63: "moderate rain", 65: "heavy rain", 66: "light freezing rain", 67: "heavy freezing rain",
  71: "slight snowfall", 73: "moderate snowfall", 75: "heavy snowfall", 77: "snow grains",
  80: "slight rain showers", 81: "moderate rain showers", 82: "violent rain showers", 85: "slight snow showers", 86: "heavy snow showers",
  95: "thunderstorm", 96: "thunderstorm with slight hail", 99: "thunderstorm with heavy hail",
};
export const condition = (c) => (c == null ? null : WMO[c] || `weather code ${c}`);
const r1 = (x) => (x == null || !Number.isFinite(+x) ? null : Math.round(+x * 10) / 10);

// one more try after a rate limit, a server error or a dropped connection
async function getJson(fetchFn, url, timeoutMs = 15000) {
  const r = await getOnce(fetchFn, url, timeoutMs);
  if (r.status !== 429 && r.status < 500 && r.status !== 0) return r;
  if (r.error === "timeout") return r;
  await new Promise((k) => setTimeout(k, 700));
  const again = await getOnce(fetchFn, url, timeoutMs);
  if (again.status !== 429) return again;
  await new Promise((k) => setTimeout(k, 1500));
  return getOnce(fetchFn, url, timeoutMs);
}
async function getOnce(fetchFn, url, timeoutMs) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetchFn(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: ctl.signal });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { ok: r.ok && json !== null && !json.error, status: r.status, json, reason: json && json.reason };
  } catch (e) {
    return { ok: false, status: 0, json: null, error: e && e.name === "AbortError" ? "timeout" : String(e).slice(0, 100) };
  } finally {
    clearTimeout(t);
  }
}

// ---------- where ----------
const COUNTRY_HINTS = { uk: "GB", "united kingdom": "GB", england: "GB", scotland: "GB", wales: "GB", usa: "US", us: "US", "united states": "US", america: "US",
  uae: "AE", france: "FR", germany: "DE", india: "IN", pakistan: "PK", japan: "JP", china: "CN", canada: "CA", australia: "AU", brazil: "BR", spain: "ES",
  italy: "IT", nigeria: "NG", kenya: "KE", egypt: "EG", mexico: "MX", russia: "RU", turkey: "TR", indonesia: "ID", netherlands: "NL", ireland: "IE" };
const US_STATES = new Set("al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy dc".split(" "));

export async function locate(fetchFn, raw) {
  const s = String(raw || "").trim().replace(/^(?:in|at|for|near)\s+/i, "").replace(/[?.]+$/, "");
  const ll = s.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
  if (ll) {
    const lat = +ll[1], lon = +ll[2];
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return { ok: true, name: `${lat.toFixed(4)}, ${lon.toFixed(4)}`, lat, lon, timezone: "auto", how: "coordinates" };
  }
  if (!s) return { ok: false, reason: "no place was named" };
  const parts = s.split(/\s*,\s*/);
  const place = parts[0];
  const hint = (parts.slice(1).join(" ") || "").toLowerCase().trim();
  let cc = COUNTRY_HINTS[hint] || (/^[a-z]{2}$/.test(hint) && !US_STATES.has(hint) ? hint.toUpperCase() : null);
  const state = US_STATES.has(hint) ? hint : null;
  if (state) cc = "US";
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place.slice(0, 80))}&count=10&language=en&format=json${cc ? `&countryCode=${cc}` : ""}`;
  const g = await getJson(fetchFn, url);
  if (!g.ok || !(Array.isArray(g.json.results) || "generationtime_ms" in g.json)) return { ok: false, down: true, // a real "no match" reply carries its timing 
    reason: `the place search did not answer (HTTP ${g.status || g.error})` };
  let res = g.json.results || [];
  if (hint && !cc) res = res.filter((x) => `${x.admin1 || ""} ${x.country || ""}`.toLowerCase().includes(hint)).concat(res);
  if (!res.length) return { ok: false, reason: `no place called "${s}" was found` };
  // the search also returns names that only begin with the one asked for ("Porto" gives Porto Alegre): a place of exactly that name comes before those
  const bare = (x) => String(x || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\bst\b\.?/g, "saint").replace(/[^\p{L}\p{N}]+/gu, " ").trim(), same = res.filter((x) => bare(x.name) === bare(place)); if (same.length) res = same;
  // the most populous match, unless the hint narrowed it
  const best = hint ? res[0] : [...res].sort((a, b) => (b.population || 0) - (a.population || 0))[0];
  const name = [best.name, best.admin1 && best.admin1 !== best.name ? best.admin1 : null, best.country].filter(Boolean).join(", ");
  return { ok: true, name, lat: best.latitude, lon: best.longitude, timezone: best.timezone || "auto", country_code: best.country_code, how: "Open-Meteo geocoding (GeoNames)" };
}

// the place a request is about: the location field, else the places named in the question, the likeliest first
async function whereIs(fetchFn, req) {
  const given = req.location || req.city || req.place;
  if (given) return locate(fetchFn, given);
  const text = String(req.query || req.q || ""), ll = text.match(/(-?\d{1,2}\.\d+)\s*°?\s*([NS])?\s*,\s*(-?\d{1,3}\.\d+)\s*°?\s*([EW])?/);
  if (ll) return locate(fetchFn, `${ll[2] === "S" ? -ll[1] : ll[1]}, ${ll[4] === "W" ? -ll[3] : ll[3]}`);
  const names = placesIn(text);
  let first = null;
  for (const n of names.slice(0, 3)) {
    const p = await locate(fetchFn, n);
    if (p.ok || p.down) return p; // a search that did not answer is not "no such place": trying the next name would answer for somewhere else
    first = first || p;
  }
  return first || locate(fetchFn, String(req.query || req.q || "").length < 60 ? req.query || req.q : "");
}

// "Oslo or Helsinki?": the same read for both places, then the comparison
async function both(fetchFn, req, nowMs, fn, key, tense) {
  const two = !req.solo && !(req.location || req.city || req.place) && twoPlaces(req.query || req.q);
  if (!two) return null;
  const [a, b] = await Promise.all(two.map((x) => fn(fetchFn, { ...req, solo: true, location: x }, nowMs)));
  if (a.status === "error" || b.status === "error") return { ...(a.status === "error" ? a : b), other_place: a.status === "error" ? b : a, plain: true }; // half a comparison is no answer
  if (a.status !== "ok" || b.status !== "ok") return null;
  return { ...a, location: `${a.location}; ${b.location}`, other_place: b, plain: true, answer: sayTwo(req.query || req.q, a, b, key, tense) };
}
const asked = (req) => String(req.query || req.q || "").trim();

// a day counts as read only when all four of its figures came back; an empty cell is never taken as zero
const whole = (d, i) => Boolean(d && ["temperature_2m_max", "temperature_2m_min", "precipitation_sum", "wind_speed_10m_max"].every((k) => Number.isFinite(d[k]?.[i])));

// "Was yesterday warmer than today?": both days read, then compared
async function dayPair(fetchFn, req, nowMs, t0) {
  if (req.solo || req.date || req.day) return null; const text = asked(req), guess = twoDays(text, "2000-01-01", datesIn(text)); if (!guess) return null;
  const p = await whereIs(fetchFn, req); if (!p.ok) return null; const today = localNow(p, nowMs).day, [A, B] = twoDays(text, today, datesIn(text)), daily = "daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max&wind_speed_unit=kmh", age = (d) => (Date.parse(today) - Date.parse(d)) / 864e5; if ([A, B].some((x) => age(x.d) < -15)) return null;
  const read = async (x) => { const r = await getJson(fetchFn, age(x.d) > 85 ? `https://archive-api.open-meteo.com/v1/archive?latitude=${p.lat}&longitude=${p.lon}&start_date=${x.d}&end_date=${x.d}&timezone=${encodeURIComponent(p.timezone || "auto")}&models=era5&${daily}` : forecastUrl(p, `${daily}&start_date=${x.d}&end_date=${x.d}`), 25000), d = r.ok && r.json.daily; return whole(d, 0) ? { max: d.temperature_2m_max[0], min: d.temperature_2m_min[0], mm: d.precipitation_sum[0], wind: d.wind_speed_10m_max[0] } : null; };
  const [a, b] = await Promise.all([read(A), read(B)]); if (!a || !b) { const x = a ? B : A; return { status: "error", location: p.name, date: x.d, temp_max_c: null, confidence: 0, version: VERSION, plain: true, answer: `Not answered: the weather for ${p.name} on ${x.d} could not be read just now, so the two days cannot be compared. No figure is given rather than a guess.`, latency_ms: Date.now() - t0 }; }
  return { status: "ok", location: p.name, date: `${A.d}; ${B.d}`, temp_max_c: r1(a.max), temp_min_c: r1(a.min), first_day: { date: A.d, ...a }, second_day: { date: B.d, ...b }, source: "Open-Meteo daily figures", source_url: "https://open-meteo.com/en/docs", confidence: 0.85, version: VERSION, plain: true, answer: sayDays(text, p.name, A, B, a, b, today), latency_ms: Date.now() - t0 };
}
const forecastUrl = (p, q) => `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&timezone=${encodeURIComponent(p.timezone || "auto")}&${q}`;

// ---------- current temperature ----------
export async function current(fetchFn, req, nowMs = Date.now()) {
  const t0 = Date.now(), two = (await dayPair(fetchFn, req, nowMs, t0)) || (await both(fetchFn, req, nowMs, current, "temperature_c", "now"));
  if (two) return two;
  const p = await whereIs(fetchFn, req);
  if (!p.ok) return { status: p.down ? "error" : "not_found", location: req.location || null, temperature_c: null, confidence: 0, answer: `Not answered: ${p.reason}. No temperature is given rather than a guess.`, latency_ms: Date.now() - t0, version: VERSION };
  const r = await getJson(fetchFn, forecastUrl(p, "current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&wind_speed_unit=kmh"));
  if (!r.ok || !Number.isFinite(r.json.current?.temperature_2m)) return { status: "error", location: p.name, temperature_c: null, confidence: 0, answer: `Not answered: the weather service did not answer for ${p.name} (HTTP ${r.status || r.error}). No temperature is given rather than a guess.`, latency_ms: Date.now() - t0, version: VERSION };
  const c = r.json.current;
  const tz = r.json.timezone_abbreviation || r.json.timezone || "UTC";
  const out = {
    status: "ok", location: p.name, latitude: r1(p.lat), longitude: r1(p.lon), temperature_c: r1(c.temperature_2m),
    feels_like_c: r1(c.apparent_temperature), humidity_pct: c.relative_humidity_2m ?? null, wind_kmh: r1(c.wind_speed_10m), condition: condition(c.weather_code),
    observed_at_local: c.time, timezone: r.json.timezone, source: "Open-Meteo current conditions (best-match national weather-service models, 15-minute step)",
    source_url: `https://open-meteo.com/en/docs#latitude=${p.lat}&longitude=${p.lon}`, confidence: 0.9, version: VERSION,
  };
  out.time_zone_short = tz;
  out.answer = sayNow(asked(req), p.name, { temp: out.temperature_c, feels: out.feels_like_c, hum: out.humidity_pct, wind: out.wind_kmh, code: c.weather_code, cond: out.condition, time: String(c.time).slice(11, 16) });
  out.plain = true;
  out.latency_ms = Date.now() - t0;
  return out;
}

// hours ahead named in a question; 24 when none is
function windowIn(text) {
  const s = String(text || ""), W = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10 }, m = s.match(/\b(\d{1,3}|two|three|four|five|six|seven|ten)[ -]?(hours?|hrs?|h|days?)\b/i);
  if (m) return (W[m[1].toLowerCase()] || +m[1]) * (/^d/i.test(m[2]) ? 24 : 1);
  return /\b(this|next|coming) week\b/i.test(s) ? 168 : /\btomorrow\b/i.test(s) ? 48 : 24;
}

// ---------- forecast for the next N hours ----------
export async function forecast(fetchFn, req, nowMs = Date.now()) {
  const t0 = Date.now(), two = (await dayPair(fetchFn, req, nowMs, t0)) || (await both(fetchFn, req, nowMs, forecast, "temp_max_c", "next"));
  if (two) return two;
  const p = await whereIs(fetchFn, req);
  const given = req.window_hours || req.hours, now = p.ok ? localNow(p, nowMs) : null, dy = p.ok && !given ? whichDays(asked(req), now, datesIn(asked(req))) : null;
  let hours = parseInt(req.window_hours || req.hours || windowIn(req.query || req.q), 10);
  const pickDay = /\b(which|what) (is the |will be the )?(\w+ )?day\b|\b(best|driest|warmest|hottest|coldest|wettest|windiest|calmest) day\b/i.test(asked(req)) && !given;
  if (!Number.isFinite(hours) || hours < 1) hours = 24; if (pickDay && hours < 48) hours = 168;
  hours = Math.min(240, hours);
  if (!p.ok) return { status: p.down ? "error" : "not_found", location: req.location || null, temp_max_c: null, confidence: 0, answer: `Not answered: ${p.reason}. No forecast is given rather than a guess.`, latency_ms: Date.now() - t0, version: VERSION };
  const td = new Date(nowMs).toISOString().slice(0, 10), far = !given && datesIn(asked(req)).find((d) => (Date.parse(d) - Date.parse(td)) / 864e5 > 15);
  if (far) return { status: "not_found", location: p.name, temp_max_c: null, confidence: 0.8, plain: true, answer: `No forecast exists yet for ${p.name} on ${far}: forecasts reach only 16 days ahead. Ask again closer to the day.`, latency_ms: Date.now() - t0, version: VERSION };
  const r = await getJson(fetchFn, forecastUrl(p, `hourly=temperature_2m,precipitation_probability,precipitation,snowfall,weather_code,wind_speed_10m,wind_gusts_10m&${dy ? `start_date=${dy.from}&end_date=${dy.to}` : `forecast_hours=${hours}`}&wind_speed_unit=kmh`));
  let h = r.ok && r.json.hourly;
  if (h && h.time) { // an hour with an empty cell is left out, and a forecast mostly made of them is not given
    const good = h.time.map((_, i) => i).filter((i) => ["temperature_2m", "precipitation", "weather_code", "wind_speed_10m"].every((k) => Number.isFinite(h[k]?.[i])));
    if (good.length < h.time.length * 0.75) h = null; else if (good.length < h.time.length) for (const k of Object.keys(h)) h[k] = good.map((i) => h[k][i]);
  }
  if (h && h.time && dy && (dy.night || dy.today)) { // tonight is 18:00 to 08:00; today is what is left of it
    const lo = dy.night ? `${dy.from}T${String(Math.max(18, now.hour)).padStart(2, "0")}` : `${dy.from}T${String(now.hour).padStart(2, "0")}`, hi = dy.night ? `${dy.to}T08` : `${dy.to}T23`, keep = h.time.map((t, i) => (t.slice(0, 13) >= lo && t.slice(0, 13) <= hi ? i : -1)).filter((i) => i >= 0);
    if (keep.length) for (const k of Object.keys(h)) h[k] = keep.map((i) => h[k][i]);
  }
  if (h && h.time && dy) hours = h.time.length;
  if (pickDay && h?.time?.length) { // the days set against each other, 06:00 to 21:00 when people are out
    const G = new Map(); h.time.forEach((t, i) => { const d = t.slice(0, 10), H = +t.slice(11, 13), x = G.get(d) || { d, n: 0, max: -99, min: 99, mm: 0, prob: null, wind: 0 }; G.set(d, x); if (H < 6 || H > 21 || h.temperature_2m[i] == null) return; x.n++; x.max = Math.max(x.max, h.temperature_2m[i]); x.min = Math.min(x.min, h.temperature_2m[i]); x.mm += h.precipitation?.[i] || 0; if (h.precipitation_probability?.[i] != null) x.prob = Math.max(x.prob ?? 0, h.precipitation_probability[i]); x.wind = Math.max(x.wind, h.wind_speed_10m?.[i] || 0); });
    const D = [...G.values()].filter((x) => x.n >= 10); if (D.length > 1) return { status: "ok", location: p.name, when: `${D[0].d} to ${D.at(-1).d}, 06:00 to 21:00 each day`, days: D.map(({ n, ...x }) => ({ ...x, mm: r1(x.mm) })), temp_max_c: r1(Math.max(...D.map((x) => x.max))), temp_min_c: r1(Math.min(...D.map((x) => x.min))), source: "Open-Meteo forecast (best-match national weather-service models, hourly)", source_url: "https://open-meteo.com/en/docs", confidence: 0.75, version: VERSION, plain: true, answer: whichDay(asked(req), p.name, D), latency_ms: Date.now() - t0 };
  }
  if (!h || !h.time || !h.time.length) return { status: "error", location: p.name, temp_max_c: null, confidence: 0, answer: `Not answered: the weather service did not answer for ${p.name} (HTTP ${r.status || r.error}).`, latency_ms: Date.now() - t0, version: VERSION };
  const t = h.temperature_2m.filter((x) => x != null), pp = (h.precipitation_probability || []).filter((x) => x != null);
  const rain = (h.precipitation || []).reduce((a, x) => a + (x || 0), 0);
  // the condition that covers most hours, and the worst one if it is wet or stormy
  const counts = {};
  for (const c of h.weather_code) counts[c] = (counts[c] || 0) + 1;
  const main = +Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  const worst = Math.max(...h.weather_code);
  const cond = worst >= 51 && worst !== main ? `${condition(main)}, with ${condition(worst)} at times` : condition(main);
  const out = {
    status: "ok", location: p.name, when: `${h.time[0]} to ${h.time[h.time.length - 1]} local time (${r.json.timezone})${dy ? "" : `, next ${hours} h`}`,
    window_hours: hours, temp_max_c: r1(Math.max(...t)), temp_min_c: r1(Math.min(...t)), precipitation_probability_pct: pp.length ? Math.max(...pp) : null,
    precipitation_mm: r1(rain), condition: cond, wind_max_kmh: r1(Math.max(...(h.wind_speed_10m || [0]))),
    source: "Open-Meteo forecast (best-match national weather-service models, hourly)", source_url: `https://open-meteo.com/en/docs#latitude=${p.lat}&longitude=${p.lon}`,
    confidence: hours <= 72 ? 0.85 : 0.7, version: VERSION,
  };
  const top = (k) => r1(Math.max(0, ...(h[k] || []).filter((x) => x != null)));
  out.snowfall_cm = r1((h.snowfall || []).reduce((a, x) => a + (x || 0), 0)); out.wind_gust_kmh = top("wind_gusts_10m");
  out.answer = sayForecast(asked(req), p.name, dy ? dy.label : hours % 24 === 0 && hours > 24 ? `over the next ${hours / 24} days` : `over the next ${hours} hours`, { max: out.temp_max_c, min: out.temp_min_c, mm: out.precipitation_mm, prob: out.precipitation_probability_pct, snow: out.snowfall_cm, wind: out.wind_max_kmh, gust: out.wind_gust_kmh, cond, storm: worst >= 95 });
  out.plain = true;
  out.latency_ms = Date.now() - t0;
  return out;
}

// ---------- a month, a year or the last days, taken as a whole ----------
async function overSpan(fetchFn, req, p, span, nowMs, t0) {
  const base = { location: p.name, date: `${span.from} to ${span.to}`, version: VERSION, plain: true }, today = Date.parse(new Date(nowMs).toISOString().slice(0, 10)), age = (d) => Math.round((today - Date.parse(d)) / 864e5);
  if (span.future) return { ...base, status: "not_found", temp_max_c: null, confidence: 0.8, answer: `There is no record for ${p.name} ${span.label} yet: it is in the future.`, latency_ms: Date.now() - t0 };
  const daily = "daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max&wind_speed_unit=kmh", edge = new Date(today - 6 * 864e5).toISOString().slice(0, 10), recent = age(span.from) <= 85;
  const a = recent ? await getJson(fetchFn, forecastUrl(p, `${daily}&start_date=${span.from}&end_date=${span.to}`)) : await getJson(fetchFn, `https://archive-api.open-meteo.com/v1/archive?latitude=${p.lat}&longitude=${p.lon}&start_date=${span.from}&end_date=${span.to < edge ? span.to : edge}&timezone=${encodeURIComponent(p.timezone || "auto")}&models=era5&${daily}`, 25000);
  const d = a.ok && a.json.daily, rows = d?.time ? d.time.map((t, i) => ({ d: t, max: d.temperature_2m_max[i], min: d.temperature_2m_min[i], mm: d.precipitation_sum[i], wind: d.wind_speed_10m_max?.[i], ok: whole(d, i) })).filter((x) => x.ok) : [], unread = d?.time ? d.time.length - rows.length : 0;
  let through = "";
  if (rows.length && !recent && span.to > edge) { // the record ends about five days back; the days since come from the forecast service
    const b = await getJson(fetchFn, forecastUrl(p, `${daily}&start_date=${new Date(Date.parse(edge) + 864e5).toISOString().slice(0, 10)}&end_date=${span.to}`)), e = b.ok && b.json.daily;
    (e?.time || []).forEach((t, i) => { if (whole(e, i) && t > edge) rows.push({ d: t, max: e.temperature_2m_max[i], min: e.temperature_2m_min[i], mm: e.precipitation_sum[i], wind: e.wind_speed_10m_max[i], ok: true }); });
    if (rows.at(-1).d < span.to) through = ` Days after ${rows.at(-1).d} could not be read just now.`;
  }
  if (!rows.length) return { ...base, status: "error", temp_max_c: null, confidence: 0, answer: `Not answered: no weather record was read for ${p.name} ${span.label} (HTTP ${a.status || a.error}). No figures are given rather than a guess.`, latency_ms: Date.now() - t0 };
  return { ...base, date: `${rows[0].d} to ${rows.at(-1).d}`, status: "ok", temp_max_c: r1(Math.max(...rows.map((x) => x.max))), temp_min_c: r1(Math.min(...rows.map((x) => x.min))), precipitation_mm: r1(rows.reduce((s, x) => s + x.mm, 0)), days_read: rows.length, source: recent ? "Open-Meteo recent past days (weather-service model analysis)" : `ERA5 reanalysis (Open-Meteo archive)${rows.at(-1).d > edge ? ", the last days from Open-Meteo's weather-service analysis" : ""}`, source_url: "https://open-meteo.com/en/docs/historical-weather-api", confidence: 0.9, answer: saySpan(req.query, p.name, span.label, rows) + (unread ? ` The record holds no figures for ${unread} of the ${d.time.length} days.` : "") + through, latency_ms: Date.now() - t0 };
}

// ---------- what the weather was on a past day ----------
export async function verify(fetchFn, req, nowMs = Date.now()) {
  const t0 = Date.now(), two = (await dayPair(fetchFn, req, nowMs, t0)) || (await both(fetchFn, req, nowMs, verify, "temp_max_c", "past"));
  if (two) return two;
  const p = await whereIs(fetchFn, req);
  const span = p.ok && !req.date && !req.day && !datesIn(req.query).length ? spanIn(req.query, nowMs) : null;
  if (span) return overSpan(fetchFn, req, p, span, nowMs, t0);
  const per = parsePeriod(req.date || req.day || datesIn(req.query)[0] || (String(req.query || "").match(/\b(yesterday|\d+ days? ago|last (?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i) || ["yesterday"])[0], nowMs);
  const day = per.to; // a single day; for a range, its last day
  if (!p.ok) return { status: p.down ? "error" : "not_found", location: req.location || null, date: day, temp_max_c: null, confidence: 0, answer: `Not answered: ${p.reason}. No figures are given rather than a guess.`, latency_ms: Date.now() - t0, version: VERSION };
  const today = new Date(nowMs).toISOString().slice(0, 10);
  const far = datesIn(req.date || req.day || req.query)[0]; if (far && Date.parse(far) - Date.parse(today) > 15 * 864e5) return { status: "not_found", location: p.name, date: far, temp_max_c: null, confidence: 0.8, plain: true, answer: `${far} is in the future, so there is no record for ${p.name} yet, and forecasts reach only 16 days ahead.`, latency_ms: Date.now() - t0, version: VERSION };
  const ageDays = Math.round((Date.parse(today) - Date.parse(day)) / 864e5);
  const daily = "daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code,wind_speed_10m_max&wind_speed_unit=kmh";
  let r, source, src;
  if (ageDays > 6) {
    // ERA5 reanalysis: the measured-and-modelled record, published about five days after the day
    r = await getJson(fetchFn, `https://archive-api.open-meteo.com/v1/archive?latitude=${p.lat}&longitude=${p.lon}&start_date=${day}&end_date=${day}&timezone=${encodeURIComponent(p.timezone || "auto")}&models=era5&${daily}`, 25000);
    source = "ERA5 reanalysis (Open-Meteo archive)";
    src = "https://open-meteo.com/en/docs/historical-weather-api";
  } else {
    // the last days come from the forecast service's own past days, as the reanalysis is not out yet
    r = await getJson(fetchFn, forecastUrl(p, `${daily}&start_date=${day}&end_date=${day}`));
    source = ageDays >= 0 ? "Open-Meteo recent past days (weather-service model analysis; the ERA5 record follows about five days later)" : "Open-Meteo forecast (the date is in the future)";
    src = "https://open-meteo.com/en/docs";
  }
  const d = r.ok && r.json.daily;
  if (!whole(d, 0)) {
    return { status: "error", location: p.name, date: day, temp_max_c: null, confidence: 0, answer: `Not answered: no weather record was read for ${p.name} on ${day} (HTTP ${r.status || r.error}${r.reason ? `: ${r.reason}` : ""}). No figures are given rather than a guess.`, latency_ms: Date.now() - t0, version: VERSION };
  }
  const out = {
    status: "ok", location: p.name, date: d.time[0], temp_max_c: r1(d.temperature_2m_max[0]), temp_min_c: r1(d.temperature_2m_min[0]),
    precipitation_mm: r1(d.precipitation_sum[0]), condition: condition(d.weather_code[0]), wind_max_kmh: r1(d.wind_speed_10m_max && d.wind_speed_10m_max[0]),
    future: ageDays < 0, source, source_url: src, confidence: ageDays > 6 ? 0.9 : ageDays >= 0 ? 0.8 : 0.6, version: VERSION,
  };
  const seen = { max: out.temp_max_c, min: out.temp_min_c, mm: out.precipitation_mm, wind: out.wind_max_kmh, cond: out.condition };
  out.plain = true;
  out.answer = (ageDays < 0 ? `Not over yet, this is a forecast. ${p.name} on ${out.date}: high ${out.temp_max_c} °C, low ${out.temp_min_c} °C, ${out.precipitation_mm} mm of precipitation, ${out.condition}.` : sayPast(asked(req), p.name, out.date, seen)) +
    (per.assumed ? ` (No date could be read from "${req.date || ""}", so yesterday was used.)` : "");
  out.latency_ms = Date.now() - t0;
  return out;
}

// ---------- a forecast checked against the record ----------
// The question carries the forecast figures; the observations are read for its days, and the errors are worked out here.
export async function check(fetchFn, req, nowMs = Date.now()) {
  const c = readCheck(req.query || req.q);
  if (!c) return null;
  const t0 = Date.now();
  const p = await whereIs(fetchFn, req);
  if (!p.ok) return null;
  const ds = c.days ? c.days.map((x) => x.d).sort() : [c.d], from = ds[0], to = ds[ds.length - 1];
  const age = (d) => Math.round((Date.parse(new Date(nowMs).toISOString().slice(0, 10)) - Date.parse(d)) / 864e5);
  if (age(to) < 1) return null;
  const q = `daily=temperature_2m_max,temperature_2m_min,precipitation_sum&temperature_unit=${c.unit === "F" ? "fahrenheit" : "celsius"}`;
  const obs = {}, used = new Set();
  const take = (r, name) => { const d = r.ok && r.json.daily; if (!d) return; d.time.forEach((t, i) => { if (!obs[t] && [d.temperature_2m_max, d.temperature_2m_min, d.precipitation_sum].every((x) => Number.isFinite(x?.[i]))) { obs[t] = { high: d.temperature_2m_max[i], low: d.temperature_2m_min[i], rain: d.precipitation_sum[i] }; if (ds.includes(t)) used.add(name); } }); };
  const era = age(from) > 5 && (await getJson(fetchFn, `https://archive-api.open-meteo.com/v1/archive?latitude=${p.lat}&longitude=${p.lon}&start_date=${from}&end_date=${to}&timezone=${encodeURIComponent(p.timezone || "auto")}&models=era5&${q}`, 25000));
  // the record did not answer: the forecast service's own figures for those days are another data set, so nothing is scored against them
  if (era && !(era.ok && era.json.daily?.time)) return { status: "error", location: p.name, date: c.days ? `${from} to ${to}` : c.d, temp_max_c: null, confidence: 0, version: VERSION, answer: `Not answered: the weather record for ${p.name} could not be read just now (HTTP ${era.status || era.error}), so the forecast was not scored. No figure is given rather than a guess.`, latency_ms: Date.now() - t0 };
  if (era) take(era, "ERA5 reanalysis (Open-Meteo archive)");
  if (ds.some((d) => !obs[d]) && age(from) < 85) take(await getJson(fetchFn, forecastUrl(p, `${q}&start_date=${from}&end_date=${to}`)), "weather-service analysis (Open-Meteo, days too recent for ERA5)");
  const r = scoreCheck(c, obs);
  if (!r) return null;
  const one = obs[ds[0]], C = c.unit === "C" && !c.days;
  return {
    status: "ok", location: p.name, date: c.days ? `${from} to ${to}` : c.d, temp_max_c: C ? r1(one.high) : null, temp_min_c: C ? r1(one.low) : null, precipitation_mm: c.days ? null : r1(one.rain),
    answer: r.answer, verdict: r.verdict, note: [r.more, `Observations for ${p.name}: ${[...used].join(" and ")}; a gridded estimate, not a station reading. Errors are forecast minus observed.`].filter(Boolean).join(" "),
    comparison: r.fig, observed: Object.fromEntries(ds.map((d) => [d, obs[d]])), source: [...used].join(" and "), source_url: "https://open-meteo.com/en/docs/historical-weather-api", method: "record + arithmetic in code",
    confidence: 0.9, version: VERSION, latency_ms: Date.now() - t0,
  };
}
