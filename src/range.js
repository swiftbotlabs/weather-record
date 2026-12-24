// A stretch of past days asked about as a whole: "the hottest day in August 2025", "how much rain fell last month".
const MONTHS = "January February March April May June July August September October November December".split(" "), MN = MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join("|");
const iso = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10), r1 = (x) => Math.round(x * 10) / 10 + 0;
// { from, to, label } for a month, a year or "last week / last month / the past N days"; null when the question names a day or no period
export function spanIn(text, nowMs = Date.now()) {
  const s = String(text || ""), now = new Date(nowMs), y = now.getUTCFullYear(), mo = now.getUTCMonth(), today = now.toISOString().slice(0, 10); let m;
  if (s.length > 200) return null;
  if ((m = s.match(new RegExp(`(?<!\\d\\s)(?<!\\d(?:st|nd|rd|th)\\s)\\b(${MN})\\.?(?: of)? (20\\d\\d|19[4-9]\\d)\\b`))) ) { const i = MONTHS.findIndex((x) => x.startsWith(m[1].slice(0, 3))); return cap(iso(+m[2], i, 1), iso(+m[2], i + 1, 0), `in ${MONTHS[i]} ${m[2]}`, today); }
  if (/\blast month\b/i.test(s)) return { from: iso(y, mo - 1, 1), to: iso(y, mo, 0), label: `in ${MONTHS[(mo + 11) % 12]} ${mo ? y : y - 1}` };
  if (/\bthis month\b/i.test(s)) return cap(iso(y, mo, 1), today, "this month so far", today);
  if (/\blast week\b/i.test(s)) return { from: iso(y, mo, now.getUTCDate() - 7), to: iso(y, mo, now.getUTCDate() - 1), label: "over the last 7 days" };
  if ((m = s.match(/\b(?:last|past|previous) (\d{1,3}) days\b/i)) && +m[1] > 1) return { from: iso(y, mo, now.getUTCDate() - +m[1]), to: iso(y, mo, now.getUTCDate() - 1), label: `over the last ${m[1]} days` };
  if ((m = s.match(/\b(?:in|during|of|for) (?:the year )?(20\d\d|19[4-9]\d)\b(?!-)/i))) return cap(`${m[1]}-01-01`, `${m[1]}-12-31`, `in ${m[1]}`, today);
  if (/\bthis year\b/i.test(s)) return cap(`${y}-01-01`, today, `in ${y} so far`, today);
  return null;
}
const cap = (from, to, label, today) => (from >= today ? { from, to, label, future: true } : to >= today ? { from, to: new Date(Date.parse(today) - 864e5).toISOString().slice(0, 10), label: /so far/.test(label) ? label : `${label} so far` } : { from, to, label });
const dn = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
// rows: [{ d, max, min, mm, wind }]
export function saySpan(text, place, label, rows) {
  const t = String(text), F = /fahrenheit|°\s?F\b/i.test(t), deg = (c) => (F ? `${Math.round(c * 1.8 + 32)} °F` : `${r1(c)} °C`), top = (k, low) => rows.reduce((a, b) => ((low ? b[k] < a[k] : b[k] > a[k]) ? b : a)), sum = (k) => rows.reduce((a, b) => a + b[k], 0), hot = top("max"), cold = top("min", true), wet = top("mm"), blow = top("wind"), days = rows.filter((x) => x.mm >= 1).length, n = rows.length;
  const L = t.match(/\b(above|over|more than|hotter than|warmer than|below|under|less than|colder than|cooler than|reach(?:ed)?|hit|top(?:ped)?)\s+(-?\d+(?:\.\d+)?)\s*(?:°|degrees)?\s*([CF])?\b/i);
  if (L && !/\bmm\b/i.test(t)) { const isF = L[3] ? /f/i.test(L[3]) : F, c = isF ? (+L[2] - 32) / 1.8 : +L[2], under = /below|under|less|colder|cooler/i.test(L[1]), eq = /reach|hit|top/i.test(L[1]), H = rows.filter((x) => (under ? x.min < c : eq ? x.max >= c : x.max > c)), what = `${L[2]} °${isF ? "F" : "C"}`;
    return /\bhow many\b/i.test(t) ? `${H.length} of ${n} days in ${place} ${label} had a ${under ? "low below" : eq ? "high of at least" : "high above"} ${what}.` : `${H.length ? "Yes" : "No"}: the ${under ? `lowest low in ${place} ${label} was ${deg(cold.min)}, on ${dn(cold.d)}` : `highest high in ${place} ${label} was ${deg(hot.max)}, on ${dn(hot.d)}`}.`; }
  if (/\bsnow\w*\b/i.test(t) && rows.every((x) => Number.isFinite(x.snow))) { const s = sum("snow"), big = top("snow"), k = rows.filter((x) => x.snow >= 0.1).length; return s < 0.1 ? `No snow fell in ${place} ${label}, by the weather record.` : `About ${r1(s)} cm of fresh snow fell in ${place} ${label}, on ${k} of ${n} days; the most was ${r1(big.snow)} cm on ${dn(big.d)}. This is a grid estimate; local totals can differ a lot.`; }
  if (/\b(average|mean) (annual |monthly |daily |yearly )?temperature\b/i.test(t)) return `The average temperature in ${place} ${label} was ${deg((sum("max") + sum("min")) / (2 * n))}, the mean of the daily highs (${deg(sum("max") / n)}) and lows (${deg(sum("min") / n)}).`;
  if (/\b(hottest|warmest|highest|max\w*|peak|record high)\b/i.test(t)) return `The hottest day in ${place} ${label} was ${dn(hot.d)}, with a high of ${deg(hot.max)}.`;
  if (/\b(coldest|lowest|min\w*|coolest|record low)\b/i.test(t)) return `The coldest day in ${place} ${label} was ${dn(cold.d)}, with a low of ${deg(cold.min)}.`;
  if (/\b(wettest|rainiest|most rain)\b/i.test(t)) return `The wettest day in ${place} ${label} was ${dn(wet.d)}, with ${r1(wet.mm)} mm.`;
  if (/\b(windiest|strongest wind)\b/i.test(t)) return `The windiest day in ${place} ${label} was ${dn(blow.d)}, with wind up to ${r1(blow.wind)} km/h.`;
  if (/\bhow (many|often)\b/i.test(t) && /\b(rain\w*|wet)\b/i.test(t)) return `It rained on ${days} of ${n} days in ${place} ${label} (1 mm or more), ${r1(sum("mm"))} mm in all.`;
  if (/\b(rain\w*|precipitation|wet|dry)\b/i.test(t)) return `${r1(sum("mm"))} mm of precipitation fell in ${place} ${label}, on ${days} of ${n} days; the wettest was ${dn(wet.d)} with ${r1(wet.mm)} mm.`;
  return `${place} ${label}: average high ${deg(sum("max") / n)}, average low ${deg(sum("min") / n)}; hottest ${dn(hot.d)} (${deg(hot.max)}), coldest ${dn(cold.d)} (${deg(cold.min)}); ${r1(sum("mm"))} mm of precipitation on ${days} of ${n} days.`;
}
