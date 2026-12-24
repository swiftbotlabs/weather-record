// Weather Record: current temperature, forecast windows and observed past days for any place, from Open-Meteo
// (national weather-service models for forecasts, ERA5 reanalysis for past days). Every answer is a 200.
import { parsePeriod } from "./period.js";
import { saySpan, spanIn } from "./range.js";
import { datesIn, placesIn, readCheck, scoreCheck } from "./check.js";
import { compass, convert, givenFields, givenTable, meanDirection, stretch, wants } from "./outlook.js";
import { longDay, readClaim, scoreClaim, validDays } from "./claim.js";
import { dayName, deg, localNow, sayForecast, sayNow, sayPast, sayDays, sayTwo, twoDays, twoPlaces, whichDay, whichDays } from "./plain.js";

import { asksHowGood, lastWeekend, usualMonth } from "./aim.js";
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

// one more try after a rate limit, a server error or a dropped connection; a source that is still silent after 3.5 seconds is asked a second time
// beside the first, and the first good reply counts. No read waits longer than 12 seconds.
export async function getJson(fetchFn, url, timeoutMs = 12000) {
  timeoutMs = Math.min(timeoutMs, 12000);
  const poor = (r) => r.status === 429 || r.status >= 500 || r.status === 0;
  const first = getOnce(fetchFn, url, timeoutMs); let timer;
  const early = await Promise.race([first, new Promise((k) => { timer = setTimeout(k, 3500, null); })]); clearTimeout(timer);
  if (!early) { const second = getOnce(fetchFn, url, timeoutMs - 3500); const r = await Promise.race([first, second]); return poor(r) ? Promise.all([first, second]).then((both) => both.find((x) => !poor(x)) || both[0]) : r; }
  if (!poor(early) || early.error === "timeout") return early;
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
    const r = await fetchFn(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: ctl.signal, ...(/geocoding-api/.test(url) ? { cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 86400, "300-599": 0 } } } : {}) }); // where a place lies does not change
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
  const text = String(req.query || req.q || ""), lb = text.match(/latitude\s*:?\s*(-?\d{1,2}\.\d+)[^\d-]{1,14}longitude\s*:?\s*(-?\d{1,3}\.\d+)/i), ll = lb ? null : text.match(/(?<![\d,.])(-?\d{1,2}\.\d+)\s*°?\s*([NS])?\s*,\s*(-?\d{1,3}\.\d+)\s*°?\s*([EW])?(?![\d,]\d?)/), names = placesIn(text);
  if (lb || ll) { // the stated point is read; a place named beside it lends its name when it lies there
    const at = await locate(fetchFn, lb ? `${lb[1]}, ${lb[2]}` : `${ll[2] === "S" ? -ll[1] : ll[1]}, ${ll[4] === "W" ? -ll[3] : ll[3]}`); if (!at.ok) return at;
    for (const n of names.slice(0, 4)) { const p = await locate(fetchFn, n); if (p.ok && Math.abs(p.lat - at.lat) < 1 && Math.abs(p.lon - at.lon) < 1.5) return { ...at, name: p.name, timezone: p.timezone, country_code: p.country_code }; if (p.down) break; }
    return at; }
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
  const read = async (x) => { const r = await getJson(fetchFn, age(x.d) > 2 ? archiveUrl(p, x.d, x.d, pureEra(text), daily) : forecastUrl(p, `${daily}&start_date=${x.d}&end_date=${x.d}`), 25000), d = r.ok && r.json.daily; return whole(d, 0) ? { max: d.temperature_2m_max[0], min: d.temperature_2m_min[0], mm: d.precipitation_sum[0], wind: d.wind_speed_10m_max[0] } : null; };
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
  if (/\b(?:timestamp|time ?stamp|source|observed at)\b/i.test(asked(req))) out.answer += ` Read for ${String(c.time).replace("T", " ")} ${tz}; source: Open-Meteo.`;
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

// "at noon", "at 3 pm", "around 18:00": the one hour a question names, or null
function oneClock(t) {
  if (/\b(?:utc|gmt|issued|asked|said|between|until|from \d|to \d)\b/i.test(t)) return null; const m = [...t.matchAll(/\b(?:at|around|about|by) (?:(noon|midday)|(midnight)|(\d{1,2})(?::\d\d)? ?(am|pm|a\.m|p\.m)\b|([01]?\d|2[0-3]):\d\d\b)/gi)]; if (m.length !== 1) return null;
  const x = m[0]; return x[1] ? 12 : x[2] ? 0 : x[3] ? (+x[3] % 12) + (/^p/i.test(x[4]) ? 12 : 0) : +x[5];
}
// "When is sunset in Oslo tomorrow?"
export async function sun(fetchFn, req, nowMs = Date.now()) {
  const t0 = Date.now(), text = asked(req), p = await whereIs(fetchFn, req); if (!p.ok) return { status: p.down ? "error" : "not_found", location: null, confidence: 0, version: VERSION, answer: `Not answered: ${p.reason}. No time is given rather than a guess.`, latency_ms: Date.now() - t0 };
  const now = localNow(p, nowMs), d = datesIn(text)[0] || (/\byesterday\b/i.test(text) ? new Date(Date.parse(now.day) - 864e5).toISOString().slice(0, 10) : whichDays(text, now, [])?.from) || now.day, q = `daily=sunrise,sunset,daylight_duration&start_date=${d}&end_date=${d}`, gap = (Date.parse(d) - Date.parse(now.day)) / 864e5;
  if (gap > 15) return { status: "not_found", location: p.name, confidence: 0.8, version: VERSION, plain: true, answer: `Sunrise and sunset for ${p.name} are read up to 16 days ahead; ${dayName(d)} ${d.slice(0, 4)} is further away.`, latency_ms: Date.now() - t0 };
  const r = await getJson(fetchFn, gap < -80 ? archiveUrl(p, d, d, false, q) : forecastUrl(p, q)), x = r.ok && r.json.daily, a = x?.sunrise?.[0], b = x?.sunset?.[0], s = x?.daylight_duration?.[0]; if (!a || !b || !Number.isFinite(s)) return { status: "error", location: p.name, confidence: 0, version: VERSION, answer: `Not answered: sunrise and sunset for ${p.name} could not be read just now. No time is given rather than a guess.`, latency_ms: Date.now() - t0 };
  const H = Math.floor(s / 3600), M = Math.round((s % 3600) / 60), len = s < 60 ? "the sun does not rise" : s > 86340 ? "the sun does not set" : `daylight lasts ${H} h ${M} min`, on = `${p.name} on ${dayName(d)} ${d.slice(0, 4)}`, base = { status: "ok", location: p.name, date: d, sunrise_local: a, sunset_local: b, daylight_hours: r1(s / 3600), source: "Open-Meteo", source_url: "https://open-meteo.com/en/docs", confidence: 0.95, version: VERSION, plain: true, latency_ms: Date.now() - t0 };
  if (s < 60 || s > 86340) return { ...base, answer: `In ${on}, ${len}.` };
  const set = /\b(?:sun ?set|sun (?:go|goes) down|get dark|dark)\b/i.test(text), rise = /\b(?:sun ?rise|sun (?:come|comes) up|get light|dawn)\b/i.test(text); return { ...base, answer: set && !rise ? `${b.slice(11, 16)} local time is sunset in ${on}; ${len}.` : rise && !set ? `${a.slice(11, 16)} local time is sunrise in ${on}; ${len}.` : `In ${on} the sun rises at ${a.slice(11, 16)} and sets at ${b.slice(11, 16)} local time; ${len}.` };
}

// ---------- forecast for the next N hours ----------
export async function forecast(fetchFn, req, nowMs = Date.now()) {
  const t0 = Date.now(), two = (await dayPair(fetchFn, req, nowMs, t0)) || (await both(fetchFn, req, nowMs, forecast, "temp_max_c", "next"));
  if (two) return two;
  const text = asked(req), toldAt = (placesIn(text.split(/\bIssued forecast snapshot\b|\bhour_utc\b/i)[0])[0] || "").replace(/^Open-Meteo\s*/, ""), told = !req.location && (givenTable(text, toldAt) || givenFields(text, toldAt) || (convert(text) && { answer: convert(text) }));
  if (told) return { status: "ok", location: placesIn(text)[0] || null, temp_max_c: told.max ?? null, temp_min_c: told.min ?? null, precipitation_mm: told.mm ?? null, wind_gust_kmh: told.gust ?? null, source: "the figures in the question", confidence: 0.95, version: VERSION, plain: true, answer: told.answer, latency_ms: Date.now() - t0 };
  if (!req.solo && /\b(?:right now|currently|current (?:sky|conditions?|weather|temperature))\b/i.test(text) && !/\b(?:forecast|tonight|tomorrow|next|outlook|later|coming|week|highs?|lows?|max\w*|min\w*)\b/i.test(text)) return current(fetchFn, req, nowMs); // the weather now, asked at the forecast's door
  const p = await whereIs(fetchFn, req);
  const given = req.window_hours || req.hours, now = p.ok ? localNow(p, nowMs) : null, win = p.ok && !given ? stretch(text, now, nowMs, p) : null, dy = win ? { from: win.from, to: win.to, label: win.label } : p.ok && !given ? whichDays(asked(req), now, datesIn(asked(req))) : null, W = wants(text);
  if (dy?.today && /\b(?:max\w*|min\w*|highs?|lows?|sum|total|daily|today's)\b/i.test(text)) dy.today = false; // the whole day's figures, not only what is left of it
  let hours = parseInt(req.window_hours || req.hours || windowIn(req.query || req.q), 10);
  const pickDay = /\b(which|what) (is the |will be the )?(\w+ )?day\b|\b(best|driest|warmest|hottest|coldest|wettest|windiest|calmest) day\b/i.test(asked(req)) && !given;
  if (!Number.isFinite(hours) || hours < 1) hours = 24; if (pickDay && hours < 48) hours = 168;
  hours = Math.min(240, hours);
  if (!p.ok) return { status: p.down ? "error" : "not_found", location: req.location || null, temp_max_c: null, confidence: 0, answer: `Not answered: ${p.reason}. No forecast is given rather than a guess.`, latency_ms: Date.now() - t0, version: VERSION };
  const td = new Date(nowMs).toISOString().slice(0, 10), far = !given && !win && datesIn(asked(req)).find((d) => (Date.parse(d) - Date.parse(td)) / 864e5 > 15);
  if (far) return { status: "not_found", location: p.name, temp_max_c: null, confidence: 0.8, plain: true, answer: `No forecast exists yet for ${p.name} on ${far}: forecasts reach only 16 days ahead. Ask again closer to the day.`, latency_ms: Date.now() - t0, version: VERSION };
  const r = await getJson(fetchFn, forecastUrl(p, `hourly=temperature_2m,precipitation_probability,precipitation,snowfall,weather_code,wind_speed_10m,wind_gusts_10m${W.dir ? ",wind_direction_10m" : ""}${W.feels ? ",apparent_temperature" : ""}${W.hum ? ",relative_humidity_2m" : ""}&${dy ? `start_date=${dy.from}&end_date=${dy.to}` : `forecast_hours=${hours}`}&wind_speed_unit=kmh`));
  let h = r.ok && r.json.hourly;
  if (h && h.time) { // an hour with an empty cell is left out, and a forecast mostly made of them is not given
    const good = h.time.map((_, i) => i).filter((i) => ["temperature_2m", "precipitation", "weather_code", "wind_speed_10m"].every((k) => Number.isFinite(h[k]?.[i])));
    if (good.length < h.time.length * 0.75) h = null; else if (good.length < h.time.length) for (const k of Object.keys(h)) h[k] = good.map((i) => h[k][i]);
  }
  if (h && h.time && win) { const keep = h.time.map((t, i) => (t.slice(0, 13) >= win.lo && t.slice(0, 13) <= win.hi ? i : -1)).filter((i) => i >= 0); if (keep.length) for (const k of Object.keys(h)) h[k] = keep.map((i) => h[k][i]); }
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
  const hr = !win && text.length < 160 ? oneClock(text) : null, at = hr == null ? -1 : h.time.findIndex((x) => +x.slice(11, 13) === hr && (!dy || x.slice(0, 10) === dy.from)); // "at noon tomorrow": that hour alone
  if (at >= 0) { const v = (k) => h[k]?.[at], pr = v("precipitation_probability"), d = h.time[at].slice(0, 10), T = r1(v("temperature_2m")), wet = v("precipitation") >= 0.1, yn = /\b(?:will|is|does|should|can)\b[^?]*\b(?:rain\w*|umbrella|dry|snow\w*)\b/i.test(text), dry = /\bdry\b/i.test(text), rainy = pr >= 50 || wet;
    return { status: "ok", location: p.name, when: `${h.time[at]} local time (${r.json.timezone})`, temp_max_c: T, temp_min_c: T, temperature_c: T, precipitation_probability_pct: pr ?? null, precipitation_mm: r1(v("precipitation")), condition: condition(v("weather_code")), wind_max_kmh: r1(v("wind_speed_10m")), source: "Open-Meteo forecast (best-match national weather-service models, hourly)", source_url: "https://open-meteo.com/en/docs", confidence: 0.85, version: VERSION, plain: true, answer: `${yn ? (rainy !== dry ? "Yes, " : "No, ") + (rainy ? "rain is likely. " : "it should be dry. ") : ""}${p.name} on ${dayName(d)} at ${h.time[at].slice(11, 16)} local time: ${deg(T, text)}, ${condition(v("weather_code"))}, ${pr == null ? "" : `rain chance ${pr}%, `}wind ${r1(v("wind_speed_10m"))} km/h.`, latency_ms: Date.now() - t0 }; }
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
  { // the parts asked for that the sentence does not hold yet
    const A = out.answer, add = [], n = (k) => (h[k] || []).filter((x) => Number.isFinite(x));
    if (W.temp && !/ °[CF]/.test(A)) add.push(`high ${deg(out.temp_max_c, text)}, low ${deg(out.temp_min_c, text)}`); if (W.rain && !/ mm/.test(A)) add.push(`rain chance ${out.precipitation_probability_pct == null ? "not published" : `up to ${out.precipitation_probability_pct}%`}, about ${out.precipitation_mm} mm`);
    if (W.snow && !/snow/i.test(A)) add.push(out.snowfall_cm > 0 ? `about ${out.snowfall_cm} cm of snow` : "no snow"); else if (W.snow && out.snowfall_cm > 0 && !/ cm/.test(A)) add.push(`about ${out.snowfall_cm} cm of snow`);
    if (W.wind && !/km\/h/.test(A)) add.push(`wind up to ${out.wind_max_kmh} km/h`); if (W.gust && !/gusts/.test(A)) add.push(`gusts to ${out.wind_gust_kmh} km/h`);
    if (W.dir) { const d = meanDirection(h.wind_direction_10m || [], h.wind_speed_10m); if (d != null) { out.wind_direction_deg = Math.round(d); add.push(`wind mostly from the ${compass(d)} (${Math.round(d)}°)`); } }
    if (W.feels && n("apparent_temperature").length) { const a = n("apparent_temperature"); out.feels_like_min_c = r1(Math.min(...a)); out.feels_like_max_c = r1(Math.max(...a)); add.push(`feels like ${deg(out.feels_like_min_c, text)} to ${deg(out.feels_like_max_c, text)}`); }
    if (W.hum && n("relative_humidity_2m").length) add.push(`humidity ${Math.min(...n("relative_humidity_2m"))} to ${Math.max(...n("relative_humidity_2m"))}%`); if (W.cond && !A.includes(cond)) add.push(cond);
    if (/\bweather code\b/i.test(text)) add.push(`WMO weather code ${main}${worst !== main ? `, at worst ${worst}` : ""}`);
    if (add.length) out.answer = `${A} ${add.join(", ").replace(/^./, (c) => c.toUpperCase())}.`;
    if (/\b(?:time window|valid period|validity|issue time|timestamp|note the (?:time|window))\b/i.test(text)) out.answer += ` Window: ${h.time[0].replace("T", " ")} to ${h.time.at(-1).replace("T", " ")} local time.`;
    if (/\b(?:cite|source)\b/i.test(text)) out.answer += " Source: Open-Meteo, national weather-service models.";
    if (win?.past) { out.past = true; out.answer += " That time is over; these are the model's figures on record for it."; }
  }
  out.plain = true;
  out.latency_ms = Date.now() - t0;
  return out;
}

// the figures forecast one day ahead for a day, from the model runs of the day before; null when they cannot be read
async function dayAhead(fetchFn, p, d) {
  const x = await getJson(fetchFn, `https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&timezone=${encodeURIComponent(p.timezone || "auto")}&hourly=temperature_2m_previous_day1,precipitation_previous_day1&start_date=${d}&end_date=${d}`), h = x.ok && x.json.hourly, T = h?.temperature_2m_previous_day1, R = h?.precipitation_previous_day1;
  return T?.length === 24 && R?.length === 24 && [...T, ...R].every(Number.isFinite) ? { max: r1(Math.max(...T)), min: r1(Math.min(...T)), mm: r1(R.reduce((a, b) => a + b, 0)) } : null;
}
// ---------- what a month is usually like, from the same month of the last ten years ----------
async function usualOf(fetchFn, req, p, u, nowMs, t0) {
  const y1 = new Date(nowMs).getUTCFullYear() - 1, y0 = y1 - 9, key = `-${String(u.month).padStart(2, "0")}-`, name = new Date(Date.UTC(2020, u.month - 1, 1)).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" }), daily = "daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max&wind_speed_unit=kmh";
  const a = await getJson(fetchFn, archiveUrl(p, `${y0}-01-01`, `${y1}-12-31`, false, daily), 25000), d = a.ok && a.json.daily, rows = (d?.time || []).map((t, i) => ({ t, max: d.temperature_2m_max[i], min: d.temperature_2m_min[i], mm: d.precipitation_sum[i], ok: whole(d, i) })).filter((x) => x.ok && x.t.includes(key) && x.t.slice(4, 8) === key);
  const base = { location: p.name, version: VERSION, plain: true, source: "Open-Meteo weather archive (reanalysis)", source_url: "https://open-meteo.com/en/docs/historical-weather-api" };
  if (rows.length < 250) return { ...base, status: "error", temp_max_c: null, confidence: 0, answer: `Not answered: the record of past ${name}s for ${p.name} could not be read just now. No figures are given rather than a guess.`, latency_ms: Date.now() - t0 };
  const m = (k) => rows.reduce((s, x) => s + x[k], 0) / rows.length, hi = m("max"), lo = m("min"), mm = rows.reduce((s, x) => s + x.mm, 0) / 10, wet = rows.filter((x) => x.mm >= 1).length / 10, F = /fahrenheit|°\s?F\b/i.test(asked(req)), g = (c) => (F ? `${Math.round(c * 1.8 + 32)} °F` : `${r1(c)} °C`), usual = { average_high_c: r1(hi), average_low_c: r1(lo), average_temperature_c: r1((hi + lo) / 2), precipitation_mm: r1(mm), rain_days: r1(wet), years: `${y0} to ${y1}` };
  if (u.compare) { const now = await overSpan(fetchFn, { ...req, query: `average temperature ${u.compare.label}` }, p, u.compare, nowMs, t0), b = await overSpan(fetchFn, { ...req, query: "x" }, p, u.compare, nowMs, t0), v = +(now.answer?.match(/ was (-?\d+(?:\.\d+)?) °C/)?.[1] ?? NaN); if (now.status !== "ok" || !Number.isFinite(v)) return now; const wetQ = /\b(wet\w*|rain\w*|dr(?:y|ier)|precipitation)\b/i.test(asked(req)), df = r1(v - (hi + lo) / 2), dm = r1(b.precipitation_mm - mm), wq = /\b(cold\w*|cool\w*|dr(?:y|ier)|below)\b/i.test(asked(req)), up = wetQ ? dm > 0 : df > 0, near = wetQ ? Math.abs(dm) < mm * 0.1 : Math.abs(df) < 0.5;
    return { ...base, status: "ok", date: now.date, temp_max_c: now.temp_max_c, temp_min_c: now.temp_min_c, precipitation_mm: b.precipitation_mm, usual, confidence: 0.9, answer: `${near ? "About as usual" : up !== wq ? "Yes" : "No"}: ${wetQ ? `${b.precipitation_mm} mm fell in ${p.name} ${u.compare.label}, against ${r1(mm)} mm in an average ${name}` : `${p.name} ${u.compare.label} averaged ${g(v)}, against ${g((hi + lo) / 2)} in an average ${name}`} (${y0} to ${y1}).`, latency_ms: Date.now() - t0 }; }
  const t = asked(req), rain = /\b(rain\w*|wet|precipitation|dry)\b/i.test(t); return { ...base, status: "ok", date: `${name}, ${y0} to ${y1}`, temp_max_c: r1(hi), temp_min_c: r1(lo), precipitation_mm: r1(mm), usual, confidence: 0.9, answer: rain ? `${p.name} gets about ${n0(mm)} mm of precipitation in an average ${name}, on ${Math.round(wet)} days (${y0} to ${y1}).` : /\b(average|mean) (?:monthly |daily )?temperature\b/i.test(t) ? `The average temperature in ${p.name} in ${name} is ${g((hi + lo) / 2)}: average high ${g(hi)}, average low ${g(lo)} (${y0} to ${y1}).` : `In an average ${name}, ${p.name} has highs of ${g(hi)}, lows of ${g(lo)} and about ${n0(mm)} mm of precipitation on ${Math.round(wet)} days (${y0} to ${y1}).`, latency_ms: Date.now() - t0 };
}
const n0 = (x) => (x < 10 ? r1(x) : Math.round(x));
// ---------- a month, a year or the last days, taken as a whole ----------
async function overSpan(fetchFn, req, p, span, nowMs, t0) {
  const base = { location: p.name, date: `${span.from} to ${span.to}`, version: VERSION, plain: true }, today = Date.parse(new Date(nowMs).toISOString().slice(0, 10)), age = (d) => Math.round((today - Date.parse(d)) / 864e5);
  if (span.future) return { ...base, status: "not_found", temp_max_c: null, confidence: 0.8, answer: `There is no record for ${p.name} ${span.label} yet: it is in the future.`, latency_ms: Date.now() - t0 };
  const daily = "daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max" + (/\bsnow\w*\b/i.test(req.query || "") ? ",snowfall_sum" : "") + "&wind_speed_unit=kmh", edge = new Date(today - 2 * 864e5).toISOString().slice(0, 10), recent = age(span.from) <= 2;
  const a = recent ? await getJson(fetchFn, forecastUrl(p, `${daily}&start_date=${span.from}&end_date=${span.to}`)) : await getJson(fetchFn, archiveUrl(p, span.from, span.to < edge ? span.to : edge, pureEra(req.query || ""), daily), 25000);
  const d = a.ok && a.json.daily, rows = d?.time ? d.time.map((t, i) => ({ d: t, max: d.temperature_2m_max[i], min: d.temperature_2m_min[i], mm: d.precipitation_sum[i], wind: d.wind_speed_10m_max?.[i], snow: d.snowfall_sum?.[i], ok: whole(d, i) })).filter((x) => x.ok) : [], unread = d?.time ? d.time.length - rows.length : 0;
  let through = "";
  if (rows.length && !recent && span.to > edge) { // the record ends about two days back; the days since come from the forecast service
    const b = await getJson(fetchFn, forecastUrl(p, `${daily}&start_date=${new Date(Date.parse(edge) + 864e5).toISOString().slice(0, 10)}&end_date=${span.to}`)), e = b.ok && b.json.daily;
    (e?.time || []).forEach((t, i) => { if (whole(e, i) && t > edge) rows.push({ d: t, max: e.temperature_2m_max[i], min: e.temperature_2m_min[i], mm: e.precipitation_sum[i], wind: e.wind_speed_10m_max[i], snow: e.snowfall_sum?.[i], ok: true }); });
    if (rows.at(-1).d < span.to) through = ` Days after ${rows.at(-1).d} could not be read just now.`;
  }
  if (!rows.length) return { ...base, status: "error", temp_max_c: null, confidence: 0, answer: `Not answered: no weather record was read for ${p.name} ${span.label} (HTTP ${a.status || a.error}). No figures are given rather than a guess.`, latency_ms: Date.now() - t0 };
  return { ...base, date: `${rows[0].d} to ${rows.at(-1).d}`, status: "ok", temp_max_c: r1(Math.max(...rows.map((x) => x.max))), temp_min_c: r1(Math.min(...rows.map((x) => x.min))), precipitation_mm: r1(rows.reduce((s, x) => s + x.mm, 0)), days_read: rows.length, source: recent ? "Open-Meteo recent past days (weather-service model analysis)" : `${pureEra(req.query || "") ? "ERA5 reanalysis (Open-Meteo archive)" : "Open-Meteo weather archive (reanalysis)"}${rows.at(-1).d > edge ? ", the last days from Open-Meteo's weather-service analysis" : ""}`, source_url: "https://open-meteo.com/en/docs/historical-weather-api", confidence: 0.9, answer: saySpan(req.query, p.name, span.label, rows) + (unread ? ` The record holds no figures for ${unread} of the ${d.time.length} days.` : "") + through, latency_ms: Date.now() - t0 };
}

// ---------- what the weather was on a past day ----------
export async function verify(fetchFn, req, nowMs = Date.now()) {
  if (!req.date && !req.day && !datesIn(asked(req)).length && /\b(?:forecast|outlook)\b/i.test(asked(req)) && /\b(?:current|today|tonight|tomorrow|next|upcoming|coming|this week)\b/i.test(asked(req)) && !/\b(?:verif\w*|accura\w*|was|were|did|right|correct|yesterday|last)\b/i.test(asked(req))) return forecast(fetchFn, req, nowMs); // a plain request for a forecast
  const t0 = Date.now(), two = (await dayPair(fetchFn, req, nowMs, t0)) || (await both(fetchFn, req, nowMs, verify, "temp_max_c", "past"));
  if (two) return two;
  const p = await whereIs(fetchFn, req);
  const usual = p.ok && !req.date && !req.day && !datesIn(asked(req)).length ? usualMonth(asked(req), nowMs) : null; if (usual) return usualOf(fetchFn, req, p, usual, nowMs, t0);
  const span = p.ok && !req.date && !req.day && !datesIn(req.query).length ? lastWeekend(asked(req), nowMs) || spanIn(req.query, nowMs) : null;
  if (span) return overSpan(fetchFn, req, p, span, nowMs, t0);
  const per = parsePeriod(req.date || req.day || validDays(req.query)[0] || datesIn(req.query)[0] || (String(req.query || "").match(/\b(yesterday|\d+ days? ago|last (?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i) || ["yesterday"])[0], nowMs);
  const day = per.to; // a single day; for a range, its last day
  if (!p.ok) return { status: p.down ? "error" : "not_found", location: req.location || null, date: day, temp_max_c: null, confidence: 0, answer: `Not answered: ${p.reason}. No figures are given rather than a guess.`, latency_ms: Date.now() - t0, version: VERSION };
  const today = new Date(nowMs).toISOString().slice(0, 10);
  const far = datesIn(req.date || req.day || "")[0] || validDays(req.query)[0]; if (far && Date.parse(far) - Date.parse(today) > 15 * 864e5) return { status: "not_found", location: p.name, date: far, temp_max_c: null, confidence: 0.8, plain: true, answer: `${far} is in the future, so there is no record for ${p.name} yet, and forecasts reach only 16 days ahead.`, latency_ms: Date.now() - t0, version: VERSION };
  const ageDays = Math.round((Date.parse(today) - Date.parse(day)) / 864e5);
  const daily = "daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code,wind_speed_10m_max&wind_speed_unit=kmh";
  let r, source, src;
  if (ageDays >= 1) { // the reanalysis archive: the measured-and-modelled record
    const era = pureEra(req.query || ""); r = await getJson(fetchFn, archiveUrl(p, day, day, era, daily), 25000);
    source = era ? "ERA5 reanalysis (Open-Meteo archive)" : "Open-Meteo weather archive (reanalysis)";
    src = "https://open-meteo.com/en/docs/historical-weather-api";
  }
  if (ageDays < 1 || (ageDays <= 6 && !whole(r?.ok && r.json.daily, 0))) {
    // a day the archive does not have yet comes from the forecast service's own past days
    r = await getJson(fetchFn, forecastUrl(p, `${daily}&start_date=${day}&end_date=${day}`));
    source = ageDays >= 0 ? "Open-Meteo recent past days (weather-service analysis)" : "Open-Meteo forecast (the date is in the future)";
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
  if (ageDays >= 1 && out.date >= "2024-02-01" && asksHowGood(asked(req))) { const f = await dayAhead(fetchFn, p, out.date); if (f) { // no forecast was given in the question: the one made a day ahead is read and scored
    const e = r1(f.max - out.temp_max_c), g = r1(f.min - out.temp_min_c), wetF = f.mm >= 1, wetO = out.precipitation_mm >= 1, sg = (x) => `${x > 0 ? "+" : ""}${x} °C`, fine = Math.abs(e) <= 2 && Math.abs(g) <= 2 && wetF === wetO, bad = Math.abs(e) > 3 || Math.abs(g) > 3;
    return { ...out, plain: true, forecast_made_a_day_ahead: { temp_max_c: f.max, temp_min_c: f.min, precipitation_mm: f.mm }, errors: { high_c: e, low_c: g }, forecast_source: "Open-Meteo previous model runs, one day ahead", verdict: fine ? "Accurate" : bad ? "Inaccurate" : "Partly accurate", latency_ms: Date.now() - t0, answer: `${fine ? "Yes, it was accurate" : bad ? "No, it was off" : "Partly"}. Open-Meteo's forecast a day ahead for ${p.name} ${`on ${dayName(out.date)} ${out.date.slice(0, 4)}`} gave a high of ${f.max} °C, a low of ${f.min} °C and ${f.mm} mm of precipitation. The record shows ${out.temp_max_c} °C, ${out.temp_min_c} °C and ${out.precipitation_mm} mm: errors of ${sg(e)} for the high and ${sg(g)} for the low, and rain was ${wetF === wetO ? "called correctly" : wetF ? "forecast but did not come" : "missed"}.` }; } }
  const seen = { max: out.temp_max_c, min: out.temp_min_c, mm: out.precipitation_mm, wind: out.wind_max_kmh, cond: out.condition };
  out.plain = true;
  out.answer = (ageDays < 0 ? `Not over yet, this is a forecast. ${p.name} on ${out.date}: high ${out.temp_max_c} °C, low ${out.temp_min_c} °C, ${out.precipitation_mm} mm of precipitation, ${out.condition}.` : sayPast(asked(req), p.name, out.date, seen)) +
    (per.assumed ? ` (No date could be read from "${req.date || ""}", so yesterday was used.)` : "");
  out.latency_ms = Date.now() - t0;
  return out;
}

// ---------- which record is read for a past day ----------
const ARCHIVE = "https://archive-api.open-meteo.com/v1/archive";
// ERA5 alone when the question names it; else the archive's best match, which also has the last days
export const pureEra = (t) => /\bERA5\b/.test(t) && !/open-meteo (?:historical |weather )?archive|historical archive|public (?:open-meteo )?archive/i.test(String(t).replace(/single-run archive/gi, ""));
const archiveUrl = (p, from, to, era, q) => `${ARCHIVE}?latitude=${p.lat}&longitude=${p.lon}&start_date=${from}&end_date=${to}&timezone=${encodeURIComponent(p.timezone || "auto")}${era ? "&models=era5" : ""}&${q}`;
const NICE = (s) => String(s || "").toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\bIntl\b/, "International").replace(/\bAp\b/, "Airport");
// United States station reports for one day (NOAA's daily record through ACIS), in °C and mm; null when there is none
async function station(fetchFn, p, sid, d) {
  const ask = (path, o) => getJson(fetchFn, `https://data.rcc-acis.org/${path}?params=${encodeURIComponent(JSON.stringify(o))}`, 15000), val = (x) => (x === "T" ? 0 : x === "M" || x == null || x === "" ? null : Number.isFinite(parseFloat(x)) ? parseFloat(x) : null);
  const out = (name, id, a) => { const [h, l, r] = a.map(val), c = (f) => (f == null ? null : (f - 32) / 1.8); return h == null && l == null && r == null ? null : { name: NICE(name), id, high: c(h), low: c(l), rain: r == null ? null : r * 25.4 }; };
  if (sid) { const r = await ask("StnData", { sid, sdate: d, edate: d, elems: "maxt,mint,pcpn", meta: "name,sids" }), a = r.ok && r.json.data?.[0]; return a ? out(r.json.meta?.name, sid, a.slice(1)) : null; }
  if (p.country_code !== "US") return null;
  const r = await ask("MultiStnData", { bbox: `${p.lon - 0.45},${p.lat - 0.35},${p.lon + 0.45},${p.lat + 0.35}`, date: d, elems: "maxt,mint,pcpn", meta: "name,sids,ll" }), L = (r.ok && r.json.data) || [];
  const S = L.map((x) => ({ x, icao: x.meta.sids.map((s) => s.match(/^(K[A-Z]{3}) 5$/)?.[1]).find(Boolean), usw: x.meta.sids.map((s) => s.match(/^(USW\d{8}) 6$/)?.[1]).find(Boolean), far: Math.hypot(x.meta.ll[0] - p.lon, x.meta.ll[1] - p.lat) })).filter((s) => s.icao && s.usw && s.x.data.every((v) => v !== "M")).sort((a, b) => (/\bINT/i.test(b.x.meta.name) - /\bINT/i.test(a.x.meta.name)) || a.far - b.far)[0];
  return S ? out(S.x.meta.name, S.usw, S.x.data) : null;
}
// one day's figures in °C, mm and km/h, with the name of the record
async function dayRecord(fetchFn, p, d, text, c, nowMs) {
  if (c?.station) { const s = await station(fetchFn, p, c.sid, d); if (s) return { ...s, source: `NOAA daily station record, ${s.name} (${s.id})`, url: "https://www.ncei.noaa.gov/products/land-based-station/global-historical-climatology-network-daily" }; }
  const q = "daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max&wind_speed_unit=kmh", era = pureEra(text), read = (r) => { const x = r.ok && r.json.daily; return ["temperature_2m_max", "temperature_2m_min", "precipitation_sum"].every((k) => Number.isFinite(x?.[k]?.[0])) ? { high: x.temperature_2m_max[0], low: x.temperature_2m_min[0], rain: x.precipitation_sum[0], wind: x.wind_speed_10m_max?.[0], gust: x.wind_gusts_10m_max?.[0] } : null; };
  const a = await getJson(fetchFn, archiveUrl(p, d, d, era, q), 25000), o = read(a); if (o) return { ...o, source: era ? "ERA5 reanalysis (Open-Meteo archive)" : "Open-Meteo weather archive (reanalysis)", url: "https://open-meteo.com/en/docs/historical-weather-api" };
  if ((Date.parse(new Date(nowMs).toISOString().slice(0, 10)) - Date.parse(d)) / 864e5 > 6) return null; const b = read(await getJson(fetchFn, forecastUrl(p, `${q}&start_date=${d}&end_date=${d}`))); return b ? { ...b, source: "Open-Meteo recent past days (weather-service analysis)", url: "https://open-meteo.com/en/docs" } : null;
}
// ---------- a forecast checked against the record ----------
// The question carries the forecast figures; the observations are read for its days, and the errors are worked out here.
export async function check(fetchFn, req, nowMs = Date.now()) {
  const text = String(req.query || req.q || ""), c = readCheck(text), t0 = Date.now(), cl = c && ["days", "bias", "lead", "frost"].includes(c.kind) ? null : readClaim(text);
  if (!c && !cl) return null;
  const p = await whereIs(fetchFn, req);
  if (!p.ok && !cl?.obs) return null;
  if (cl && (Date.parse(new Date(nowMs).toISOString().slice(0, 10)) - Date.parse(cl.d)) / 864e5 >= 1) {
    const place = p.ok ? p.name : "the place named", want = cl.F.map((x) => x.k), told = cl.obs && want.every((k) => cl.obs.some((x) => x.k === k)), o = told ? { ...Object.fromEntries(cl.obs.map((x) => [x.k, x.b])), source: "the readings given in the question" } : p.ok ? await dayRecord(fetchFn, p, cl.d, text, cl, nowMs) : null;
    if (!o) return { status: "error", location: p.name, date: cl.d, temp_max_c: null, confidence: 0, version: VERSION, answer: `Not answered: the weather record for ${place} could not be read just now, so the forecast was not scored. No figure is given rather than a guess.`, latency_ms: Date.now() - t0 };
    const r = scoreClaim(cl, o, told ? place.split(",")[0] : place, cl.station && !told ? (/NOAA/.test(o.source) ? o.source : `${o.source}; no station report could be read`) : ""); if (r) {
      const more = !told && /\b(?:give|report|list|state|provide|what (?:was|were))\b[^.?]*\b(?:highs?|lows?|max\w*|min\w*|precip\w*|rain\w*)\b/i.test(text) && ["high", "low", "rain"].filter((k) => new RegExp(`\\b(?:give|report|list|state|provide|what (?:was|were))\\b[^.?]*\\b(?:${{ high: "highs?|max\\w*", low: "lows?|min\\w*", rain: "precip\\w*|rain\\w*" }[k]})\\b`, "i").test(text) && !want.includes(k) && Number.isFinite(o[k])), say = { high: () => `high ${r1(o.high)} °C`, low: () => `low ${r1(o.low)} °C`, rain: () => `precipitation ${r1(o.rain)} mm` };
      return { status: "ok", location: place, date: cl.d, temp_max_c: r1(o.high), temp_min_c: r1(o.low), precipitation_mm: r1(o.rain), answer: r.answer + (more?.length ? ` Also observed: ${more.map((k) => say[k]()).join(", ")}.` : ""), verdict: r.verdict, comparison: r.parts.map(({ txt, ...x }) => x), note: `Observations: ${o.source}. Errors are forecast minus observed, in °C, mm and km/h.`, source: o.source, source_url: o.url, method: "record + arithmetic in code", confidence: 0.9, version: VERSION, latency_ms: Date.now() - t0 }; }
  }
  if (!c || !p.ok) return null;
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
