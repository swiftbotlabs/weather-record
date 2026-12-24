// Which kind of answer a question needs, whatever kind of request it came with: the weather now, a forecast, or a past day.
import { plain } from "./days.js";
import { spanIn } from "./range.js";
import { datesIn } from "./check.js";
const MONTHS = "January February March April May June July August September October November December".split(" ");
const add = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const WORDED = /\b(?:(?:a|one|two|three|four|five|six|seven|eight|nine|ten) (?:days?|weeks?) ago|\d+ weeks? ago|boxing day|christmas(?! (?:market|tree|party|holiday|shopping|trip))|xmas|new year['’]?s?|diwali|deepavali|thanksgiving|hallowe['’]?en|fourth of july|independence day|(?:chinese|lunar) new year|labor day)\b/i;
// a holiday or "three days ago" becomes its date, unless the question also says today or tomorrow
export const worded = (text0, nowMs) => { const text = text0.replace(/\ba white (christmas)\b/i, "snow at $1"); return WORDED.test(text) && !/\b(?:today|tomorrow|tonight|yesterday|now)\b/i.test(text) ? plain(text, new Date(nowMs)) : text; };
// "last weekend": both days
export function lastWeekend(text, nowMs) { if (!/\b(?:last|past) weekend\b/i.test(text)) return null; const t = new Date(nowMs).toISOString().slice(0, 10), g = new Date(nowMs).getUTCDay(), sun = add(t, -(g || 7)); return { from: add(sun, -1), to: sun, label: "last weekend" }; }
// a month without a year, asked about as a habit: "average temperature in July", "how rainy is Seattle in November"
export function usualMonth(text, nowMs) {
  const s = String(text); if (s.length > 200 || /\b(?:19|20)\d\d\b|\b(?:yesterday|today|tomorrow|now)\b/.test(s)) return null;
  const m = s.match(new RegExp(`\\b(?:in|during|for|of) (${MONTHS.join("|")})\\b(?! \\d)`)), u = /\b(?:average|normal\w*|usual\w*|typical\w*|mean|is|does|are|do|like|get|gets)\b/i.test(s) && !/\b(?:was|were|did|last|this|will|next)\b/i.test(s);
  if (m && u) return { month: MONTHS.indexOf(m[1]) + 1, compare: null };
  const span = /\b(?:than (?:usual|normal|average)|(?:above|below) (?:average|normal)|compared (?:to|with) (?:the )?(?:average|normal|usual)|unusually)\b/i.test(s) && spanIn(s, nowMs); return span && !span.future && span.from.slice(0, 7) === span.to.slice(0, 7) && Date.parse(span.to) - Date.parse(span.from) > 20 * 864e5 ? { month: +span.from.slice(5, 7), compare: span } : null;
}
const NOW = /\b(?:right now|now|currently|at the moment|today)\b/i;
const AHEAD = /\b(?:tomorrow|tonight|this (?:weekend|evening|coming)|(?:next|coming|upcoming) (?:\w+ )?(?:hours?|days?|week|weekend|sunday|monday|tuesday|wednesday|thursday|friday|saturday)|will (?:it|there|the|we|i)|going to|\d+[- ]day (?:weather )?forecast|(?:forecast|outlook) for)\b/i, WEEKDAY = /\b(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|weekend)\b/i, BACK = /\b(?:was|were|did|had|has it|yesterday|last|past|ago|fell|recorded|previous)\b/i;
export function kindOf(route, q, nowMs) {
  const t = String(q.query || q.q || ""), today = new Date(nowMs).toISOString().slice(0, 10), ds = [q.date, q.day].filter(Boolean).concat(datesIn(t)), past = ds.length ? ds.every((d) => String(d) < today) && /^\d{4}-/.test(String(ds[0])) : BACK.test(t) && !AHEAD.test(t.replace(/\b(?:last|past) (?:weekend|week)\b/gi, "")) && (/\b(?:yesterday|ago)\b/i.test(t) || /\b(?:last|past|previous) (?:\w+ )?(?:days?|nights?|week|weekend|month|year|winter|summer|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i.test(t) || Boolean(spanIn(t, nowMs))) || (!AHEAD.test(t) && !NOW.test(t) && t.length < 200 && Boolean(spanIn(t, nowMs)) && !spanIn(t, nowMs).future) || (/\byesterday\b/i.test(t) && !AHEAD.test(t.replace(/\bforecast for\b/gi, "")));
  const ahead = ds.length ? ds.some((d) => String(d) > today) : !past && (AHEAD.test(t) || (WEEKDAY.test(t) && !BACK.test(t)));
  if (!ds.length && usualMonth(t, nowMs)) return "/v1/verify";
  if (route === "/v1/temperature") return past ? "/v1/verify" : ahead && !/\b(?:right now|now|currently|current)\b/i.test(t) ? "/v1/forecast" : route;
  // a check of a day that has not come yet is a forecast, never yesterday's record
  if (route === "/v1/verify" && t.length < 130 && !ds.length && ahead && !past && !new RegExp(`\\b\\d{1,2} (?:${MONTHS.map((m) => m.slice(0, 3)).join("|")})|\\b(?:${MONTHS.map((m) => m.slice(0, 3)).join("|")})[a-z]* \\d{1,2}\\b`).test(t)) return "/v1/forecast";
  if (route === "/v1/forecast" && t.length < 130 && past && !ds.length && !/\bforecast|outlook|predict\w*\b/i.test(t)) return "/v1/verify";
  return route;
}
// "How accurate was the forecast for Boston yesterday?" with no figures given: the forecast made the day before is read too
export const asksHowGood = (t) => /\bforecasts?\b|\bpredict\w*\b/i.test(t) && /\b(?:accura\w*|hold up|held up|right|wrong|correct|good|close|come true|came true|verif\w*|turn out|turned out|off|miss|missed|reliable)\b/i.test(t) && !/-?\d+(?:\.\d+)?\s*(?:°|deg|C\b|F\b|mm|%|km|mph|cm|in\b|inch)/i.test(t) && !/\b(?:actual\w*|observed|recorded|what (?:was|were)|forecast verify|historical|temp_m\w+)\b/i.test(t) && t.length < 200;
