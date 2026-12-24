// Days said in other ways than a full date: "last Friday", "three days ago", "Diwali 2025", "July 4th", "3 to 6 March 2025".
// Each is rewritten as year-month-day before the question is read, so that no question about a past day is answered with today's figures.
const MON = "January February March April May June July August September October November December".split(" "), WD = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");
const M = `(?:${MON.map((m) => (m.length > 3 ? `${m.slice(0, 3)}(?:${m.slice(3)}|t)?` : m)).join("|")})\\b\\.?`, D = "(\\d{1,2})(?:st|nd|rd|th)?\\b";
const mon = (s) => MON.findIndex((x) => x.slice(0, 3).toLowerCase() === s.slice(0, 3).toLowerCase()), pad = (n) => String(n).padStart(2, "0"), iso = (d) => d.toISOString().slice(0, 10), add = (d, n) => new Date(+d + n * 864e5);
const real = (y, m, d) => { const x = new Date(Date.UTC(y, m, d)); return x.getUTCMonth() === m && x.getUTCDate() === +d ? iso(x) : null; };
const nth = (y, m, wd, n) => { const a = new Date(Date.UTC(y, m, 1)).getUTCDay(); return iso(new Date(Date.UTC(y, m, 1 + ((wd - a + 7) % 7) + (n - 1) * 7))); };
const DIWALI = { 2017: "10-19", 2018: "11-07", 2019: "10-27", 2020: "11-14", 2021: "11-04", 2022: "10-24", 2023: "11-12", 2024: "10-31", 2025: "10-20", 2026: "11-08", 2027: "10-29" }, LUNAR = { 2018: "02-16", 2019: "02-05", 2020: "01-25", 2021: "02-12", 2022: "02-01", 2023: "01-22", 2024: "02-10", 2025: "01-29", 2026: "02-17", 2027: "02-06" };
const on = (md) => (y) => `${y}-${md}`, FEASTS = [["(?:diwali|deepavali)(?: day| night)?", (y) => DIWALI[y] && `${y}-${DIWALI[y]}`], ["(?:lunar|chinese) new year(?:'s)?(?: day)?", (y) => LUNAR[y] && `${y}-${LUNAR[y]}`], ["boxing day", on("12-26")], ["christmas eve", on("12-24")], ["(?:christmas|xmas)(?: day)?", on("12-25")], ["new year['’]?s['’]? eve", on("12-31")], ["new year['’]?s['’]?(?: day)?", on("01-01")], ["(?:(?:the )?fourth of july|independence day)(?! (?:in|of) (?!the U|America))", on("07-04")], ["hallowe['’]?en", on("10-31")], ["guy fawkes night|bonfire night", on("11-05")], ["thanksgiving(?: day)?", (y) => nth(y, 10, 4, 4)], ["labor day", (y) => nth(y, 8, 1, 1)]];
const N = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }, PAST = /\b(was|were|did|had|last|past)\b/i;
export function plain(text, now = new Date()) {
  let t = String(text); const today = iso(now), T = Date.parse(today), years = new Set([...t.matchAll(/\b(20\d\d)\b/g)].map((m) => +m[1]));
  // the year of a day written without one: the only year in the question, else the nearest such day that is past or at most six days ahead
  const near = (f) => { if (years.size === 1) return f([...years][0]); const y = now.getUTCFullYear(), a = f(y + 1), b = f(y); if (/\b(was|were|did|had)\b/i.test(text)) return b && b <= today ? b : f(y - 1); return a && Date.parse(a) - T <= 6 * 864e5 ? a : b && Date.parse(b) - T <= 6 * 864e5 ? b : f(y - 1); };
  t = t.replace(new RegExp(`\\b${D} ?(?:to|-|–|until|through) ?${D} (?:of )?(${M}),? (20\\d\\d)\\b`, "gi"), (s, a, b, m, y) => { const p = real(y, mon(m), a), q = real(y, mon(m), b); return p && q && p < q ? `${p} to ${q}` : s; });
  t = t.replace(new RegExp(`\\b(${M}) ${D} ?(?:to|-|–|until|through) ?${D},? (20\\d\\d)\\b`, "gi"), (s, m, a, b, y) => { const p = real(y, mon(m), a), q = real(y, mon(m), b); return p && q && p < q ? `${p} to ${q}` : s; });
  t = t.replace(/\b(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/g, (s, a, b, y) => (+a > 12 ? real(y, b - 1, a) : +b > 12 ? real(y, a - 1, b) : null) || s);
  for (const [re, f] of FEASTS) t = t.replace(new RegExp(`\\b(?:(last|this|on|for) )?(${re})(?:,? (?:of |in )?(20\\d\\d))?(?![\\w'’])`, "gi"), (s, w, name, y) => { if (/^independence|^thanks|^labor/i.test(name) && !y && !w) return s; let d = y ? f(+y) : near(f); if (!y && /^last$/i.test(w || "") && d && d >= today) d = f(now.getUTCFullYear() - 1); return d ? `on ${d}` : s; });
  t = t.replace(new RegExp(`\\b${D} (?:of )?(${M})(?![ ,]*20\\d\\d)(?!\\w)`, "g"), (s, d, m) => near((y) => real(y, mon(m), d)) || s);
  t = t.replace(new RegExp(`\\b(${M}) ${D}(?![ ,]*20\\d\\d)(?![:.]\\d| ?(?:am|pm|a\\.m|p\\.m|µ|%)|-)`, "g"), (s, m, d) => near((y) => real(y, mon(m), d)) || s);
  t = t.replace(/\b(a|one|two|three|four|five|six|seven|eight|nine|ten|\d{1,3}) (day|week)s? ago\b/gi, (s, n, u) => { const k = (N[n.toLowerCase()] ?? +n) * (/week/i.test(u) ? 7 : 1); return `on ${iso(add(T, -k))}`; });
  if (!/\b20\d\d-\d\d-\d\d\b|\b20\d\d\b/.test(t)) {
    t = t.replace(/\b(?:(last|this past|past|this|next|coming|on) )?(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b(?: (?:night|morning|afternoon|evening))?(?!['’]s? )/gi, (s, w, d) => { const k = WD.findIndex((x) => x.toLowerCase() === d.toLowerCase()), back = (now.getUTCDay() - k + 7) % 7, before = /last|past/i.test(w || "") || PAST.test(t); return `on ${iso(add(T, before ? -(back || 7) : (7 - back) % 7))}`; });
    t = t.replace(/\b(?:(?:over|on|for) )?(last|this|the|next|coming|past) weekend\b/i, (s, w) => { const g = now.getUTCDay(), sat = (6 - g + 7) % 7; return `on ${iso(add(T, /last|past/i.test(w) || PAST.test(t) ? -((g + 1) % 7 || 7) : g === 0 ? 0 : sat))}`; });
  }
  return t;
}
const ZONES = { ET: "America/New_York", EST: -5, EDT: -4, CT: "America/Chicago", CST: -6, CDT: -5, MT: "America/Denver", MST: -7, MDT: -6, PT: "America/Los_Angeles", PST: -8, PDT: -7, AKST: -9, AKDT: -8, HST: -10 };
// "5:41 pm", "3 pm CDT", "noon", "17:41 local time": { h, min, zone } where zone is an offset, a zone name or null for the place's own time
export function clock(text) {
  const m = text.match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))? ?([ap])\.? ?m\b\.?(?: ?\(?([A-Z]{2,4})\b)?/i) || text.match(/\b([01]?\d|2[0-3]):([0-5]\d)()(?::\d\d)? ?\(?(local|[A-Z]{2,4}\b)/), z = m && m[4] ? m[4].toUpperCase() : "";
  if (!m) { const n = text.match(/\b(noon|midday|midnight)\b/i); return n && !/\b(UTC|GMT)\b/.test(text) ? { h: /mid(?!day)/i.test(n[1]) ? 0 : 12, min: 0, zone: null } : null; }
  if (!m[3] && z !== "LOCAL" && !(z in ZONES)) return null; // a 24-hour time without a zone, or in UTC, is read as UTC
  return { h: m[3] ? (+m[1] % 12) + (/p/i.test(m[3]) ? 12 : 0) : +m[1], min: +(m[2] || 0), zone: /^(UTC|GMT|Z)$/.test(z) ? 0 : z in ZONES ? ZONES[z] : null };
}
const shift = (at, tz) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(at).map((x) => [x.type, x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(+at / 6e4) * 6e4; };
// a clock time in a zone, as a moment
export function moment(day, h, min, zone) { const u = Date.parse(`${day}T${pad(h)}:${pad(min)}:00Z`); if (typeof zone === "number") return new Date(u - zone * 36e5); const a = shift(new Date(u), zone); return new Date(u - shift(new Date(u - a), zone)); }
export const localDay = (at, tz) => new Date(+at + shift(at, tz)).toISOString().slice(0, 10);
export const zoneOf = (p) => p.tz || (p.lon > -86.5 ? "America/New_York" : p.lon > -101.5 ? "America/Chicago" : p.lon > -114.5 ? "America/Denver" : p.lon > -130 ? "America/Los_Angeles" : p.lat > 50 ? "America/Anchorage" : "Pacific/Honolulu");
