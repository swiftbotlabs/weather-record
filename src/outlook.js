// Forecast questions with something extra: a pasted table or field list, a stretch of hours, a day already past,
// and several figures asked for at once. No model: everything is read from the words of the question.
import { dayName, deg } from "./plain.js";
const r1 = (x) => Math.round(x * 10) / 10 + 0, plus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10), pad = (n) => String(n).padStart(2, "0");
const nice = (d) => `${dayName(d)} ${d.slice(0, 4)}`;
const KEY = [["t", /^(?:temp|temperature|t2m|t_c)/i], ["g", /gust/i], ["w", /wind|^ws/i], ["p", /prob|^pop/i], ["r", /precip|rain|^mm/i]];
// "hour_utc temp_c precip_mm wind_kmh gust_kmh 12-06 01:00 0.7 0.00 3.5 6.5 …": the totals of the hours meant
export function givenTable(q, place) {
  const s = String(q).replace(/[|,;]\s*/g, " ").replace(/\s+/g, " "), h = s.match(/\b(?:hour|time|valid|date)\w*((?: [a-z][a-z0-9_]*){2,8}) (?=(?:\d{4}-)?\d\d-\d\d[ T]\d\d:\d\d )/i); if (!h) return null;
  const cols = h[1].trim().split(" ").map((c) => KEY.find(([, re]) => re.test(c))?.[0] || null), rows = [...s.slice(h.index + h[0].length).matchAll(new RegExp(`((?:\\d{4}-)?\\d\\d-\\d\\d)[ T](\\d\\d:\\d\\d)((?: -?\\d+(?:\\.\\d+)?){${cols.length}})(?= |$)`, "g"))].map((m) => { const v = m[3].trim().split(" ").map(Number), o = { at: `${m[1].slice(-5)} ${m[2]}` }; cols.forEach((c, i) => { if (c && !(c in o)) o[c] = v[i]; }); return o; });
  if (rows.length < 3 || !cols.includes("t")) return null;
  const w = s.slice(0, h.index).match(/(\d\d-\d\d \d\d:\d\d) to (\d\d-\d\d \d\d:\d\d)/), R = w ? rows.filter((r) => r.at >= w[1] && r.at <= w[2]) : rows, U = R.length >= 3 ? R : rows, by = (k, f) => U.reduce((a, b) => (f(b[k], a[k]) ? b : a)), hi = by("t", (x, y) => x > y), lo = by("t", (x, y) => x < y), has = (k) => cols.includes(k), sum = has("r") ? r1(U.reduce((a, r) => a + r.r, 0) * 1) : null, sum2 = has("r") ? Math.round(U.reduce((a, r) => a + r.r, 0) * 100) / 100 : null, g = has("g") ? by("g", (x, y) => x > y) : null, wd = has("w") ? by("w", (x, y) => x > y) : null, at = (r) => r.at.slice(-5);
  const wantW = wd && (/\bwinds?\b/i.test(s.slice(0, h.index).replace(/wind gusts?/gi, "")) || !g), T = (x) => deg(x, s.slice(0, h.index).replace(/temp_c/g, ""));
  return { answer: `${place ? `${place}: t` : "T"}emperature ${T(lo.t)} to ${T(hi.t)} (low at ${at(lo)}, high at ${at(hi)})${sum2 != null ? `, ${sum2 === 0 ? "no precipitation (0 mm)" : `${sum2} mm of precipitation in all`}` : ""}${g ? `, strongest gust ${g.g} km/h at ${at(g)}` : ""}${wantW ? `, wind up to ${wd.w} km/h` : ""}. Times are UTC; the figures are those of the table for ${U[0].at} to ${U.at(-1).at}.`, max: hi.t, min: lo.t, mm: sum, gust: g?.g ?? null, wind: wd?.w ?? null, hours: U.length };
}
// "`temperature_2m_max: 24.2°C`, `precipitation_sum: 14 mm`": the same in words
export function givenFields(q, place) {
  const s = String(q).replace(/[`"'*]/g, ""), g = (re) => { const m = s.match(new RegExp(`\\b(?:${re})\\b\\s*(?:\\([^)]*\\))?\\s*[:=]\\s*\\[?(-?\\d+(?:\\.\\d+)?)`, "i")); return m ? +m[1] : null; };
  const x = { max: g("temperature_2m_max|temp_max(?:_c)?|tmax(?:_c)?"), min: g("temperature_2m_min|temp_min(?:_c)?|tmin(?:_c)?"), prob: g("precipitation_probability(?:_max)?|pop|rain_probability"), mm: g("precipitation_sum|precipitation|rain_sum|precip_mm"), wind: g("wind_?speed_10m(?:_max)?|wind_kmh"), gust: g("wind_?gusts_10m(?:_max)?|gust_kmh") };
  if (Object.values(x).filter((v) => v != null).length < 2) return null; const F = /°\s*F\b/.test(s), u = F ? "°F" : "°C", wet = x.prob != null || x.mm != null, likely = (x.prob ?? 0) >= 50 || (x.prob == null && (x.mm ?? 0) >= 1), day = s.match(/\b(tomorrow|today|tonight)\b/i)?.[1]?.toLowerCase();
  return { ...x, answer: `${[place, day].filter(Boolean).join(" ") || "In short"}: ${[x.max != null && `high ${x.max} ${u}`, x.min != null && `low ${x.min} ${u}`, wet && `rain ${likely ? "likely" : (x.prob ?? 0) >= 20 ? "possible" : "unlikely"}${x.prob != null || x.mm != null ? ` (${[x.prob != null && `${x.prob}% chance`, x.mm != null && `about ${x.mm} mm`].filter(Boolean).join(", ")})` : ""}`, x.wind != null && `wind up to ${x.wind} km/h`, x.gust != null && `gusts to ${x.gust} km/h`].filter(Boolean).join(", ")}.${/\b(umbrella|should|need|advice|bring|wear)\b/i.test(s) && wet ? (likely ? " Take an umbrella." : " No umbrella needed.") : ""}` };
}
export function convert(q) { const m = String(q).replace(/[`*]/g, "").match(/(-?\d+(?:\.\d+)?)\s*(?:°\s*|degrees? )?(C|F|celsius|fahrenheit)\b/i); if (!m || !/\bconvert\b|\b(?:in|to|as) (?:°\s*)?(?:fahrenheit|celsius|°?[CF])\b\s*\??$/i.test(q) || !/\bconvert\b/i.test(q)) return null; const f = /^f/i.test(m[2]), v = +m[1]; return f ? `${v} °F is ${r1((v - 32) / 1.8)} °C.` : `${v} °C is ${r1(v * 1.8 + 32)} °F.`; }

const MON = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
// every day named, with or without a year, in order
function daysIn(s, today) {
  const L = []; let m; const add = (d, i) => { if (!Number.isNaN(Date.parse(d)) && !L.some((x) => x.d === d)) L.push({ d, i }); }, near = (mo, da) => { const y = +today.slice(0, 4), c = [y - 1, y, y + 1].map((z) => `${z}-${pad(mo)}-${pad(da)}`).filter((d) => !Number.isNaN(Date.parse(d))); return c.sort((a, b) => Math.abs(Date.parse(a) - Date.parse(today)) - Math.abs(Date.parse(b) - Date.parse(today)))[0]; };
  for (m of s.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)/g)) add(m[0], m.index);
  for (m of s.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)? (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?(?: (20\d\d))?\b/gi)) { const k = MON.indexOf(m[2].toLowerCase()) + 1; add(m[3] ? `${m[3]}-${pad(k)}-${pad(m[1])}` : near(k, +m[1]), m.index); }
  for (m of s.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?\b(?:,? (20\d\d))?/gi)) { const k = MON.indexOf(m[1].toLowerCase()) + 1; add(m[3] ? `${m[3]}-${pad(k)}-${pad(m[2])}` : near(k, +m[2]), m.index); }
  return L.sort((a, b) => a.i - b.i).map((x) => x.d);
}
const localOf = (ms, p) => { try { const z = p.timezone && p.timezone !== "auto" ? p.timezone : "UTC", g = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: z, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return `${g.year}-${g.month}-${g.day}T${g.hour}`; } catch { return new Date(ms).toISOString().slice(0, 13); } };
// the stretch of local hours a question means, when it is not simply a day or "the next N hours":
// { from, to, lo, hi, label, past } with lo and hi as "2026-12-25T08", or null
export function stretch(text, now, nowMs, p) {
  const s = String(text || "").replace(/\s+/g, " "), hrs = +(s.match(/\b(\d{1,3})[ -]?(?:hours?|hrs?|h)\b/i)?.[1] || 0), mk = (lo, hi, label, past) => ({ from: lo.slice(0, 10), to: hi.slice(0, 10), lo, hi, label, past });
  // a stated moment the forecast runs from: "reference time 2026-11-25 21:30 UTC", "from 2026-12-22T23:21Z"
  const ref = s.match(/\b(?:reference time|as asked at|asked at|as of|from|starting(?: at)?|issued? (?:at|time)?)\s*:?\s*(20\d\d-\d\d-\d\d)[T ](\d\d):(\d\d)(?::\d\d)?\s*(?:Z|UTC|GMT)/i);
  if (ref) { const ms = Date.parse(`${ref[1]}T${ref[2]}:${ref[3]}:00Z`); if (Math.abs(nowMs - ms) > 36e5 * 2 && nowMs - ms < 88 * 864e5 && ms - nowMs < 12 * 864e5) { const n = hrs || 24; return mk(localOf(ms, p), localOf(ms + (n - 1) * 36e5, p), `in the ${n} hours from ${nice(ref[1])}, ${ref[2]}:${ref[3]} UTC`, ms + n * 36e5 < nowMs); } if (Math.abs(nowMs - ms) <= 72e5) return null; }
  if (hrs && !/\b24 hours of\b/i.test(s)) return null;
  const D = daysIn(s.replace(/\((?:UTC, )?asked (?:on |at )?[^)]*\)/gi, ""), now.day), near = (d) => (Date.parse(now.day) - Date.parse(d)) / 864e5, ok = D.filter((d) => near(d) <= 88 && near(d) >= -15), wd = s.match(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i), dow = new Date(`${now.day}T00:00:00Z`).getUTCDay();
  const d0 = ok[0] || (/\bday after tomorrow\b/i.test(s) ? plus(now.day, 2) : /\btomorrow\b/i.test(s) ? plus(now.day, 1) : wd ? plus(now.day, ("sunday monday tuesday wednesday thursday friday saturday".split(" ").indexOf(wd[1].toLowerCase()) - dow + 7) % 7 || 7) : /\b(today|tonight|this (?:morning|afternoon|evening))\b/i.test(s) ? now.day : null); if (!d0) return null;
  const said = d0 === now.day && !ok.length ? "today" : d0 === plus(now.day, 1) && !ok.length ? "tomorrow" : "", on = (d) => (d === d0 && said ? `${said} (${dayName(d)})` : `on ${dayName(d)}`);
  // "8 AM tomorrow until 8 AM the day after", "18:00 to 06:00"
  const ck = [...s.matchAll(/(?<![\d-])(\d{1,2})(?::(\d\d))?\s*(am|pm)\b|(?<![\d-])([01]?\d|2[0-3]):(\d\d)(?!\d|:\d\d)/gi)].map((m) => (m[3] ? (+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0) : +m[4]));
  if (ck.length >= 2 && /\b(?:to|until|till|through|between|and)\b|[–-]/i.test(s)) { const [a, b] = ck, d1 = ok[1] && ok[1] > d0 ? ok[1] : /\b(?:the day after|next day|following day|day after that)\b/i.test(s) || b <= a ? plus(d0, 1) : d0, end = b === 0 ? `${plus(d1, -1)}T23` : `${d1}T${pad(b - 1)}`; return mk(`${d0}T${pad(a)}`, end < `${d0}T${pad(a)}` ? `${d1}T${pad(b)}` : end, `from ${dayName(d0)} ${pad(a)}:00 to ${dayName(d1)} ${pad(b)}:00`, end < `${now.day}T${pad(now.hour)}`); }
  const night = /\b(?:tonight|overnight|night)\b|\bevening\b[^.?]{0,40}\b(?:early|morning)\b/i.test(s), part = s.match(/\b(early morning|morning|afternoon|evening)\b/i)?.[1]?.toLowerCase();
  if (night && (ok.length || !/\btonight\b/i.test(s) || said !== "today")) return mk(`${d0}T18`, `${plus(d0, 1)}T07`, `in the night of ${dayName(d0)} (18:00 to 08:00)`, `${plus(d0, 1)}T07` < `${now.day}T${pad(now.hour)}`);
  if (part && !night && !/\bmidnight\b/.test(s)) { const [a, b] = { "early morning": [4, 8], morning: [6, 11], afternoon: [12, 17], evening: [18, 23] }[part]; return mk(`${d0}T${pad(a)}`, `${d0}T${pad(b)}`, `${on(d0)} in the ${part} (${pad(a)}:00 to ${pad(b + 1)}:00)`, `${d0}T${pad(b)}` < `${now.day}T${pad(now.hour)}`); }
  // whole days that are over: their figures are still on record
  if (ok.length && ok[0] < now.day) { const e = ok.at(-1) < ok[0] ? ok[0] : ok.at(-1); return mk(`${ok[0]}T00`, `${e}T23`, ok[0] === e ? `on ${nice(e)}` : `from ${dayName(ok[0])} to ${nice(e)}`, e < now.day); }
  return null;
}
// what a question asks for besides its first point
export const wants = (t) => ({ temp: /\b(temperatures?|highs?|lows?|max\w*|min\w*|how (?:hot|warm|cold)|celsius|°C|cold|warm|hot)\b/i.test(t), rain: /\b(rain\w*|precip\w*|wet|dry|umbrella|showers?)\b/i.test(t), wind: /\bwind\w*\b/i.test(t), gust: /\bgusts?\b/i.test(t), dir: /\bdirection\b/i.test(t), feels: /\bfeels?[- ]like\b|\bapparent\b/i.test(t), cond: /\bconditions?\b|\bsky\b|\bweather code\b/i.test(t), snow: /\bsnow\w*\b/i.test(t), hum: /\bhumid\w*\b/i.test(t) });
export const compass = (deg0) => ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"][Math.round((((deg0 % 360) + 360) % 360) / 45) % 8];
export function meanDirection(dirs, speeds) { let x = 0, y = 0; dirs.forEach((d, i) => { if (!Number.isFinite(d)) return; const w = Number.isFinite(speeds?.[i]) ? speeds[i] : 1; x += w * Math.sin((d * Math.PI) / 180); y += w * Math.cos((d * Math.PI) / 180); }); return Math.abs(x) + Math.abs(y) < 1e-9 ? null : ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360; }
