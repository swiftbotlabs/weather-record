// Weather Record: current temperature, forecast windows and observed past days for any place, from Open-Meteo
// (national weather-service models for forecasts, ERA5 reanalysis for past days). Every answer is a 200.
import { parsePeriod } from "./period.js";

export const VERSION = "1.0.0";
const UA = "Swift Bot Labs weather-record/1.0";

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

async function getJson(fetchFn, url, timeoutMs = 15000) {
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
  if (!g.ok) return { ok: false, reason: `the place search did not answer (HTTP ${g.status || g.error})` };
  let res = g.json.results || [];
  if (hint && !cc) res = res.filter((x) => `${x.admin1 || ""} ${x.country || ""}`.toLowerCase().includes(hint)).concat(res);
  if (!res.length) return { ok: false, reason: `no place called "${s}" was found` };
  // the most populous match, unless the hint narrowed it
  const best = hint ? res[0] : [...res].sort((a, b) => (b.population || 0) - (a.population || 0))[0];
  const name = [best.name, best.admin1 && best.admin1 !== best.name ? best.admin1 : null, best.country].filter(Boolean).join(", ");
  return { ok: true, name, lat: best.latitude, lon: best.longitude, timezone: best.timezone || "auto", country_code: best.country_code, how: "Open-Meteo geocoding (GeoNames)" };
}

const forecastUrl = (p, q) => `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&timezone=${encodeURIComponent(p.timezone || "auto")}&${q}`;

// ---------- current temperature ----------
export async function current(fetchFn, req, nowMs = Date.now()) {
  const t0 = Date.now();
  const p = await locate(fetchFn, req.location || req.city || req.place || req.query);
  if (!p.ok) return { status: "not_found", location: req.location || null, temperature_c: null, confidence: 0, answer: `Not answered: ${p.reason}. No temperature is given rather than a guess.`, latency_ms: Date.now() - t0, version: VERSION };
  const r = await getJson(fetchFn, forecastUrl(p, "current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&wind_speed_unit=kmh"));
  if (!r.ok || !r.json.current) return { status: "error", location: p.name, temperature_c: null, confidence: 0, answer: `Not answered: the weather service did not answer for ${p.name} (HTTP ${r.status || r.error}). No temperature is given rather than a guess.`, latency_ms: Date.now() - t0, version: VERSION };
  const c = r.json.current;
  const tz = r.json.timezone_abbreviation || r.json.timezone || "UTC";
  const out = {
    status: "ok", location: p.name, latitude: r1(p.lat), longitude: r1(p.lon), temperature_c: r1(c.temperature_2m),
    feels_like_c: r1(c.apparent_temperature), humidity_pct: c.relative_humidity_2m ?? null, wind_kmh: r1(c.wind_speed_10m), condition: condition(c.weather_code),
    observed_at_local: c.time, timezone: r.json.timezone, source: "Open-Meteo current conditions (best-match national weather-service models, 15-minute step)",
    source_url: `https://open-meteo.com/en/docs#latitude=${p.lat}&longitude=${p.lon}`, confidence: 0.9, version: VERSION,
  };
  out.answer = `It is ${out.temperature_c} °C in ${p.name} now (${c.time} ${tz}), ${out.condition}, feels like ${out.feels_like_c} °C, humidity ${out.humidity_pct}%, wind ${out.wind_kmh} km/h. Source: Open-Meteo current conditions.`;
  out.latency_ms = Date.now() - t0;
  return out;
}

// ---------- forecast for the next N hours ----------
export async function forecast(fetchFn, req, nowMs = Date.now()) {
  const t0 = Date.now();
  const p = await locate(fetchFn, req.location || req.city || req.place || req.query);
  let hours = parseInt(req.window_hours || req.hours || "24", 10);
  if (!Number.isFinite(hours) || hours < 1) hours = 24;
  hours = Math.min(240, hours);
  if (!p.ok) return { status: "not_found", location: req.location || null, temp_max_c: null, confidence: 0, answer: `Not answered: ${p.reason}. No forecast is given rather than a guess.`, latency_ms: Date.now() - t0, version: VERSION };
  const r = await getJson(fetchFn, forecastUrl(p, `hourly=temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m&forecast_hours=${hours}&wind_speed_unit=kmh`));
  const h = r.ok && r.json.hourly;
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
    status: "ok", location: p.name, when: `${h.time[0]} to ${h.time[h.time.length - 1]} local time (${r.json.timezone}), next ${hours} h`,
    window_hours: hours, temp_max_c: r1(Math.max(...t)), temp_min_c: r1(Math.min(...t)), precipitation_probability_pct: pp.length ? Math.max(...pp) : null,
    precipitation_mm: r1(rain), condition: cond, wind_max_kmh: r1(Math.max(...(h.wind_speed_10m || [0]))),
    source: "Open-Meteo forecast (best-match national weather-service models, hourly)", source_url: `https://open-meteo.com/en/docs#latitude=${p.lat}&longitude=${p.lon}`,
    confidence: hours <= 72 ? 0.85 : 0.7, version: VERSION,
  };
  out.answer = `Forecast for ${p.name}, next ${hours} hours (${out.when.split(" local")[0]}): high ${out.temp_max_c} °C, low ${out.temp_min_c} °C, ${cond}, chance of precipitation up to ${out.precipitation_probability_pct}% (about ${out.precipitation_mm} mm in total), wind up to ${out.wind_max_kmh} km/h. Source: Open-Meteo forecast models.`;
  out.latency_ms = Date.now() - t0;
  return out;
}

// ---------- what the weather was on a past day ----------
export async function verify(fetchFn, req, nowMs = Date.now()) {
  const t0 = Date.now();
  const p = await locate(fetchFn, req.location || req.city || req.place || req.query);
  const per = parsePeriod(req.date || req.day || "yesterday", nowMs);
  const day = per.to; // a single day; for a range, its last day
  if (!p.ok) return { status: "not_found", location: req.location || null, date: day, temp_max_c: null, confidence: 0, answer: `Not answered: ${p.reason}. No figures are given rather than a guess.`, latency_ms: Date.now() - t0, version: VERSION };
  const today = new Date(nowMs).toISOString().slice(0, 10);
  const ageDays = Math.round((Date.parse(today) - Date.parse(day)) / 864e5);
  const daily = "daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code,wind_speed_10m_max&wind_speed_unit=kmh";
  let r, source, src;
  if (ageDays > 6) {
    // ERA5 reanalysis: the measured-and-modelled record, published about five days after the day
    r = await getJson(fetchFn, `https://archive-api.open-meteo.com/v1/archive?latitude=${p.lat}&longitude=${p.lon}&start_date=${day}&end_date=${day}&timezone=${encodeURIComponent(p.timezone || "auto")}&${daily}`, 25000);
    source = "Open-Meteo historical weather (ERA5 / ERA5-Land reanalysis, ECMWF Copernicus)";
    src = "https://open-meteo.com/en/docs/historical-weather-api";
  } else {
    // the last days come from the forecast service's own past days, as the reanalysis is not out yet
    r = await getJson(fetchFn, forecastUrl(p, `${daily}&start_date=${day}&end_date=${day}`));
    source = ageDays >= 0 ? "Open-Meteo recent past days (weather-service model analysis; the ERA5 record follows about five days later)" : "Open-Meteo forecast (the date is in the future)";
    src = "https://open-meteo.com/en/docs";
  }
  const d = r.ok && r.json.daily;
  if (!d || !d.time || !d.time.length || d.temperature_2m_max[0] == null) {
    return { status: "error", location: p.name, date: day, temp_max_c: null, confidence: 0, answer: `Not answered: no weather record for ${p.name} on ${day} (HTTP ${r.status || r.error}${r.reason ? `: ${r.reason}` : ""}). No figures are given rather than a guess.`, latency_ms: Date.now() - t0, version: VERSION };
  }
  const out = {
    status: "ok", location: p.name, date: d.time[0], temp_max_c: r1(d.temperature_2m_max[0]), temp_min_c: r1(d.temperature_2m_min[0]),
    precipitation_mm: r1(d.precipitation_sum[0]), condition: condition(d.weather_code[0]), wind_max_kmh: r1(d.wind_speed_10m_max && d.wind_speed_10m_max[0]),
    future: ageDays < 0, source, source_url: src, confidence: ageDays > 6 ? 0.9 : ageDays >= 0 ? 0.8 : 0.6, version: VERSION,
  };
  const verb = ageDays < 0 ? "is forecast to be" : "was";
  out.answer = `${p.name} on ${out.date} ${verb}: high ${out.temp_max_c} °C, low ${out.temp_min_c} °C, ${out.precipitation_mm} mm of precipitation, ${out.condition}, wind up to ${out.wind_max_kmh} km/h. Source: ${source}.` +
    (per.assumed ? ` (No date could be read from "${req.date || ""}", so yesterday was used.)` : "");
  out.latency_ms = Date.now() - t0;
  return out;
}
