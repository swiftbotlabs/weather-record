// Plain questions about the weather, answered in one short sentence with the verdict first: which day is meant, which
// figure is asked for, and which of two places. No model: the day and the figure are read from the words of the question.
const MON = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"], WDS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const plus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10), cap = (s) => s[0].toUpperCase() + s.slice(1), r1 = (x) => Math.round(x * 10) / 10 + 0;
export const dayName = (d) => { const x = new Date(`${d}T00:00:00Z`); return `${x.getUTCDate()} ${cap(MON[x.getUTCMonth()])}`; };
export function localNow(p, nowMs) { // the date and hour at the place
  try { if (p.timezone && p.timezone !== "auto") { const s = new Intl.DateTimeFormat("en-CA", { timeZone: p.timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date(nowMs)), g = (t) => s.find((x) => x.type === t).value; return { day: `${g("year")}-${g("month")}-${g("day")}`, hour: +g("hour") }; } } catch { /* longitude below */ }
  const x = new Date(nowMs + (p.lon / 15) * 36e5).toISOString(); return { day: x.slice(0, 10), hour: +x.slice(11, 13) };
}
// the day or days a forecast question is about, or null for "the next N hours"
export function whichDays(text, now, dates = []) {
  const s = String(text || ""), one = (d, label) => ({ from: d, to: d, label: `${label ? `${label} (${dayName(d)})` : `on ${dayName(d)}`}` });
  if (/\b\d{1,3}[ -]?(hours?|hrs?|h)\b|\bnext (\d+|two|three|four|five|six|seven|ten|few) days\b/i.test(s)) return null;
  const ok = dates.filter((d) => d >= now.day && d <= plus(now.day, 15)); if (ok.length) return { from: ok[0], to: ok.at(-1), label: ok.length > 1 ? `from ${dayName(ok[0])} to ${dayName(ok.at(-1))}` : `on ${dayName(ok[0])}` };
  if (dates.length) return null;
  let m = s.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (${MON.map((x) => x.slice(0, 3)).join("|")})[a-z]*\\b`, "i")) || null, k = m && [m[1], m[2]]; if (!m && (m = s.match(new RegExp(`\\b(${MON.map((x) => x.slice(0, 3)).join("|")})[a-z]* (\\d{1,2})(?:st|nd|rd|th)?\\b`, "i")))) k = [m[2], m[1]];
  if (k) for (const y of [+now.day.slice(0, 4), +now.day.slice(0, 4) + 1]) { const d = `${y}-${String(MON.findIndex((x) => x.startsWith(k[1].toLowerCase().slice(0, 3))) + 1).padStart(2, "0")}-${k[0].padStart(2, "0")}`; if (d >= now.day && d <= plus(now.day, 15)) return one(d); }
  if (/\bday after tomorrow\b/i.test(s)) return one(plus(now.day, 2), "the day after tomorrow");
  if (/\b(tonight|overnight)\b/i.test(s)) return { from: now.day, to: plus(now.day, 1), night: true, label: `tonight (${dayName(now.day)})` };
  if (/\btomorrow\b/i.test(s)) return one(plus(now.day, 1), "tomorrow");
  const wd = new Date(`${now.day}T00:00:00Z`).getUTCDay();
  if (/\bweekend\b/i.test(s)) { const a = wd === 0 ? 0 : wd === 6 ? 0 : 6 - wd, sat = plus(now.day, a + (/\bnext weekend\b/i.test(s) && wd > 0 && wd < 6 && a < 3 ? 7 : 0)), sun = wd === 0 && a === 0 ? sat : plus(sat, 1); return { from: sat, to: sun, label: `this weekend (${dayName(sat)}${sun !== sat ? ` to ${dayName(sun)}` : ""})` }; }
  m = s.match(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i); if (m) { const n = (WDS.indexOf(m[1].toLowerCase()) - wd + 7) % 7 || (/\btoday\b/i.test(s) ? 0 : 7); return one(plus(now.day, n), `on ${cap(m[1].toLowerCase())}`); }
  if (/\btoday\b/i.test(s)) return { ...one(now.day, "today"), today: true };
  return null;
}
// two places set against each other
export function twoPlaces(text) {
  const W = "[\\p{Lu}][\\p{L}'’.-]+(?: (?:de |la |del |of |the )?[\\p{Lu}][\\p{L}'’.-]+){0,2}", s = String(text || ""); if (!/\b(or|vs\.?|versus|than|compare|which|difference|both|between)\b/i.test(s)) return null;
  const m = s.match(new RegExp(`(?:^|[^\\p{L}])(${W}) (?:or|vs\\.?|versus|than|and|with|to) (?:in |it is in |that of )?(${W})`, "u")), bad = /^(Is|Was|Which|Compare|What|Will|The|Weather|Did|Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Celsius|Fahrenheit|Forecast|High|Low|Rain)/; if (!m) return null;
  const a = m[1].replace(/^(Compare|Is|Was|Which|Will|Between) /, ""), b = m[2]; return (bad.test(a) && a.length < 12) || (bad.test(b) && b.length < 12) ? null : [a, b];
}
const F = (c) => r1(c * 1.8 + 32);
export const unitOf = (t) => (/\bfahrenheit\b|°\s*F\b|\d\s*F\b/i.test(t) ? "F" : "C");
export const deg = (c, t) => (unitOf(t) === "F" ? `${F(c)} °F` : `${r1(c)} °C`);
// "above 30 C", "below freezing", "reach 100F": { op, c } in Celsius
function limit(t) {
  if (/\b(below|under) (freezing|zero)\b/i.test(t)) return { op: "<", c: 0, raw: "freezing" };
  if (/\b(above|over) (freezing|zero)\b/i.test(t)) return { op: ">", c: 0, raw: "freezing" };
  const m = t.match(/\b(above|over|exceed|more than|hotter than|warmer than|higher than|reach|hit|top|below|under|less than|colder than|cooler than|lower than|drop to|fall to|fall below|drop below)\s+(-?\d+(?:\.\d+)?)\s*(?:°\s*|degrees?\s*)?(C|F|celsius|fahrenheit)?\b(?!\s*(?:%|mm|km|mph|days?|hours?|percent))/i); if (!m) return null;
  const f = /^f/i.test(m[3] || "") || (!m[3] && unitOf(t) === "F"), v = +m[2]; return { op: /below|under|less|colder|cooler|lower|drop|fall/i.test(m[1]) ? "<" : ">", c: f ? (v - 32) / 1.8 : v, raw: `${v} °${f ? "F" : "C"}` };
}
const KIND = (t) => /\bsnow\w*\b/i.test(t) ? "snow" : /\b(umbrella|raincoat|rain\w*|showers?|wet|dry|precipitation|drizzle)\b/i.test(t) ? "rain" : /\b(frost|freez\w*|icy)\b/i.test(t) ? "frost" : /\b(wind|windy|gusts?)\b|wind-wise/i.test(t) ? "wind" : /\b(humid\w*)\b/i.test(t) ? "humidity" : /\b(thunder\w*|storms?|lightning)\b/i.test(t) ? "storm" : /\b(high|highest|maximum|max|hottest|how hot|how warm)\b/i.test(t) ? "high" : /\b(low|lowest|minimum|min|coldest|how cold)\b/i.test(t) ? "low" : "all";
export const several = (t) => [/\b(highs?|max\w*|temperatures?|how (?:hot|warm|cold))\b/i, /\b(lows?|min\w*)\b/i, /\b(rain|precipitation|how wet)\b/i, /\bwinds?\b/i, /\bcondition/i].filter((r) => r.test(t)).length > 1 || /\b(forecast|weather) (for|in|at)\b/i.test(t) && KIND(t) === "all";
// x: { max, min, mm, prob, snow, gust, wind, code, cond, storm }
export function sayForecast(t, place, when, x) {
  const ask = /\b(?:will|is|does|do|should|can|could|would) (?:it|i|we|there|you)\b[^.?!]*\b(?:rain\w*|umbrella|wet|dry|snow\w*|rain cover\w*|raincoat|covers?)\b/i.test(t), k = several(t) && !ask ? "all" : ask ? (/\bsnow\w*\b/i.test(t.match(/\b(?:will|is|does|do|should|can|could|would) (?:it|i|we|there|you)\b[^.?!]*/i)?.[0] || "") ? "snow" : "rain") : KIND(t), L = limit(t), rainLikely = (x.prob >= 50 && !(x.mm < 0.1)) || x.mm >= 2, maybe = x.prob >= 20 || x.mm >= 0.5, amt = `${x.prob == null ? "" : `chance up to ${x.prob}%, `}about ${r1(x.mm)} mm`;
  if (L && k === "rain" && /\bdry\b|\bno rain\b/i.test(t) && /\band\b/i.test(t)) { const warm = L.op === ">" ? x.min > L.c : x.max < L.c, dry = !rainLikely && !maybe; return `${dry && warm ? "Yes" : rainLikely || !warm ? "No" : "Not certain"}: ${dry ? "it looks dry" : rainLikely ? "rain is likely" : "some rain is possible"} in ${place} ${when} (${amt}), and the temperature ${warm ? "stays" : "does not stay"} ${L.op === ">" ? "above" : "below"} ${L.raw}: ${deg(x.min, t)} to ${deg(x.max, t)}.`; }
  if (L && k !== "rain" && k !== "wind") { const v = L.op === ">" ? x.max : x.min, yes = L.op === ">" ? v >= L.c : v < L.c; return `${yes ? "Yes" : "No"}: the ${L.op === ">" ? "high" : "low"} in ${place} ${when} is forecast at ${deg(v, t)}.`; }
  if (k === "snow") return x.snow >= 0.5 ? `Yes, snow is forecast in ${place} ${when}: about ${r1(x.snow)} cm.` : x.snow > 0 ? `Only a little: about ${r1(x.snow)} cm of snow is forecast in ${place} ${when}.` : `No snow is forecast in ${place} ${when}; the low is ${deg(x.min, t)}.`;
  if (k === "rain" && /umbrella|raincoat/i.test(t)) return `${rainLikely ? "Yes, take one" : x.prob >= 20 || x.prob == null && maybe ? "Worth taking one" : x.mm >= 0.5 ? "Probably not, only a little rain is possible" : "No, you will not need one"}: rain in ${place} ${when} has a ${amt.replace("chance up to", "chance of up to")}.`;
  if (k === "rain") { const dry = /\b(dry|no rain)\b/i.test(t) && !/\brain\b.*\?|will it rain/i.test(t); return `${dry ? (rainLikely ? "No, rain is likely" : maybe ? "Not certain, some rain is possible" : "Yes, it looks dry") : rainLikely ? "Yes, rain is likely" : maybe ? "Possibly, some rain could fall" : "No, rain is unlikely"} in ${place} ${when}: ${amt}.${!L && /\d\s*(?:°\s*)?[CF]\b|\d\s*degrees/i.test(t) ? ` The high is forecast at ${deg(x.max, t)}, the low at ${deg(x.min, t)}.` : ""}`; }
  if (k === "frost") return `${x.min <= 0 ? "Yes, frost is forecast" : x.min <= 3 ? "Air frost is not forecast, but ground frost is possible" : "No frost is forecast"} in ${place} ${when}: the low is ${deg(x.min, t)}.`;
  if (k === "wind") return `Wind in ${place} ${when} is forecast at up to ${x.wind} km/h, with gusts to ${x.gust} km/h.`;
  if (k === "storm") return `${x.storm ? "Yes, a thunderstorm is forecast" : "No thunderstorm is forecast"} in ${place} ${when}; conditions: ${x.cond}.`;
  if (k === "high") return `The high in ${place} ${when} is forecast at ${deg(x.max, t)}.`;
  if (k === "low") return `The low in ${place} ${when} is forecast at ${deg(x.min, t)}.`;
  return `${place} ${when}: high ${deg(x.max, t)}, low ${deg(x.min, t)}, ${x.cond}, ${x.prob == null ? "" : `rain chance up to ${x.prob}% `}(about ${r1(x.mm)} mm), wind up to ${x.wind} km/h.`;
}
export function sayNow(t, place, x) {
  const L = limit(t), k = KIND(t);
  if (L) { const yes = L.op === ">" ? x.temp > L.c : x.temp < L.c; return `${yes ? "Yes" : "No"}, it is ${deg(x.temp, t)} in ${place} now.`; }
  if (k === "rain" || k === "snow") { const c = x.code, wet = k === "snow" ? (c >= 71 && c <= 77) || c === 85 || c === 86 : c >= 51 && !((c >= 71 && c <= 77) || c === 85 || c === 86); if (/\b(?:sky|conditions?|weather)\b/i.test(t) && !/\b(?:is|are) (?:it|there)\b|\braining\b|\bsnowing\b/i.test(t)) return `Now in ${place}: ${x.cond}, ${deg(x.temp, t)}.`; return `${wet ? "Yes" : "No"}, ${wet ? `there is ${x.cond}` : `it is not ${k === "snow" ? "snowing" : "raining"}`} in ${place} now${wet ? "" : `: ${x.cond}`}, ${deg(x.temp, t)}.`; }
  if (k === "wind") return `The wind in ${place} is ${x.wind} km/h now.`;
  if (k === "humidity") return `The humidity in ${place} is ${x.hum}% now.`;
  if (/\bfeels? like\b/i.test(t)) return `It feels like ${deg(x.feels, t)} in ${place} now; the air temperature is ${deg(x.temp, t)}.`;
  return `It is ${deg(x.temp, t)} in ${place} now (${x.time} local time), ${x.cond}.`;
}
export function sayPast(t, place, d, x) {
  const on = `on ${dayName(d)} ${d.slice(0, 4)}`, k = several(t) ? "all" : KIND(t), L = limit(t);
  if (L && k !== "rain" && k !== "wind") { const v = L.op === ">" ? x.max : x.min, yes = L.op === ">" ? v >= L.c : v < L.c; return `${yes ? "Yes" : "No"}: the ${L.op === ">" ? "high" : "low"} in ${place} ${on} was ${deg(v, t)}.`; }
  const ch = t.match(/(\d{1,3})\s*% (?:chance|probability)|(?:chance|probability) of (?:rain|precipitation)(?: of| was| at)? (\d{1,3})\s*%/i); if (k === "rain" && ch) { const pc = +(ch[1] || ch[2]), wet = x.mm >= 1; return `${wet ? "Yes, it rained" : x.mm > 0 ? "Barely, no rain of note fell" : "No, it stayed dry"} in ${place} ${on}: ${r1(x.mm)} mm. ${(pc >= 50) === wet ? `The ${pc}% chance leaned the right way` : `The ${pc}% chance leaned the wrong way`}, though a single day cannot prove a probability right or wrong.`; }
  if (k === "rain") return x.mm >= 1 ? `Yes, it rained in ${place} ${on}: ${r1(x.mm)} mm.` : x.mm > 0 ? `Barely: ${r1(x.mm)} mm fell in ${place} ${on}, under the 1 mm that counts as a rain day.` : `No, it stayed dry in ${place} ${on}: 0 mm.`;
  if (k === "snow") return /snow/i.test(x.cond || "") ? `Yes, it snowed in ${place} ${on}: ${x.cond}, ${r1(x.mm)} mm of precipitation as water, high ${deg(x.max, t)}, low ${deg(x.min, t)}.` : `No snow is recorded in ${place} ${on}: ${x.cond}, ${r1(x.mm)} mm of precipitation, high ${deg(x.max, t)}, low ${deg(x.min, t)}.`;
  if (k === "frost") return `${x.min <= 0 ? "Yes, it froze" : "No, it did not freeze"} in ${place} ${on}: the low was ${deg(x.min, t)}.`;
  if (k === "wind") return `The wind in ${place} ${on} reached ${x.wind} km/h.`;
  if (k === "high") return `The high in ${place} ${on} was ${deg(x.max, t)}.`;
  if (k === "low") return `The low in ${place} ${on} was ${deg(x.min, t)}.`;
  return `${place} ${on}: high ${deg(x.max, t)}, low ${deg(x.min, t)}, ${r1(x.mm)} mm of precipitation, ${x.cond}.`;
}
// a and b are full replies for the two places; key names the figure compared
export function sayTwo(t, a, b, key, tense) {
  const cold = /\b(cold\w*|cool\w*)\b/i.test(t), wet = /\b(rain\w*|wett?er|precipitation)\b/i.test(t) && a.precipitation_mm != null, k = wet ? "precipitation_mm" : key, v = (x) => (wet ? `${x[k]} mm` : deg(x[k], t)), [x, y] = (cold ? a[k] <= b[k] : a[k] >= b[k]) ? [a, b] : [b, a], city = (n) => n.split(",")[0];
  return a[k] === b[k] ? `Neither: ${city(a.location)} and ${city(b.location)} ${tense === "past" ? "were" : "are"} level at ${v(a)}.` : `${city(x.location)} ${tense === "past" ? "was" : tense === "next" ? "is forecast to be" : "is"} ${wet ? "wetter" : cold ? "colder" : "warmer"}: ${v(x)} against ${v(y)} in ${city(y.location)}.`;
}

// "Was yesterday warmer than today?": the two days, or null
export function twoDays(text, today, dates = []) {
  const s = String(text || ""); if (!/\b(than|or|versus|vs\.?|compared?)\b/i.test(s) || !/\b(warm\w*|cold\w*|cool\w*|hot\w*|wett?\w*|dri\w*|rain\w*|wind\w*|compared?)\b/i.test(s)) return null;
  const W = [["day before yesterday", -2], ["day after tomorrow", 2], ["yesterday", -1], ["today", 0], ["tomorrow", 1]], found = []; let t = s.toLowerCase();
  for (const [w, n] of W) { const i = t.indexOf(w); if (i >= 0) { found.push([i, plus(today, n), w === "today" || w === "yesterday" || w === "tomorrow" ? w : `the ${w}`]); t = t.replace(w, "#".repeat(w.length)); } }
  if (found.length < 2 && dates.length === 2 && !found.length) return dates.map((d) => ({ d, say: `on ${dayName(d)} ${d.slice(0, 4)}` }));
  return found.length === 2 ? found.sort((a, b) => a[0] - b[0]).map(([, d, say]) => ({ d, say })) : null;
}
// a and b: { max, min, mm, wind }
export function sayDays(t, place, A, B, a, b, today) {
  const wet = /\b(wett?\w*|dri\w*|rain\w*)\b/i.test(t), wind = /\bwind\w*\b/i.test(t), k = wet ? "mm" : wind ? "wind" : "max", v = (x) => (wet ? `${r1(x[k])} mm` : wind ? `${r1(x[k])} km/h` : deg(x[k], t)), less = /\b(cold\w*|cool\w*|dri\w*|less)\b/i.test(t), same = r1(a[k]) === r1(b[k]), first = less ? a[k] < b[k] : a[k] > b[k];
  const word = wet ? (less ? "drier" : "wetter") : wind ? (less ? "calmer" : "windier") : less ? "colder" : "warmer", yn = /^\W*(is|was|will|did|does|are|were)\b/i.test(t) && /\bthan\b/i.test(t), [x, y, X, Y] = first ? [a, b, A, B] : [b, a, B, A], fig = wet ? "" : wind ? "wind up to " : "a high of ", when = (Z) => (Z.d > today ? "is forecast with" : Z.d === today ? "has" : "had");
  if (same) return `${yn ? "No. " : ""}Both days are level in ${place}: ${fig}${v(a)}.`;
  return `${yn ? (first ? "Yes. " : "No. ") : ""}${cap(X.say.replace(/^on /, ""))} ${X.d > today ? "is forecast to be" : X.d === today ? "is" : "was"} the ${word} day in ${place}: ${fig}${v(x)}, while ${Y.say.replace(/^on /, "")} ${when(Y)} ${fig}${v(y)}.`;
}
// "Which day this week is best for a picnic?": days are [{ d, max, min, mm, prob, wind }]
export function whichDay(t, place, days) {
  const nm = (x) => `${cap(WDS[new Date(`${x.d}T00:00:00Z`).getUTCDay()])} ${dayName(x.d)}`, by = (f) => [...days].sort((a, b) => f(a) - f(b))[0], say = (x) => `high ${deg(x.max, t)}, ${x.mm >= 0.1 ? `${r1(x.mm)} mm of rain` : "no rain"}${x.prob == null ? "" : ` (chance up to ${x.prob}%)`}, wind up to ${r1(x.wind)} km/h`;
  const w = [[/\b(warmest|hottest)\b/i, "warmest", (x) => -x.max], [/\b(coldest|coolest)\b/i, "coldest", (x) => x.min], [/\b(wettest|rainiest|most rain)\b/i, "wettest", (x) => -x.mm], [/\b(windiest)\b/i, "windiest", (x) => -x.wind], [/\b(driest|least rain)\b/i, "driest", (x) => x.mm * 100 + (x.prob || 0)], [/\b(calmest|least wind\w*)\b/i, "calmest", (x) => x.wind]].find(([re]) => re.test(t));
  if (w) { const x = by(w[2]); return `${nm(x)} is forecast to be the ${w[1]} day in ${place}: ${say(x)}.`; }
  const pain = (x) => x.mm * 4 + (x.prob || 0) / 10 + Math.max(0, x.wind - 15) / 4 + Math.abs(x.max - 22) / 3, a = by(pain), z = by((x) => -pain(x)); return `${nm(a)} looks best in ${place}: ${say(a)}. ${nm(z)} looks worst: ${say(z)}.`;
}
